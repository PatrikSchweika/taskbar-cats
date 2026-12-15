#!/usr/bin/env node
/**
 * Generate pixel-art cat sprite frames as SVG.
 *
 * Cats are drawn parametrically onto a 32x32 character grid, then emitted as
 * run-length-merged SVG rects. Poses are data (see POSES); anatomy is code (see
 * the draw* functions), so tweaking the art means editing numbers, not 100+
 * hand-authored files.
 *
 * Besides the regular tail, a cat can have one of TAILS. Those are whole cats
 * too, because the outline runs round cat and tail as one shape and a tail laid
 * over a finished cat would show a seam.
 *
 * The props — a bed, a scratching post and the mouse — are drawn on the same
 * grid with the same tools, so they scale with the cats and share the outline.
 *
 * Accessories — collars, a bow tie, the season's hats — are drawn on their own
 * transparent canvas, placed by where each pose puts the cat's head. The
 * runtime (src/core/looks.ts) lays them over a coat, so one set of frames fits
 * every cat.
 *
 * There is one set of cats for each tail, not one per coat. Each frame is a plain
 * cat plus, hidden, the cells that every fur pattern paints over it; the same
 * runtime code picks the pattern and the colours.
 *
 * Output: src/assets/cats/fur/<anim>_<n>.svg
 *         src/assets/cats/tails/<tail>/<anim>_<n>.svg
 *         src/assets/cats/accessories/<name>/<anim>_<n>.svg
 *         src/assets/cats/props/<prop>_<n>.svg
 * Run:    npm run sprites
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
	accessoryPalette,
	DEFAULT_ACCESSORY_COLOUR,
	FALLBACK_PALETTE,
	fixedPalette,
	PALETTES,
	PATTERNS,
	type Palette,
	TAILS,
	type TailName,
} from "../src/core/coat.ts";

const SIZE = 32; // grid is SIZE x SIZE, viewBox is 0 0 SIZE SIZE
const BASELINE = 31; // y of the ground; the cat's feet rest here

/**
 * Grid cell -> semantic role. Palettes map these to hex colours.
 *   '.' transparent   'B' body fur      'D' dark fur/stripes/points
 *   'L' light fur     'K' outline       'E' eye      'P' pink (nose/ears/paws)
 *   'W' eye highlight
 */
export type Cell = "." | "B" | "D" | "L" | "K" | "E" | "P" | "W" | "H";
const TRANSPARENT: Cell = ".";

// -- numeric semantics -------------------------------------------------------
// This began life in Python, and the committed frames were produced by it.
// Two of its numeric conventions differ from JavaScript's and must be kept, or
// pixels shift by one and every frame churns.

/** Python's round(): half rounds to even, so round(2.5) is 2, not 3. */
export function pyRound(x: number): number {
	const floor = Math.floor(x);
	const frac = x - floor;
	if (frac > 0.5) return floor + 1;
	if (frac < 0.5) return floor;
	return floor % 2 === 0 ? floor : floor + 1;
}

/** Python's int(): truncates towards zero, unlike Math.floor. */
export function pyInt(x: number): number {
	return Math.trunc(x);
}

const radians = (deg: number): number => (deg * Math.PI) / 180;

// -- canvas ------------------------------------------------------------------

type Point = [number, number];

/** Where a pose put the cat's head, for an accessory to hang on. */
export interface Head {
	x: number;
	y: number;
	r: number;
	/** Unit vector from the head towards the body: where the neck is. */
	neck: Point;
}

export class Canvas {
	readonly size: number;
	readonly g: Cell[][];
	/** Set once a cat's head has been drawn. */
	head: Head | null = null;

	constructor(size = SIZE) {
		this.size = size;
		this.g = Array.from({ length: size }, () =>
			Array.from({ length: size }, () => TRANSPARENT),
		);
	}

	put(x: number, y: number, ch: Cell): void {
		const px = pyRound(x);
		const py = pyRound(y);
		if (px >= 0 && px < this.size && py >= 0 && py < this.size)
			(this.g[py] as Cell[])[px] = ch;
	}

	get(x: number, y: number): Cell {
		const px = pyRound(x);
		const py = pyRound(y);
		if (px >= 0 && px < this.size && py >= 0 && py < this.size)
			return (this.g[py] as Cell[])[px] as Cell;
		return TRANSPARENT;
	}

	/** Filled ellipse. `onlyOver` restricts painting to existing cells. */
	ellipse(
		cx: number,
		cy: number,
		rx: number,
		ry: number,
		ch: Cell,
		onlyOver?: Cell[],
	): void {
		for (let y = pyInt(cy - ry) - 1; y < pyInt(cy + ry) + 2; y++) {
			for (let x = pyInt(cx - rx) - 1; x < pyInt(cx + rx) + 2; x++) {
				const dx = (x - cx) / Math.max(rx, 0.001);
				const dy = (y - cy) / Math.max(ry, 0.001);
				if (dx * dx + dy * dy <= 1.0)
					if (!onlyOver || onlyOver.includes(this.get(x, y)))
						this.put(x, y, ch);
			}
		}
	}

	rect(
		x0: number,
		y0: number,
		w: number,
		h: number,
		ch: Cell,
		onlyOver?: Cell[],
	): void {
		for (let y = pyRound(y0); y < pyRound(y0 + h); y++)
			for (let x = pyRound(x0); x < pyRound(x0 + w); x++)
				if (!onlyOver || onlyOver.includes(this.get(x, y))) this.put(x, y, ch);
	}

	/** Line drawn with a square brush of width w. */
	thickLine(
		x0: number,
		y0: number,
		x1: number,
		y1: number,
		ch: Cell,
		w = 2,
	): void {
		const steps = pyInt(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2) + 1;
		for (let i = 0; i <= steps; i++) {
			const t = i / steps;
			const x = x0 + (x1 - x0) * t;
			const y = y0 + (y1 - y0) * t;
			const half = (w - 1) / 2.0;
			for (let oy = 0; oy < w; oy++)
				for (let ox = 0; ox < w; ox++)
					this.put(x - half + ox, y - half + oy, ch);
		}
	}

	triangle(p0: Point, p1: Point, p2: Point, ch: Cell): void {
		const xs = [p0[0], p1[0], p2[0]];
		const ys = [p0[1], p1[1], p2[1]];
		for (let y = pyInt(Math.min(...ys)); y <= pyInt(Math.max(...ys)); y++)
			for (let x = pyInt(Math.min(...xs)); x <= pyInt(Math.max(...xs)); x++)
				if (inTriangle(x, y, p0, p1, p2)) this.put(x, y, ch);
	}

