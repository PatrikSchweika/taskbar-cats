/**
 * Arrange mode on Plasma: the user drags the furniture along the panel.
 *
 * What a press, a move and a release do is core/arrange.ts's. This adds what is
 * KDE's: the strip never takes the mouse, so a window of its own, the handle,
 * lies over the piece under the pointer and takes the press. The toolbar is
 * another. Where the pointer goes after that is read on every tick.
 *
 * Positions are in the strip's own space, unless they are said to be KWin's.
 */
import {
	ARRANGE_EMPTY_HINT,
	ARRANGE_HINT,
	Arranger,
	resetAllPositions,
} from "../../core/arrange.js";
import {
	type Bounds,
	type Colony,
	propUnderPointer,
} from "../../core/colony.js";
import type { Prop } from "../../core/props.js";
import type { Rect } from "../../core/types.js";
import type { SettingsStore } from "./store.js";

/** Milliseconds between ticks: a frame, so that a piece follows the pointer. */
export const ARRANGING_INTERVAL_MS = 16;
/** Between the toolbar and the tallest piece, in px, as on GNOME. */
export const TOOLBAR_GAP = 8;

interface Point {
	x: number;
	y: number;
}

/** What there is to draw while arranging. */
export interface Arranging {
	hint: string;
	/** In KWin's positions. @see toolbarPlace */
	toolbar: { centreX: number; bottom: number };
	/** In KWin's positions, over one piece of furniture. */
	handle: Rect | null;
	/** Around every piece, in the strip's space. */
	outlines: { rect: Rect; pinned: boolean }[];
}

/** The piece that is held. */
interface Held {
	prop: Prop;
	/** Where it goes back to if it is not let go properly. */
	home: number;
	/** Where the drag has it. */
	at: number;
}

export class ArrangeMode {
	private readonly _colony: Colony;
	private readonly _store: SettingsStore;
	private readonly _now: () => number;
	private readonly _onChange: () => void;
	/** While it is on. */
	private _arranger: Arranger | null = null;
	private _held: Held | null = null;
	/** When the last press was, in milliseconds. */
	private _pressedAt = Number.NEGATIVE_INFINITY;

	/**
	 * @param now in milliseconds.
	 * @param onChange is told when it goes on or off, also when by itself.
	 */
	constructor(
		colony: Colony,
		store: SettingsStore,
		now: () => number,
		onChange: () => void,
	) {
		this._colony = colony;
		this._store = store;
		this._now = now;
		this._onChange = onChange;
	}

	get on(): boolean {
		return this._arranger !== null;
	}

	start(): void {
		if (this._arranger) return;
		this._arranger = new Arranger(this._colony);
		this._onChange();
	}

	/** However it ended. A piece that is still held goes back. */
	stop(): void {
		if (!this._arranger) return;
		this.drop();
		this._arranger = null;
		this._onChange();
	}

	press(at: Point, bounds: Bounds): void {
		// Its release was never reported, so it is let go now.
		if (this._held) this.release(bounds);
		const now = this._now();
		// With the clock set back, any two clicks would be a double click.
		if (now < this._pressedAt) this._arranger?.cancel();
		this._pressedAt = now;
		this._arranger?.press(now / 1000, at.x, at.y, bounds.floorY);
		const prop = this._arranger?.pressed;
		if (prop) this._held = { prop, home: prop.x, at: prop.x };
	}

	/** Let go: store where the piece is, if it was moved. */
	release({ roam }: Bounds): void {
		const held = this._held;
		this._held = null;
		const { settings } = this._store;
		const dragged = Boolean(this._arranger?.dragging);
		const patch = this._arranger?.release(this._now() / 1000, settings, roam);
		const stored = Boolean(patch && this._store.update(patch));
		// Only a new place has the colony put it there. After a click, or when that
		// is where it was pinned already, nobody else does.
		if (held && !(dragged && stored)) held.prop.x = held.home;
	}

	/** Put the piece that is held back, and store nothing. */
	drop(): void {
		const held = this._held;
		if (!held) return;
		this._held = null;
		this._arranger?.cancel();
		held.prop.x = held.home;
	}

	resetAll(): void {
		if (!this._arranger) return;
		this.drop();
		this._store.update(resetAllPositions());
	}

	/** To be called before the colony moves. May end it, after a long time. */
	tick(dt: number, pointer: Point, { roam }: Bounds): void {
		if (!this._arranger) return;
		if (!this._arranger.tick(dt)) {
			this.stop();
			return;
		}
		const held = this._held;
		if (!held) return;
		// The furniture is rebuilt when there is more or less of it.
		if (!this._colony.props.includes(held.prop)) {
			this.drop();
			return;
		}
		keepHold(held);
		this._arranger.move(pointer.x, roam);
		held.at = held.prop.x;
	}

	/**
	 * To be called once the colony has moved.
	 *
	 * @param pointer null when there is something else over the furniture there.
	 * @param strip where the strip is, in KWin's positions.
	 * @param size a piece would have, for when there is none.
	 */
	scene(
		pointer: Point | null,
		{ floorY, roam }: Bounds,
		strip: Rect,
		size: number,
	): Arranging | null {
		if (!this._arranger) return null;
		if (this._held) keepHold(this._held);
		const { props } = this._colony;
		const over =
			this._held?.prop ?? (pointer && propUnderPointer(props, pointer, floorY));
		const tallest = props.length ? Math.max(...props.map((p) => p.size)) : size;
		const handle = over && rectOf(over, floorY);
		return {
			hint: props.length ? ARRANGE_HINT : ARRANGE_EMPTY_HINT,
			toolbar: {
				centreX: strip.x + (roam.min + roam.max) / 2,
				bottom: strip.y + floorY - tallest - TOOLBAR_GAP,
			},
			handle: handle && {
				...handle,
				x: strip.x + handle.x,
				y: strip.y + handle.y,
			},
			outlines: props.map((prop) => ({
				rect: rectOf(prop, floorY),
				pinned: prop.pinned !== null,
			})),
		};
	}
}

/**
 * All of the furniture may be laid out again in the middle of a drag. Then that is
 * where this piece belongs from now on, but it stays in the user's hand.
 */
function keepHold(held: Held): void {
	if (held.prop.x === held.at) return;
	held.home = held.prop.x;
	held.prop.x = held.at;
}

/** Where a piece is drawn. */
function rectOf({ x, size }: Prop, floorY: number): Rect {
	return {
		x: Math.round(x - size / 2),
		y: Math.round(floorY - size),
		w: size,
		h: size,
	};
}

/**
 * Where the toolbar goes, once QML knows how large it is. Never out of the strip,
 * which is on the screen.
 */
export function toolbarPlace(
	{ centreX, bottom }: Arranging["toolbar"],
	size: { w: number; h: number },
	strip: Rect,
): Point {
	// Not in the parameters: see brokenParameters() in tools/kde.ts.
	const { w, h } = size;
	const left = Math.min(Math.round(centreX - w / 2), strip.x + strip.w - w);
	return {
		x: Math.max(strip.x, left),
		y: Math.max(strip.y, Math.round(bottom - h)),
	};
}
