/**
 * Snow: a few dozen pixel flakes drifting down just above the dock.
 *
 * It stays in a strip a few icons tall, so it decorates the cats' floor rather
 * than falling in front of whatever the user is working on. Turning it off lets
 * the flakes already in the air land; once they have, nothing is left to move
 * and the colony can go quiet.
 */
import type { Bounds } from "./colony.js";
import type { FlakeView } from "./types.js";

/** How high the snow starts, in icon heights. */
const HEIGHT = 3.5;
/** One flake per this many icon widths of floor, and never more than the cap. */
const SPACING = 1.2;
const MAX_FLAKES = 40;
/** Flake sizes in logical pixels. Bigger ones fall faster and look nearer. */
const SIZES = [2, 3, 4];
/** How far a flake drifts to either side, in icon widths. */
const SWAY = 0.2;

interface Flake {
	view: FlakeView;
	/** Where along the floor it falls, 0 to 1. */
	across: number;
	/** Seconds since it appeared; negative while it waits its turn. */
	age: number;
	/** Seconds from the top of the strip to the floor. */
	duration: number;
	phase: number;
	opacity: number;
}

export class Snowfall {
	private readonly _createView: (size: number) => FlakeView;
	private _flakes: Flake[] = [];

	/** @param createView makes a flake `size` logical pixels across. */
	constructor(createView: (size: number) => FlakeView) {
		this._createView = createView;
	}

	/** Whether any flake is in the air, or about to be. */
	get falling(): boolean {
		return this._flakes.length > 0;
	}

	/** @param icon the size of a dock icon in the positioning space. */
	update(dt: number, on: boolean, bounds: Bounds, icon: number): void {
		const { roam, floorY } = bounds;
		const width = roam.max - roam.min;
		const wanted = on
			? Math.min(MAX_FLAKES, Math.ceil(width / (icon * SPACING)))
			: 0;
		while (this._flakes.length < wanted) this._flakes.push(this._makeFlake());

		const height = icon * HEIGHT;
		this._flakes = this._flakes.filter((flake) => {
			flake.age += dt;
			if (flake.age >= flake.duration && on) {
				flake.across = Math.random();
				flake.age = -Math.random();
			}
			if (!on && (flake.age < 0 || flake.age >= flake.duration)) {
				flake.view.destroy();
				return false;
			}
			const fallen = Math.max(0, flake.age / flake.duration);
			const sway = Math.sin(flake.age * 1.5 + flake.phase) * icon * SWAY;
			// Whole pixels: this is pixel art, and half a pixel is a blur.
			flake.view.place(
				Math.round(roam.min + flake.across * width + sway),
				Math.round(floorY - height * (1 - fallen)),
				// Fades in at the top of the strip and melts on the floor.
				flake.opacity * Math.min(1, fallen * 4, (1 - fallen) * 8),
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
		const duration = 8 - near * 1.5 + Math.random();
		return {
			view: this._createView(SIZES[near] as number),
			across: Math.random(),
			// Spread over one fall, so the snow starts as a flurry, not a curtain.
			age: -Math.random() * duration,
			duration,
			phase: Math.random() * Math.PI * 2,
			opacity: 0.6 + near * 0.175,
		};
	}
}