	/** Add a 1px outline around every opaque cell. */
	outline(ch: Cell = "K"): void {
		const over: Cell[] = ["B", "D", "L", "P", "W"];
		const add: Point[] = [];
		for (let y = 0; y < this.size; y++) {
			for (let x = 0; x < this.size; x++) {
				if ((this.g[y] as Cell[])[x] !== TRANSPARENT) continue;
				for (const [dx, dy] of [
					[1, 0],
					[-1, 0],
					[0, 1],
					[0, -1],
				] as Point[]) {
					if (over.includes(this.get(x + dx, y + dy))) {
						add.push([x, y]);
						break;
					}
				}
			}
		}
		for (const [x, y] of add) this.put(x, y, ch);
	}
}

function sign(
	ax: number,
	ay: number,
	bx: number,
	by: number,
	cx: number,
	cy: number,
): number {
	return (ax - cx) * (by - cy) - (bx - cx) * (ay - cy);
}

function inTriangle(
	x: number,
	y: number,
	p0: Point,
	p1: Point,
	p2: Point,
): boolean {
	const d1 = sign(x, y, p0[0], p0[1], p1[0], p1[1]);
	const d2 = sign(x, y, p1[0], p1[1], p2[0], p2[1]);
	const d3 = sign(x, y, p2[0], p2[1], p0[0], p0[1]);
	const neg = d1 < 0 || d2 < 0 || d3 < 0;
	const pos = d1 > 0 || d2 > 0 || d3 > 0;
	return !(neg && pos);
}

// -- palettes ----------------------------------------------------------------
// The cats' own palettes live in src/core/coat.ts, because the settings offer
// them as starting points for a custom coat.

export { PALETTES, type Palette };

/** Paint order, back to front. */
export const ORDER: Cell[] = ["K", "D", "B", "L", "P", "E", "W", "H"];

// -- anatomy -----------------------------------------------------------------

type Eye = "open" | "closed" | "half";

export interface Pose {
	phase?: number;
	swing?: number;
	crouch?: number;
	bob?: number;
	bodyDx?: number;
	tailAngle?: number;
	tailCurl?: number;
	tailLen?: number;
	/** Undefined is the regular tail. */
	tail?: TailName;
	headDx?: number;
	headDy?: number;
	lookUp?: number;
	eye?: Eye;
	earPerk?: number;
	reach?: number;
	breathe?: number;
	/** Bowls only: 0 empty, 1 low, 2 full. */
	fill?: number;
	/** Sitting only: pixels the heart has risen. Undefined draws no heart. */
	heart?: number;
}

/** Base colour for a part; siamese points use D on extremities. */
function fur(pal: Palette, extremity = false): Cell {
	return extremity && pal.points ? "D" : "B";
}

interface HeadOptions {
	r?: number;
	lookUp?: number;
	eye?: Eye;
	earPerk?: number;
	/** The middle of the chest, which is the side the neck is on. */
	chest: Point;
}

/** Head centred at (hx, hy), facing right. */
function drawHead(
	c: Canvas,
	pal: Palette,
	hx: number,
	hy: number,
	{ r = 5.4, lookUp = 0.0, eye = "open", earPerk = 0.0, chest }: HeadOptions,
): void {
	const ec = fur(pal, true);
	const away = Math.hypot(chest[0] - hx, chest[1] - hy);
	c.head = {
		x: hx,
		y: hy,
		r,
		neck: [(chest[0] - hx) / away, (chest[1] - hy) / away],
	};

	// Ears: triangles rooted on the skull, tips leaning back when not perked.
	const lean = 1.4 * (1.0 - earPerk);
	for (const [baseX, tipDx] of [
		[hx - 3.4, -1.0],
		[hx + 2.2, 1.0],
	] as Point[]) {
		const tip: Point = [
			baseX + tipDx * 0.6 - lean * 0.6,
			hy - r - 3.4 + lean * 0.8,
		];
		c.triangle(
			[baseX - 1.4, hy - r + 1.2],
			[baseX + 2.0, hy - r + 0.4],
			tip,
			ec,
		);
		// inner ear
		c.triangle(
			[baseX - 0.2, hy - r + 0.6],
			[baseX + 1.2, hy - r + 0.2],
			[tip[0] + tipDx * 0.2, tip[1] + 1.6],
			"P",
		);
	}

	c.ellipse(hx, hy, r, r * 0.92, fur(pal));
	// muzzle / cheek
	c.ellipse(
		hx + r * 0.55,
		hy + r * 0.42,
		r * 0.52,
		r * 0.4,
		pal.points ? "D" : "L",
	);

	if (pal.stripes)
		for (let i = 0; i < 3; i++)
			c.rect(hx - 2.5 + i * 2, hy - r * 0.95, 1, 2.4, "D", ["B"]);

	// Eye. Sits forward on the skull; rides up a little when looking up.
	const ey = hy - 0.6 - lookUp * 1.4;
	const ex = hx + 1.7;
	if (eye === "closed") {
		c.rect(ex - 1.2, ey, 3, 1, "K");
	} else {
		const h = eye === "open" ? 2 : 1;
		c.rect(ex - 1, ey - h / 2.0, 2, h + 1, "E");
		c.put(ex + 0.5, ey - h / 2.0, "W");
	}

	// Nose + mouth
	c.put(hx + r * 0.92, hy + r * 0.3, "P");
	c.put(hx + r * 0.92, hy + r * 0.3 + 1, "K");
}

/** Where a tail starts and how the pose holds it. */
interface TailPose {
	x: number;
	y: number;
	/** In degrees: 180 is straight back, 90 straight up. */
	angle: number;
	/** Bends the middle perpendicular to that direction. */
	curl: number;
	length: number;
	tail: TailName | undefined;
}

/** The regular tail's line, from the root at 0 to the tip at 1. */
function tailLine({ x, y, angle, curl, length }: TailPose) {
	const a = radians(angle);
	const dx = Math.cos(a);
	const dy = -Math.sin(a);
	const tipx = x + dx * length;
	const tipy = y + dy * length;
	// control point pushed perpendicular to the tail's axis
	const mx = x + dx * length * 0.5;
	const my = y + dy * length * 0.5;
	const ctrlx = mx + -dy * curl * 4.0;
	const ctrly = my + dx * curl * 4.0;
	return (t: number): Point => {
		const u = 1 - t;
		return [
			u * u * x + 2 * u * t * ctrlx + t * t * tipx,
			u * u * y + 2 * u * t * ctrly + t * t * tipy,
		];
	};
}

