/**
 * Invariants of the generated art. These guard the sprite generator, which is
 * the only place the cats' geometry is decided.
 */
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { PATTERNS, TAILS } from "../src/core/coat.ts";
import { ACCESSORIES, SEASON_HATS } from "../src/core/looks.ts";

const CATS = join(
	dirname(fileURLToPath(import.meta.url)),
	"..",
	"src",
	"assets",
	"cats",
);
const manifest = JSON.parse(
	readFileSync(join(CATS, "manifest.json"), "utf8"),
) as {
	palettes: string[];
	animations: Record<string, number>;
	props: Record<string, number>;
	accessories: string[];
	tails: string[];
};

const GRID = 32;

interface Rect {
	x: number;
	y: number;
	w: number;
}

function paintedRects(svg: string): Rect[] {
	const out: Rect[] = [];
	const re = /<rect x="(\d+)" y="(\d+)" width="(\d+)" height="1"\/>/g;
	for (const m of svg.matchAll(re))
		out.push({ x: Number(m[1]), y: Number(m[2]), w: Number(m[3]) });
	return out;
}

/** Where the cats with other tails are, per tail and fur pattern. */
const tailDirs = manifest.tails.flatMap((tail) =>
	PATTERNS.map((pattern) => `tails/${tail}/${pattern}`),
);

/** Every frame the manifest promises: the cats' and the props'. */
function everyFrame(): { name: string; svg: string }[] {
	const names: string[] = [];
	for (const palette of [...manifest.palettes, ...tailDirs])
		for (const [animation, count] of Object.entries(manifest.animations))
			for (let i = 0; i < count; i++)
				names.push(`${palette}/${animation}_${i}.svg`);
	for (const [prop, count] of Object.entries(manifest.props))
		for (let i = 0; i < count; i++) names.push(`props/${prop}_${i}.svg`);
	return names.map((name) => ({
		name,
		svg: readFileSync(join(CATS, name), "utf8"),
	}));
}

/** Every accessory frame: one for each cat frame, per accessory. */
function accessoryFrames(): { name: string; svg: string }[] {
	return manifest.accessories.flatMap((accessory) =>
		Object.entries(manifest.animations).flatMap(([animation, count]) =>
			Array.from({ length: count }, (_, i) => {
				const name = `accessories/${accessory}/${animation}_${i}.svg`;
				return { name, svg: readFileSync(join(CATS, name), "utf8") };
			}),
		),
	);
}

describe("generated accessories", () => {
	it("has everything the settings offer, and every season's hat", () => {
		assert.deepEqual(
			[...manifest.accessories].sort(),
			[
				...ACCESSORIES,
				...Object.values(SEASON_HATS).map((hat) => hat.name),
			].sort(),
		);
	});

	it("draws each on the cats' grid, clear of the edges", () => {
		for (const { name, svg } of accessoryFrames()) {
			assert.match(svg, /viewBox="0 0 32 32"/, name);
			const rects = paintedRects(svg);
			assert.ok(rects.length > 4, `${name} looks empty`);
			for (const r of rects) {
				assert.ok(r.x > 0 && r.x + r.w < GRID, `${name}: touches a side`);
				assert.ok(r.y > 0 && r.y < GRID, `${name}: touches the top`);
			}
		}
	});

	it("has no stray frames the manifest does not know about", () => {
		const frames = Object.values(manifest.animations).reduce((n, c) => n + c);
		const dirs = readdirSync(join(CATS, "accessories"));
		assert.deepEqual(dirs.sort(), [...manifest.accessories].sort());
		for (const dir of dirs)
			assert.equal(
				readdirSync(join(CATS, "accessories", dir)).length,
				frames,
				dir,
			);
	});
});

describe("generated sprites", () => {
	it("has every frame the manifest promises", () => {
		for (const palette of manifest.palettes)
			for (const [animation, count] of Object.entries(manifest.animations))
				for (let i = 0; i < count; i++) {
					const file = join(CATS, palette, `${animation}_${i}.svg`);
					assert.ok(existsSync(file), `missing ${file}`);
				}
		for (const [prop, count] of Object.entries(manifest.props))
			for (let i = 0; i < count; i++) {
				const file = join(CATS, "props", `${prop}_${i}.svg`);
				assert.ok(existsSync(file), `missing ${file}`);
			}
	});

	it("has every tail the settings offer, and nothing else", () => {
		assert.deepEqual([...manifest.tails].sort(), [...TAILS].sort());
		assert.deepEqual(
			readdirSync(join(CATS, "tails")).sort(),
			[...TAILS].sort(),
		);
		for (const tail of TAILS)
			assert.deepEqual(
				readdirSync(join(CATS, "tails", tail)).sort(),
				[...PATTERNS].sort(),
			);
	});

	it("has the furniture and the mouse the simulation asks for", () => {
		// The cats look these up by name; a renamed prop would leave them
		// sleeping on and clawing at nothing.
		assert.equal(manifest.props.bed, 1);
		assert.equal(manifest.props.scratcher, 2, "upright and rocking");
		assert.equal(manifest.props.mouse, 2, "two running frames");
		assert.equal(manifest.animations.pounce, 2);
		assert.equal(manifest.animations.play, 3);
		assert.equal(manifest.animations.groom, 2);
		assert.equal(manifest.props.bowl, 3, "empty, low, full");
		assert.equal(manifest.animations.eat, 2);
		assert.equal(manifest.animations.purr, 2);
	});

	it("has no stray frames the manifest does not know about", () => {
		const count = (table: Record<string, number>) =>
			Object.values(table).reduce((n, c) => n + c, 0);
		const svgs = (dir: string) =>
			readdirSync(join(CATS, dir)).filter((f) => f.endsWith(".svg")).length;
		for (const palette of [...manifest.palettes, ...tailDirs])
			assert.equal(
				svgs(palette),
				count(manifest.animations),
				`${palette} has ${svgs(palette)}`,
			);
		assert.equal(svgs("props"), count(manifest.props));
	});

	it("draws every frame on the same 32x32 grid", () => {
		for (const { name, svg } of everyFrame()) {
			assert.match(svg, /viewBox="0 0 32 32"/, name);
			for (const r of paintedRects(svg)) {
				assert.ok(r.x >= 0 && r.x + r.w <= GRID, `${name}: x out of grid`);
				assert.ok(r.y >= 0 && r.y < GRID, `${name}: y out of grid`);
			}
		}
	});

	it("keeps the art clear of the left, right and top edges", () => {
		// The generator enforces this so tails are never clipped; if it ever
		// regresses the cats lose limbs at the frame border.
		for (const { name, svg } of everyFrame()) {
			for (const r of paintedRects(svg)) {
				assert.notEqual(r.x, 0, `${name}: touches the left edge`);
				assert.notEqual(r.x + r.w, GRID, `${name}: touches the right edge`);
				assert.notEqual(r.y, 0, `${name}: touches the top edge`);
			}
		}
	});

	it("puts the feet on the bottom row, so cats stand on the floor", () => {
		// Placement assumes the lowest painted pixel is the last row; a gap here
		// would make every cat hover.
		for (const { name, svg } of everyFrame()) {
			const lowest = Math.max(...paintedRects(svg).map((r) => r.y));
			assert.equal(lowest, GRID - 1, `${name}: lowest pixel at ${lowest}`);
		}
	});

	it("actually paints something in every frame", () => {
		for (const { name, svg } of everyFrame())
			assert.ok(paintedRects(svg).length > 20, `${name} looks empty`);
	});
});
