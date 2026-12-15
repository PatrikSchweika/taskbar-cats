/**
 * Snow: a few dozen pixel flakes drifting down along the cats' floor. Confetti
 * is the same thing in other shapes and colours.
 *
 * It starts no higher than the top of the dock or taskbar, so it never falls
 * over whatever the user is working on. Turning it off lets the flakes already in
 * the air land, or melt if they have far to go; once they have, nothing is left
 * to move and the colony can go quiet.
 */
import type { Bounds } from "./colony.js";
import type { FlakeLook, FlakeView, Rect } from "./types.js";

/** Never more than this in the air, however wide the floor. */
const MAX_FLAKES = 40;
/** How far a flake drifts to either side, in icon widths. */
const SWAY = 0.2;
/** Room for the flake itself at the area's right and bottom edges, likewise. */
const FLAKE = 0.1;
/** The least that room may be: the longest side of any flake, in pixels. */
const LONGEST = 4;
/** Seconds for a flake to melt once it has stopped snowing. */
const MELT = 3;

interface FlakeStyle {
	/** One flake for this much room, in square icons. */
	room: number;
	/** Width and height, far to near. Nearer ones fall faster. */
	sizes: readonly (readonly [number, number])[];
	colours: readonly string[];
	/** How solid the farthest are, up to 0.95 for the nearest. */
	opacity: number;
	/** How fast the farthest fall, in icon heights per second. */
	speed: number;
	/** How fast they drift from side to side, in radians per second. */
	flutter: number;
}

export const SNOW: FlakeStyle = {
	room: 2.3,
	sizes: [
		[2, 2],
		[3, 3],
		[4, 4],
	],
	colours: ["#f4f9ff"],
	opacity: 0.6,
	speed: 0.3,
	flutter: 1.5,
};

/**
 * Slips of paper, some falling flat and some on edge. Thicker and more solid
 * than snow, as small specks of colour are easily lost on a dark dock.
 */
export const CONFETTI: FlakeStyle = {
	room: 1.2,
	sizes: [
		[3, 2],
		[2, 4],
		[4, 3],
	],
	colours: ["#f5c542", "#ec5f8f", "#3fbfae", "#8f6fe8", "#4f9de0"],
	opacity: 0.8,
	speed: 0.35,
	flutter: 2.2,
};

interface Flake {
	view: FlakeView;
	/** Where across the area it falls, 0 to 1. */
	across: number;
	/** Seconds until it appears at the top. */
	wait: number;
	/** How far down the area it is, 0 to 1. */
	fallen: number;
	/** Icon heights per second. */
	speed: number;
	phase: number;
	opacity: number;
}

/**
 * Where it may snow: the whole width of the floor, as high as the bar.
 *
 * A floating dock is only as wide as its icons, but the cats walk on past it
 * and so does the snow. A bar anywhere but along the floor keeps the snow to
 * itself: a strip as high as a side dock would be the whole desktop.
 */
export function snowArea(
	{ roam, floorY }: Bounds,
	bar: Rect | null,
): Rect | null {
	if (!bar) return null;
	const alongFloor = bar.w >= bar.h && floorY - (bar.y + bar.h) < bar.h;
	if (!alongFloor) return bar;
	return {
		x: roam.min,
		y: bar.y,
		w: roam.max - roam.min,
		h: floorY - bar.y,
	};
}

export class Snowfall {
	private readonly _createView: (look: FlakeLook) => FlakeView;
	private readonly _style: FlakeStyle;
	private _flakes: Flake[] = [];
	private _time = 0;
	/** 1 while it snows, then down to 0 as what is left melts. */
	private _strength = 1;

	constructor(createView: (look: FlakeLook) => FlakeView, style = SNOW) {
		this._createView = createView;
		this._style = style;
	}

	/** Whether any flake is in the air, or about to be. */
	get falling(): boolean {
		return this._flakes.length > 0;
	}

	/**
	 * @param area where it may snow, from {@link snowArea}; null for nowhere.
	 * @param icon the size of a dock icon in the positioning space.
	 */
	update(dt: number, on: boolean, area: Rect | null, icon: number): void {
		if (!area) {
			this.destroy();
			return;
		}
		this._time += dt;
		this._strength = on ? 1 : this._strength - dt / MELT;
		const wanted = on
			? Math.min(
					MAX_FLAKES,
					Math.ceil((area.w * area.h) / (icon * icon * this._style.room)),
				)
			: 0;
		while (this._flakes.length < wanted) this._flakes.push(this._makeFlake());

		// The sway is kept off both ends, so no flake drifts out of it.
		const sway = icon * SWAY;
		const flakeRoom = Math.max(LONGEST, icon * FLAKE);
		const width = Math.max(0, area.w - 2 * sway - flakeRoom);
		const height = Math.max(1, area.h - flakeRoom);
		this._flakes = this._flakes.filter((flake) => {
			if (flake.wait > 0) flake.wait -= dt;
			else flake.fallen += (flake.speed * icon * dt) / height;
			const landed = flake.fallen >= 1;
			if (!on && (landed || flake.wait > 0 || this._strength <= 0)) {
				flake.view.destroy();
				return false;
			}
			if (landed) {
				flake.across = Math.random();
				flake.fallen = 0;
				flake.wait = Math.random();
			}
			const drift =
				Math.sin(this._time * this._style.flutter + flake.phase) * sway;
			// Whole pixels: this is pixel art, and half a pixel is a blur.
			flake.view.place(
				Math.round(area.x + sway + flake.across * width + drift),
				Math.round(area.y + flake.fallen * height),
				// Fades in at the top and melts at the bottom.
				flake.opacity *
					this._strength *
					Math.min(1, flake.fallen * 4, (1 - flake.fallen) * 6),
			);
			return true;
		});
	}

	destroy(): void {
		for (const flake of this._flakes) flake.view.destroy();
		this._flakes = [];
	}

	private _makeFlake(): Flake {
		const { sizes, colours, opacity, speed } = this._style;
		const near = Math.floor(Math.random() * sizes.length);
		const [width, height] = sizes[near] as readonly [number, number];
		const colour = colours[
			Math.floor(Math.random() * colours.length)
		] as string;
		return {
			view: this._createView({ width, height, colour }),
			across: Math.random(),
			// Spread out, so the snow starts as a flurry, not a curtain.
			wait: Math.random() * 4,
			fallen: 0,
			speed: speed + near * 0.12 + Math.random() * 0.08,
			phase: Math.random() * Math.PI * 2,
			opacity: opacity + (near * (0.95 - opacity)) / 2,
		};
	}
}