/** Tail rooted at (x, y) and extending outward, in the cat's own style. */
function drawTail(c: Canvas, pal: Palette, pose: TailPose): void {
	if (pose.tail) {
		TAIL_PLANS[pose.tail](c, pal, pose);
		return;
	}
	const tc = fur(pal, true);
	const at = tailLine(pose);
	let prev: Point | null = null;
	const steps = 14;
	for (let i = 0; i <= steps; i++) {
		const t = i / steps;
		const [px, py] = at(t);
		// taper: thick at the root, thinner at the tip
		if (prev) c.thickLine(prev[0], prev[1], px, py, tc, t < 0.65 ? 3 : 2);
		prev = [px, py];
	}

	if (pal.stripes)
		for (const t of [0.45, 0.72, 0.95]) {
			const [px, py] = at(t);
			c.thickLine(px, py, px, py, "D", 2);
		}
}

/**
 * Paint a tail as a run of discs along `line`, `radius` wide at each point.
 * `rings` are where a tabby's tail is striped.
 *
 * `edged` outlines it too, for one that lies across the cat's own body, which
 * the outline pass leaves alone.
 *
 * Discs rather than the regular tail's square brush: these are drawn fatter and
 * turn tighter, where a square's corners show. They slide along the left edge
 * instead of crossing it, which would cut the tail off.
 */
function brushTail(
	c: Canvas,
	pal: Palette,
	line: (t: number) => Point,
	radius: (t: number) => number,
	rings: number[],
	edged = false,
): void {
	const tc = fur(pal, true);
	const dab = (t: number, ch: Cell, extra = 0): void => {
		const [x, y] = line(t);
		const r = radius(t);
		c.ellipse(Math.max(x, r + 1.5), y, r + extra, r + extra, ch);
	};
	const steps = 40;
	if (edged) for (let i = 0; i <= steps; i++) dab(i / steps, "K", 1);
	for (let i = 0; i <= steps; i++) {
		const t = i / steps;
		const striped =
			pal.stripes && rings.some((ring) => Math.abs(t - ring) < 0.05);
		dab(t, striped ? "D" : tc);
	}
}

/** Turned towards straight up by `amount`, where a bigger tail has the room. */
const raised = (angle: number, amount: number): number =>
	angle + (90 - angle) * amount;

const TAIL_PLANS: Record<
	TailName,
	(c: Canvas, pal: Palette, pose: TailPose) => void
> = {
	/** A stub, with a round end. */
	bobtail: (c, pal, pose) =>
		brushTail(c, pal, tailLine({ ...pose, curl: 0, length: 3 }), () => 1.6, []),
	/** Half as long again, and thin. */
	long: (c, pal, pose) =>
		brushTail(
			c,
			pal,
			tailLine({
				...pose,
				angle: raised(pose.angle, 0.35),
				length: pose.length * 1.6,
			}),
			(t) => (t < 0.5 ? 1.5 : 1.1),
			[0.35, 0.55, 0.75, 0.97],
		),
	/** A plume: narrow at the root, widest past the middle. */
	fluffy: (c, pal, pose) =>
		brushTail(
			c,
			pal,
			tailLine({
				...pose,
				angle: raised(pose.angle, 0.3),
				length: pose.length * 1.2,
			}),
			(t) => 1.4 + 2.0 * Math.sin(Math.PI * t ** 0.9),
			[0.4, 0.65, 0.9],
		),
	/** Up, then round over the back in a ring. */
	curled: (c, pal, pose) => {
		const a = radians(pose.angle);
		const r = 2.1;
		const straight = pose.length * 0.68;
		// On a whole pixel, so the ring is as round in one frame as the next.
		const cx = Math.max(
			5,
			pyRound(pose.x + Math.cos(a) * straight + Math.sin(a) * r),
		);
		const cy = pyRound(pose.y - Math.sin(a) * straight + Math.cos(a) * r);
		const ring = (turn: number): Point => [
			cx + Math.cos(turn) * r,
			cy - Math.sin(turn) * r,
		];
		const start = a + Math.PI / 2;
		const [sx, sy] = ring(start);
		brushTail(
			c,
			pal,
			(t) => {
				const s = t / 0.35;
				return t < 0.35
					? [pose.x + (sx - pose.x) * s, pose.y + (sy - pose.y) * s]
					: ring(start - ((t - 0.35) / 0.65) * 2 * Math.PI);
			},
			(t) => (t < 0.35 ? 1.5 : 1.1),
			[0.3, 0.55, 0.8],
		);
		c.put(cx, cy, "K");
	},
};

/** How far round the front each tail reaches on a cat asleep, and how thick. */
const WRAPPED_TAILS: Record<
	Exclude<TailName, "bobtail">,
	{ tip: Point; radius: (t: number) => number }
> = {
	long: { tip: [23, 30], radius: () => 1.3 },
	fluffy: { tip: [17, 29], radius: (t) => 1.3 + 1.3 * Math.sin(Math.PI * t) },
	curled: { tip: [13, 27], radius: () => 1.3 },
};

/** One leg from `top` down to `bottom`, optionally lifted and swung. */
function drawLeg(
	c: Canvas,
	pal: Palette,
	x: number,
	top: number,
	bottom: number,
	lift = 0.0,
	forward = 0.0,
): void {
	const lc = fur(pal, true);
	const bx = x + forward;
	const by = bottom - lift;
	c.thickLine(x, top, bx, by, lc, 3);
	c.rect(bx - 1.5, by - 1, 4, 2, pal.points ? "D" : "L"); // paw
}

function applyBodyPattern(
	c: Canvas,
	pal: Palette,
	cx: number,
	cy: number,
	rx: number,
	ry: number,
): void {
	if (pal.stripes)
		for (let i = 0; i < 4; i++) {
			const sx = cx - rx * 0.6 + i * (rx * 0.42);
			c.ellipse(sx, cy - ry * 0.25, 1.0, ry * 0.75, "D", ["B"]);
		}
	if (pal.patches) {
		c.ellipse(cx - rx * 0.45, cy - ry * 0.3, rx * 0.42, ry * 0.62, "D", ["B"]);
		c.ellipse(cx + rx * 0.4, cy + ry * 0.1, rx * 0.3, ry * 0.45, "K", [
			"B",
			"L",
		]);
	}
}

