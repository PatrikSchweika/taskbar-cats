/**
 * Snow: a few dozen pixel flakes drifting down along the cats' floor.
 *
 * It starts no higher than the top of the dock or taskbar, so it never falls
 * over whatever the user is working on. Turning it off lets the flakes already in
 * the air land, or melt if they have far to go; once they have, nothing is left
 * to move and the colony can go quiet.
 */
import type { Bounds } from "./colony.js";
import type { FlakeView, Rect } from "./types.js";

/** One flake for this much room, in square icons, and never more than the cap. */
const AREA = 2.3;
const MAX_FLAKES = 40;
/** Flake sizes in logical pixels. Bigger ones fall faster and look nearer. */
const SIZES = [2, 3, 4];
/** How far a flake drifts to either side, in icon widths. */
const SWAY = 0.2;
/** Room for the flake itself at the area's right and bottom edges, likewise. */
const FLAKE = 0.1;
/** Seconds for a flake to melt once it has stopped snowing. */
const MELT = 3;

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
	private readonly _createView: (size: number) => FlakeView;
	private _flakes: Flake[] = [];
	private _time = 0;
	/** 1 while it snows, then down to 0 as what is left melts. */
	private _strength = 1;

	/** @param createView makes a flake `size` logical pixels across. */
	constructor(createView: (size: number) => FlakeView) {
		this._createView = createView;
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
					Math.ceil((area.w * area.h) / (icon * icon * AREA)),
				)
			: 0;
		while (this._flakes.length < wanted) this._flakes.push(this._makeFlake());

		// The sway is kept off both ends, so no flake drifts out of it.
		const sway = icon * SWAY;
		const width = Math.max(0, area.w - 2 * sway - icon * FLAKE);
		const height = Math.max(1, area.h - icon * FLAKE);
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
			const drift = Math.sin(this._time * 1.5 + flake.phase) * sway;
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
		const near = Math.floor(Math.random() * SIZES.length);
		return {
			view: this._createView(SIZES[near] as number),
			across: Math.random(),
			// Spread out, so the snow starts as a flurry, not a curtain.
			wait: Math.random() * 4,
			fallen: 0,
			speed: 0.3 + near * 0.12 + Math.random() * 0.08,
			phase: Math.random() * Math.PI * 2,
			opacity: 0.6 + near * 0.175,
		};
	}
}