// -- body plans --------------------------------------------------------------

/** Standing / walking / running: horizontal body on four legs. */
function drawQuadruped(c: Canvas, pal: Palette, p: Pose): void {
	const crouch = p.crouch ?? 0.0;
	const bob = p.bob ?? 0.0;

	const cx = 13.8 + (p.bodyDx ?? 0.0);
	const cy = 21.0 + crouch * 2.0 + bob;
	const rx = 7.6;
	const ry = 5.0 - crouch * 0.6;
	const bodyBottom = cy + ry * 0.8;
	const ph = p.phase ?? 0.0;
	const swing = p.swing ?? 0.0;

	drawTail(c, pal, {
		x: cx - rx + 0.5,
		y: cy - 1.5,
		angle: p.tailAngle ?? 118,
		curl: p.tailCurl ?? 1.0,
		length: p.tailLen ?? 8,
		tail: p.tail,
	});

	// Back legs first (far side), then front, so the near pair overlaps.
	for (const [lx, off] of [
		[7.0, 0.0],
		[9.5, 0.5],
		[18.0, 0.25],
		[20.5, 0.75],
	] as Point[]) {
		const a = (ph + off) * 2 * Math.PI;
		const lift = Math.max(0.0, Math.sin(a)) * swing;
		const fwd = Math.cos(a) * swing * 0.9;
		drawLeg(c, pal, lx, bodyBottom - 1, BASELINE, lift, fwd);
	}

	c.ellipse(cx, cy, rx, ry, fur(pal));
	c.ellipse(cx + 1, cy + ry * 0.55, rx * 0.7, ry * 0.45, "L");
	applyBodyPattern(c, pal, cx, cy, rx, ry);

	drawHead(
		c,
		pal,
		cx + rx + 1.5 + (p.headDx ?? 0.0),
		cy - 4.0 + crouch * 1.5 + (p.headDy ?? 0.0),
		{
			lookUp: p.lookUp ?? 0.0,
			eye: p.eye ?? "open",
			earPerk: p.earPerk ?? 0.4,
			chest: [cx + 3, cy],
		},
	);
}

/**
 * Sat on the ground: rump and folded hind leg flat on the floor, back rising
 * to the shoulders, front legs straight, tail lying behind with its tip up.
 *
 * Everything that carries weight reaches the bottom row. Stopping even a pixel
 * short leaves a strip of background under the cat, and it looks hung in air.
 */
function drawSitting(c: Canvas, pal: Palette, p: Pose): void {
	const cx = 14.0;
	const cy = 24.0;
	const rumpX = cx - 2.0;
	const floor = BASELINE + 0.5;

	// Along the floor, then up at the tip: the negative curl sags the middle.
	drawTail(c, pal, {
		x: rumpX - 3.0,
		y: BASELINE - 1,
		angle: p.tailAngle ?? 146,
		curl: p.tailCurl ?? -0.9,
		length: p.tailLen ?? 8,
		tail: p.tail,
	});

	// Rump, then the back up to the shoulders. The rump's ellipse runs past the
	// floor, so what is left of it ends in a flat base rather than a point.
	c.ellipse(rumpX, floor - 4.0, 5.6, 5.6, fur(pal));
	c.ellipse(cx + 1.0, cy - 0.5, 5.0, 6.2, fur(pal));
	c.ellipse(cx + 3.5, cy - 2.5, 4.0, 5.5, fur(pal));
	c.ellipse(cx + 5.5, cy - 0.5, 2.4, 4.0, "L");
	applyBodyPattern(c, pal, cx - 0.2, cy - 2.0, 7.15, 5.6);

	// Front legs straight down to the floor, far one first. On whole columns, so
	// each is an even three wide, with a line keeping them apart.
	for (const lx of [21, 18]) drawLeg(c, pal, lx, cy + 2.0, BASELINE);
	c.rect(20, BASELINE - 3, 1, 4, "K");

	// The near hind leg, folded. The same ellipse again a pixel down and back
	// leaves an even line along the top and front of the thigh.
	c.ellipse(rumpX, floor - 3.5, 4.6, 4.6, "K");
	c.ellipse(rumpX - 1.0, floor - 2.5, 4.6, 4.6, fur(pal));
	c.rect(rumpX, BASELINE - 1, 4, 2, pal.points ? "D" : "L");
	c.rect(rumpX + 4, BASELINE - 1, 1, 2, "K");

	drawHead(c, pal, cx + 7.0 + (p.headDx ?? 0.0), cy - 8.0 + (p.headDy ?? 0.0), {
		lookUp: p.lookUp ?? 0.0,
		eye: p.eye ?? "open",
		earPerk: p.earPerk ?? 0.8,
		chest: [cx + 3, cy],
	});

	if (p.heart !== undefined) {
		const hy = 3 - p.heart;
		["01010", "11111", "01110", "00100"].forEach((row, dy) => {
			[...row].forEach((bit, dx) => {
				if (bit === "1") c.put(25 + dx, hy + dy, "H");
			});
		});
	}
}

/**
 * Reared onto the hind legs, both front paws clawing forward and up.
 *
 * The head sits high and to the LEFT of the strike zone so the forelegs read
 * as limbs rather than merging into the muzzle.
 */
function drawScratching(c: Canvas, pal: Palette, p: Pose): void {
	const reach = p.reach ?? 0.0; // 0 = wound up, 1 = fully extended
	const hx = 10.5;
	const hy = 24.5;

	drawTail(c, pal, {
		x: hx - 2.5,
		y: hy + 2.0,
		// Further out for the bigger tails, or the back hides them.
		angle: 118 + reach * 12 + (p.tail ? 20 : 0),
		curl: 1.1,
		length: 7,
		tail: p.tail,
	});

	// Hind legs planted on the ground
	for (const lx of [8.5, 11.5]) drawLeg(c, pal, lx, hy + 2.0, BASELINE);

	// Rump -> waist -> chest, leaning forward. Three ellipses of shrinking
	// radius give an arched back instead of one rectangular slab.
	c.ellipse(hx, hy + 1.5, 5.6, 4.8, fur(pal));
	c.ellipse(hx + 1.8, hy - 3.5, 4.4, 4.8, fur(pal));
	c.ellipse(hx + 3.4, hy - 8.0, 3.8, 4.0, fur(pal));
	c.ellipse(hx + 4.6, hy - 5.0, 2.4, 4.2, "L");
	applyBodyPattern(c, pal, hx + 1.0, hy - 2.0, 5.2, 6.5);

	drawHead(c, pal, hx + 2.5 + (p.headDx ?? 0.0), hy - 13.0, {
		lookUp: 0.25,
		eye: p.eye ?? "open",
		earPerk: 0.3,
		chest: [hx + 3, hy - 4],
	});

	// Forelegs LAST so they sit above the torso. They reach out to the RIGHT
	// and BELOW the head, into the strike zone.
	const pawc: Cell = pal.points ? "D" : "L";
	const sx = hx + 5.0;
	const sy = hy - 8.0;
	for (const dy of [0.0, 3.5]) {
		const px = sx + 5.0 + reach * 4.5;
		const py = sy + dy - reach * 1.5;
		c.thickLine(sx, sy + dy, px, py, fur(pal, true), 3);
		c.rect(px - 1, py - 1.5, 3, 3, pawc);
		if (reach > 0.4)
			for (let i = 0; i < 3; i++) c.put(px + 2, py - 2.0 + i * 1.5, "W");
	}
}

/** Curled into a loaf, tail wrapped round the front. */
function drawSleeping(c: Canvas, pal: Palette, p: Pose): void {
	const breathe = p.breathe ?? 0.0;
	const cx = 15.0;
	const cy = 25.0 - breathe;
	const rx = 9.5;
	const ry = 5.4 + breathe;

	const { tail } = p;
	if (!tail)
		drawTail(c, pal, {
			x: cx + rx - 2,
			y: cy + ry - 2,
			angle: 340,
			curl: 1.5,
			length: 11,
			tail,
		});
	// Too short to reach round: it pokes out at the back.
	else if (tail === "bobtail")
		drawTail(c, pal, { x: 7.5, y: 26.5, angle: 165, curl: 0, length: 0, tail });

	c.ellipse(cx, cy, rx, ry, fur(pal));
	c.ellipse(cx, cy + ry * 0.5, rx * 0.85, ry * 0.5, "L");
	applyBodyPattern(c, pal, cx, cy, rx, ry);

	// The other tails come round from the back and lie along the floor. Only
	// the body breathes; the tail stays put.
	if (tail && tail !== "bobtail") {
		const { tip, radius } = WRAPPED_TAILS[tail];
		const along = (t: number): Point => {
			const u = 1 - t;
			return [
				u * u * 6.5 + 2 * u * t * 9 + t * t * tip[0],
				u * u * 26 + 2 * u * t * 33 + t * t * tip[1],
			];
		};
		brushTail(c, pal, along, radius, [0.45, 0.65, 0.85], true);
	}

	// Head tucked down against the body
	drawHead(c, pal, cx + 6.0, cy - 1.5, {
		r: 4.6,
		eye: "closed",
		earPerk: 0.0,
		chest: [cx, cy],
	});

	// zzz
	const zs: Point[] = [
		[24, 9],
		[27, 5],
	];
	zs.forEach(([zx, zy], i) => {
		if (breathe > 0 || i === 0) {
			c.rect(zx, zy, 3, 1, "W");
			c.rect(zx, zy + 2, 3, 1, "W");
			c.put(zx + 2, zy + 1, "W");
			c.put(zx + 1, zy + 1, "W");
		}
	});
}

// -- poses: animation name -> frames -----------------------------------------

export type PlanName = "quad" | "sit" | "scratch" | "sleep";

const PLANS: Record<PlanName, (c: Canvas, pal: Palette, p: Pose) => void> = {
	quad: drawQuadruped,
	sit: drawSitting,
	scratch: drawScratching,
	sleep: drawSleeping,
};

export const POSES: Record<string, [PlanName, Pose[]]> = {
	idle: [
		"quad",
		[
			{ phase: 0.0, swing: 0.0, tailAngle: 108, tailCurl: 1.0, earPerk: 0.5 },
			{
				phase: 0.0,
				swing: 0.0,
				tailAngle: 96,
				tailCurl: 1.2,
				bob: 1,
				earPerk: 0.5,
			},
		],
	],
	walk: [
		"quad",
		[0, 1, 2, 3].map((p) => ({
			phase: p / 4.0,
			swing: 2.0,
			tailAngle: 104 + (p % 2) * 10,
			tailCurl: 1.0,
			bob: (p % 2) * 0.6,
			earPerk: 0.5,
		})),
	],
	// Running: body shifted right so the streaming tail still fits the frame.
	run: [
		"quad",
		[0, 1, 2, 3].map((p) => ({
			phase: p / 4.0,
			swing: 3.4,
			crouch: 1.0,
			tailAngle: 128,
			tailCurl: 0.5,
			tailLen: 6,
			bob: p % 2 ? 1 : 0,
			earPerk: 0.15,
		})),
	],
	sit: [
		"sit",
		[
			{ tailAngle: 150, tailCurl: -0.9, earPerk: 0.8 },
			{ tailAngle: 138, tailCurl: -1.0, earPerk: 0.8, headDy: 0.6 },
		],
	],
	alert: [
		"sit",
		[
			{
				tailAngle: 134,
				tailCurl: -1.0,
				earPerk: 1.0,
				lookUp: 1.0,
				headDy: -1.2,
				headDx: 0.6,
			},
		],
	],
	scratch: [
		"scratch",
		[{ reach: 0.0 }, { reach: 0.55 }, { reach: 1.0 }, { reach: 0.4 }],
	],
	sleep: ["sleep", [{ breathe: 0.0 }, { breathe: 1.0 }]],
	// Pouncing on a mouse: wound up flat to the floor, then the spring.
	pounce: [
		"quad",
		[
			{
				phase: 0.0,
				swing: 0.0,
				crouch: 1.0,
				bob: 1.5,
				earPerk: 0.0,
				tailAngle: 128,
				tailCurl: 0.4,
				tailLen: 6,
				headDy: 1.5,
				lookUp: -0.2,
			},
			{
				phase: 0.25,
				swing: 3.0,
				crouch: 0.3,
				bodyDx: 0.8,
				earPerk: 0.6,
				tailAngle: 145,
				tailCurl: 0.6,
				tailLen: 6,
				headDy: -0.5,
			},
		],
	],
	// Purring: eyes shut, a heart drifting up.
	purr: [
		"sit",
		[
			{ eye: "closed", earPerk: 0.5, tailAngle: 150, tailCurl: -0.9, heart: 0 },
			{
				eye: "closed",
				earPerk: 0.5,
				tailAngle: 138,
				tailCurl: -1.0,
				headDy: 0.4,
				heart: 1,
			},
		],
	],
	// Grooming a partner: sat up, head bowed to lick.
	groom: [
		"sit",
		[
			{
				eye: "half",
				headDx: -1.2,
				headDy: 2.2,
				lookUp: -0.6,
				earPerk: 0.4,
				tailAngle: 150,
			},
			{
				eye: "closed",
				headDx: -1.0,
				headDy: 2.8,
				lookUp: -0.8,
				earPerk: 0.4,
				tailAngle: 140,
			},
		],
	],
	// Play-fighting: reared up, batting at the other cat.
	play: ["scratch", [{ reach: 0.2 }, { reach: 0.9 }, { reach: 0.5 }]],
	// Eating: head down at the bowl, nodding.
	eat: [
		"quad",
		[
			{
				phase: 0,
				swing: 0,
				crouch: 0.6,
				headDy: 4.0,
				lookUp: -0.8,
				earPerk: 0.3,
				tailAngle: 112,
			},
			{
				phase: 0,
				swing: 0,
				crouch: 0.6,
				headDy: 4.8,
				lookUp: -0.8,
				earPerk: 0.3,
				tailAngle: 108,
			},
		],
	],
};

// -- props -------------------------------------------------------------------
// Furniture and prey. They reuse the cell roles — B for the main colour, D for
// shading, L for highlights, K for the outline — so the canvas, the outline
// pass and the SVG emitter serve them unchanged; only the colours differ.

export const PROP_PALETTES: Record<string, Palette> = {
	bed: {
		B: "#b8654a",
		D: "#8a4a36",
		L: "#f1dcbc",
		K: "#4d3027",
		E: "#000000",
		P: "#000000",
		W: "#ffffff",
	},
	scratcher: {
		B: "#cfae72",
		D: "#8f6f3f",
		L: "#eadcb8",
		K: "#4b3a22",
		E: "#000000",
		P: "#000000",
		W: "#ffffff",
	},
	bowl: {
		B: "#4f7fbf",
		D: "#335a8c",
		L: "#9cc0ea",
		K: "#1f3350",
		E: "#000000",
		P: "#a5672f",
		W: "#ffffff",
	},
	mouse: {
		B: "#9a9aa6",
		D: "#6f6f7c",
		L: "#d2d2da",
		K: "#3a3a44",
		E: "#1e1e24",
		P: "#e9a3ad",
		W: "#ffffff",
	},
};

/** A low oval cushion. The cat's sleep loaf is drawn on top of it. */
function drawBed(c: Canvas, _p: Pose): void {
	c.rect(5, 29, 22, 3, "D"); // underside, down to the floor
	c.ellipse(16, 27.5, 13, 3.4, "B"); // bolster
	c.ellipse(16, 28.2, 9.4, 1.9, "L"); // cushion inside the rim
	c.ellipse(16, 30.5, 8.5, 0.9, "D"); // the front lip's shadow
}

/**
 * A sisal-wrapped post on a round base. `reach` leans the top, for the frame
 * shown while a cat is clawing it.
 */
function drawScratcher(c: Canvas, p: Pose): void {
	const lean = p.reach ?? 0.0;
	// 16.25, not 16: a 4-wide brush centred on a whole number lands on .5
	// offsets, which Python's half-to-even rounding sends to alternate columns.
	const x = 16.25;
	c.ellipse(16, 29.6, 7.2, 2.0, "D"); // base
	c.ellipse(16, 28.8, 5.4, 1.1, "B"); // base top
	c.thickLine(x, 29, x + lean, 7, "B", 4); // post
	for (let y = 10; y < 27; y += 4) c.rect(10, y, 12, 1, "D", ["B"]); // wraps
	c.ellipse(x + lean, 6.4, 3.4, 1.6, "L"); // cap
}

/** A shallow dish; `fill` heaps kibble in it (0 empty, 1 low, 2 full). */
function drawBowl(c: Canvas, p: Pose): void {
	const fill = p.fill ?? 0;
	c.rect(11, 29, 10, 3, "D"); // base, down to the floor
	c.ellipse(16, 27.5, 7, 3.2, "B"); // dish
	c.ellipse(16, 25.8, 7, 1.7, "L"); // rim
	if (fill >= 1) c.ellipse(16, 25, 5, fill >= 2 ? 2.6 : 1.4, "P"); // kibble
}

/** A small mouse facing right; `phase` alternates the legs and tail. */
function drawMouse(c: Canvas, p: Pose): void {
	const step = p.phase ?? 0.0;
	c.thickLine(11, 28.5, 5, 26 + step * 3, "D", 1); // tail
	c.ellipse(16, 28.5, 5.2, 2.6, "B"); // body
	c.ellipse(21.5, 28.2, 2.8, 2.3, "B"); // head
	c.ellipse(17, 29.6, 3.6, 1.1, "L"); // belly
	c.rect(20, 25, 2, 2, "P"); // ear
	c.put(22.5, 28, "E"); // eye
	c.put(24.5, 28.5, "P"); // nose
	c.rect(13 + step, 30, 2, 2, "D"); // legs
	c.rect(19 - step, 30, 2, 2, "D");
}

export type PropName = keyof typeof PROP_PALETTES;

const PROP_PLANS: Record<PropName, (c: Canvas, p: Pose) => void> = {
	bed: drawBed,
	scratcher: drawScratcher,
	bowl: drawBowl,
	mouse: drawMouse,
};

/** Prop name -> frames. */
export const PROP_POSES: Record<PropName, Pose[]> = {
	bed: [{}],
	scratcher: [{ reach: 0.0 }, { reach: 1.4 }],
	bowl: [{ fill: 0 }, { fill: 1 }, { fill: 2 }],
	mouse: [{ phase: 0 }, { phase: 1 }],
};

// -- accessories -------------------------------------------------------------
// Drawn on a canvas of their own in the same cell roles. `cat` is the finished
// frame underneath, read to keep a collar on the neck and off the background.

type AccessoryPlan = (a: Canvas, cat: Canvas, head: Head) => void;

/** The throat: just under the chin, where a bell or a bow hangs. */
function throat({ x, y, r, neck }: Head): Point {
	// Turned from the neck towards the front, so it shows on a cat in profile.
	const turn = radians(-38);
	const dx = neck[0] * Math.cos(turn) - neck[1] * Math.sin(turn);
	const dy = neck[0] * Math.sin(turn) + neck[1] * Math.cos(turn);
	// Whole pixels, so what hangs there keeps its shape from frame to frame.
	return [pyRound(x + dx * (r + 0.6)), pyRound(y + dy * (r + 0.6))];
}

/** Copy rows of cells with their top left corner at (x, y). */
function stamp(a: Canvas, x: number, y: number, rows: string[]): void {
	rows.forEach((row, dy) => {
		[...row].forEach((cell, dx) => {
			if (cell !== TRANSPARENT) a.put(x + dx, y + dy, cell as Cell);
		});
	});
}

/** A band round the neck: an arc just outside the head, on the cat only. */
const drawCollar: AccessoryPlan = (a, cat, { x, y, r, neck }) => {
	for (let py = 0; py < cat.size; py++)
		for (let px = 0; px < cat.size; px++) {
			const under = cat.get(px, py);
			if (under === TRANSPARENT || under === "K") continue;
			const dx = px - x;
			const dy = py - y;
			const d = Math.hypot(dx, dy);
			if (d < r - 0.4 || d > r + 1.5) continue;
			if ((dx * neck[0] + dy * neck[1]) / d < Math.cos(radians(62))) continue;
			a.put(px, py, d > r + 0.6 ? "D" : "B");
		}
};

/** The collar, with a round bell hanging at the throat. */
const drawBell: AccessoryPlan = (a, cat, head) => {
	const [x, y] = throat(head);
	drawCollar(a, cat, head);
	stamp(a, x - 2, y - 1, [".PPP.", "PWEEP", "PEEEP", "PEPEP", ".PPP."]);
};

/** A bow tie at the throat. */
const drawBow: AccessoryPlan = (a, _cat, head) => {
	const [x, y] = throat(head);
	stamp(a, x - 3, y - 1, [
		"BB...BB", //
		"BBBLBBB",
		"DBBDBBD",
		"DD...DD",
	]);
	a.outline("K");
};

/** A Santa hat pulled down between the ears, its tip flopped backwards. */
const drawSantaHat: AccessoryPlan = (a, _cat, { x, y, r }) => {
	stamp(a, pyRound(x) - 7, pyRound(y - r * 0.78) - 5, [
		"....BBBB....",
		"..BBBBBBB...",
		"WWBDDBBBBB..",
		"WW..DDDBBBB.",
		"...WWWWWWWWW",
		"...WWWWWWWWW",
	]);
	a.outline("K");
};

/** A striped party hat: a small cone standing between the ears. */
const drawPartyHat: AccessoryPlan = (a, _cat, { x, y, r }) => {
	stamp(a, pyRound(x) - 3, pyRound(y - r * 0.78) - 5, [
		"...L...",
		"...B...",
		"..BBB..",
		"..LLL..",
		".BBBBB.",
		".LLLLL.",
		"BBBBBBB",
	]);
	a.outline("K");
};

export const ACCESSORIES = {
	collar: drawCollar,
	bell: drawBell,
	bow: drawBow,
	"santa-hat": drawSantaHat,
	"party-hat": drawPartyHat,
} as const satisfies Record<string, AccessoryPlan>;
export type AccessoryName = keyof typeof ACCESSORIES;

/** The colours an accessory is committed in; a collar is repainted when worn. */
const ACCESSORY_PALETTES: Record<AccessoryName, Palette> = {
	collar: accessoryPalette(DEFAULT_ACCESSORY_COLOUR),
	bell: accessoryPalette(DEFAULT_ACCESSORY_COLOUR),
	bow: accessoryPalette(DEFAULT_ACCESSORY_COLOUR),
	"santa-hat": {
		...accessoryPalette("#d22f2f"),
		K: "#5e1616",
		W: "#fbfbfb",
	},
	"party-hat": {
		...accessoryPalette("#7a4fe0"),
		K: "#2f1c66",
		L: "#ffd34d",
	},
};

/** One accessory frame, for the cat drawn by the same plan and pose. */
export function buildAccessoryFrame(
	name: AccessoryName,
	plan: PlanName,
	params: Pose,
): Canvas {
	// Every palette puts the head and body in the same place, so any will do.
	const cat = buildFrame(PALETTES.black as Palette, plan, params);
	const a = new Canvas();
	if (cat.head) ACCESSORIES[name](a, cat, cat.head);
	return a;
}

// -- SVG emission ------------------------------------------------------------

const HEART_COLOUR = "#e5484d";

/**
 * Run-length merge each row into <rect> elements, grouped by cell role. The
 * role is kept as the group's class, which is what lets the runtime repaint a
 * frame: going by colour would confuse roles that happen to share one.
 *
 * @param attributes more of them for every group, with a leading space.
 */
function toGroups(c: Canvas, pal: Palette, attributes = ""): string[] {
	const runs = new Map<Cell, [number, number, number][]>();
	for (let y = 0; y < c.size; y++) {
		let x = 0;
		while (x < c.size) {
			const ch = (c.g[y] as Cell[])[x] as Cell;
			if (ch === TRANSPARENT) {
				x += 1;
				continue;
			}
			let w = 1;
			while (x + w < c.size && (c.g[y] as Cell[])[x + w] === ch) w += 1;
			const list = runs.get(ch) ?? [];
			list.push([x, y, w]);
			runs.set(ch, list);
			x += w;
		}
	}

	const out: string[] = [];
	for (const ch of ORDER) {
		const cells = runs.get(ch);
		const colour = ch === "H" ? HEART_COLOUR : pal[ch as keyof Palette];
		if (!cells || typeof colour !== "string") continue;
		out.push(`<g class="${ch}" fill="${colour}"${attributes}>`);
		for (const [x, y, w] of cells)
			out.push(`<rect x="${x}" y="${y}" width="${w}" height="1"/>`);
		out.push("</g>");
	}
	return out;
}

function toDocument(groups: string[]): string {
	const head =
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}" ` +
		`width="${SIZE}" height="${SIZE}" shape-rendering="crispEdges">`;
	return `${[head, ...groups, "</svg>"].join("\n")}\n`;
}

/** One finished drawing as an SVG. */
export function toSvg(c: Canvas, pal: Palette): string {
	return toDocument(toGroups(c, pal));
}

/**
 * One cat frame for every coat: a plain cat, then for each pattern the cells it
 * paints differently, hidden until `composeFrame` in src/core/looks.ts shows
 * the one a cat has. Left alone, the file is a plain cat.
 */
export function furSvg(plan: PlanName, params: Pose): string {
	const { B, D, L, K, E, P, W } = fixedPalette(FALLBACK_PALETTE);
	const pal: Palette = { B, D, L, K, E, P, W };
	const plain = buildFrame(pal, plan, params);
	const groups = toGroups(plain, pal);
	for (const pattern of PATTERNS) {
		if (pattern === "plain") continue;
		const marked = buildFrame({ ...pal, [pattern]: true }, plan, params);
		groups.push(
			...toGroups(
				markings(plain, marked),
				pal,
				` data-pattern="${pattern}" display="none"`,
			),
		);
	}
	return toDocument(groups);
}

/** Only the cells where `marked` differs from the `plain` cat underneath. */
function markings(plain: Canvas, marked: Canvas): Canvas {
	const c = new Canvas();
	marked.g.forEach((row, y) => {
		row.forEach((cell, x) => {
			if (cell === plain.g[y]?.[x]) return;
			// Laid on top, a pattern can recolour the cat but not cut into it.
			if (cell === TRANSPARENT)
				throw new Error(`a pattern erases the cat at ${x},${y}`);
			(c.g[y] as Cell[])[x] = cell;
		});
	});
	return c;
}

export function buildFrame(pal: Palette, plan: PlanName, params: Pose): Canvas {
	const c = new Canvas();
	PLANS[plan](c, pal, params);
	c.outline("K");
	return c;
}

export function buildPropFrame(name: PropName, params: Pose): Canvas {
	const c = new Canvas();
	PROP_PLANS[name](c, params);
	c.outline("K");
	return c;
}

/**
 * Art must not touch the left/right/top border. The bottom row is where the
 * feet legitimately sit, so it is exempt.
 */
function checkFrame(c: Canvas, label: string): void {
	const bad: string[] = [];
	const col = (x: number) =>
		c.g.some((row) => (row as Cell[])[x] !== TRANSPARENT);
	if (col(0)) bad.push("left");
	if (col(c.size - 1)) bad.push("right");
	if ((c.g[0] as Cell[]).some((cell) => cell !== TRANSPARENT)) bad.push("top");
	if (bad.length) {
		console.error(`${label}: art clipped at ${bad.join("+")} edge(s)`);
		process.exit(1);
	}
}

function main(): void {
	const here = dirname(dirname(fileURLToPath(import.meta.url)));
	const root = join(here, "src", "assets", "cats");
	rmSync(root, { recursive: true, force: true });

	let total = 0;
	for (const tail of [undefined, ...TAILS]) {
		const dir = tail ? join("tails", tail) : "fur";
		mkdirSync(join(root, dir), { recursive: true });
		for (const [anim, [plan, frames]] of Object.entries(POSES)) {
			frames.forEach((params, i) => {
				const pose = { ...params, tail };
				const file = join(dir, `${anim}_${i}.svg`);
				for (const [name, pal] of Object.entries(PALETTES))
					checkFrame(buildFrame(pal, plan, pose), `${name} ${file}`);
				writeFileSync(join(root, file), furSvg(plan, pose));
				total += 1;
			});
		}
	}
	const palettes = Object.keys(PALETTES).length;
	console.log(
		`wrote ${total} frames for ${palettes} palettes and ${TAILS.length + 1} tails`,
	);

	let worn = 0;
	for (const name of Object.keys(ACCESSORIES) as AccessoryName[]) {
		const dir = join(root, "accessories", name);
		mkdirSync(dir, { recursive: true });
		for (const [anim, [plan, frames]] of Object.entries(POSES)) {
			frames.forEach((params, i) => {
				const c = buildAccessoryFrame(name, plan, params);
				checkFrame(c, `accessories/${name}/${anim}_${i}`);
				writeFileSync(
					join(dir, `${anim}_${i}.svg`),
					toSvg(c, ACCESSORY_PALETTES[name]),
				);
				worn += 1;
			});
		}
	}
	console.log(`wrote ${worn} accessory frames`);

	const propsDir = join(root, "props");
	mkdirSync(propsDir, { recursive: true });
	let props = 0;
	for (const [name, frames] of Object.entries(PROP_POSES)) {
		const pal = PROP_PALETTES[name] as Palette;
		frames.forEach((params, i) => {
			const c = buildPropFrame(name as PropName, params);
			checkFrame(c, `props/${name}_${i}`);
			writeFileSync(join(propsDir, `${name}_${i}.svg`), toSvg(c, pal));
			props += 1;
		});
	}
	console.log(`wrote ${props} prop frames into ${propsDir}`);

	// A manifest the extension reads so it never has to guess frame counts.
	const byName = ([a]: [string, unknown], [b]: [string, unknown]) =>
		a < b ? -1 : 1;
	const names = Object.keys(PALETTES).sort();
	const anims = Object.entries(POSES).sort(byName);
	const propList = Object.entries(PROP_POSES).sort(byName);
	const manifest =
		"{\n" +
		`  "palettes": [${names.map((p) => `"${p}"`).join(", ")}],\n` +
		`  "accessories": [${Object.keys(ACCESSORIES)
			.sort()
			.map((a) => `"${a}"`)
			.join(", ")}],\n` +
		`  "tails": [${[...TAILS]
			.sort()
			.map((t) => `"${t}"`)
			.join(", ")}],\n` +
		'  "animations": {\n' +
		`${anims.map(([a, [, fr]]) => `    "${a}": ${fr.length}`).join(",\n")}` +
		"\n  },\n" +
		'  "props": {\n' +
		`${propList.map(([a, fr]) => `    "${a}": ${fr.length}`).join(",\n")}` +
		"\n  }\n}\n";
	const manifestPath = join(root, "manifest.json");
	writeFileSync(manifestPath, manifest);
	console.log(`wrote ${manifestPath}`);
}

// Only when run directly, so tests can import the helpers above.
const invoked = process.argv[1];
if (invoked && fileURLToPath(import.meta.url) === resolve(invoked)) main();
