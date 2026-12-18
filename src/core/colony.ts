/**
 * The colony: everything about keeping a set of cats alive that is not physics
 * and not platform.
 *
 * Extracted so the GNOME extension and the Windows overlay share cat count,
 * what each wears, auto-sizing against the dock, sleep detection and pointer
 * idle tracking — and now the furniture and the mouse, which are the colony's
 * too. Each platform then reduces to "find the dock, build a World, call
 * update()".
 */

import { POSITION_LISTS } from "./arrange.js";
import { Cat, type CatConfig } from "./cat.js";
import { sizeInPixels } from "./cats.js";
import type { Settings } from "./config.js";
import { AUTO_POSITION } from "./config.js";
import { type Look, resolveCatLook } from "./looks.js";
import { Mouse } from "./mouse.js";
import { NameTag } from "./nameTag.js";
import {
	BOWL_PORTIONS,
	iconSpan,
	layoutProps,
	Prop,
	type PropKind,
	pinnedX,
	type Span,
} from "./props.js";
import { RubDetector } from "./rub.js";
import { currentSeason, type Season } from "./season.js";
import { CONFETTI, SNOW, Snowfall, snowArea } from "./snow.js";
import { Playground } from "./social.js";
import type {
	CatView,
	FlakeLook,
	FlakeView,
	IconRect,
	LabelView,
	Rect,
	SpriteSource,
} from "./types.js";

export const ACTIVE_INTERVAL_MS = 33; // ~30Hz while anything is happening
export const DROWSY_INTERVAL_MS = 250; // when every cat is asleep or the dock is gone
const POINTER_EPS = 2; // px of jitter that does not count as movement
const SEASON_CHECK = 60; // seconds between looks at the calendar
// Used until the dock can be measured, unless the platform remembers a size.
const DEFAULT_SIZE = 40;

/** How far the cats may walk, and where the floor is. */
export interface Bounds {
	/** Horizontal range, inclusive of the cats' own width. */
	roam: { min: number; max: number };
	/** The y the cats' feet rest on. */
	floorY: number;
}

/** Everything the simulation needs to know about the desktop this tick. */
export interface World extends Bounds {
	/** The dock or taskbar as drawn, or null when there is none in reach. */
	bar: Rect | null;
	icons: IconRect[];
	pointer: { x: number; y: number; idleTime: number };
}

/** What a platform last knew of the buttons, for while there are none. */
export interface LastButtons {
	/** Their logical size, as in {@link IconRect.logicalSize}. */
	size: number;
	/** Where they stood along the floor, or null when only the size is known. */
	span: Span | null;
}

/** The bounds of a monitor: what every platform derives them from. */
export function boundsOfMonitor(monitor: Rect): Bounds {
	return {
		roam: { min: monitor.x, max: monitor.x + monitor.w },
		floorY: monitor.y + monitor.h,
	};
}

/**
 * Turns raw pointer samples into "how long has it been still", which is what
 * makes the cats nap.
 *
 * Kept separate from the platform because the *rule* (a couple of px of jitter
 * is not movement) should not differ between them, even though GNOME asks
 * Clutter for the pointer and Windows asks GetCursorPos.
 */
export class PointerTracker {
	x = -1;
	y = -1;
	idleTime = 0;

	reset(): void {
		this.x = -1;
		this.y = -1;
		this.idleTime = 0;
	}

	update(dt: number, x: number, y: number): void {
		if (
			Math.abs(x - this.x) > POINTER_EPS ||
			Math.abs(y - this.y) > POINTER_EPS
		) {
			this.x = x;
			this.y = y;
			this.idleTime = 0;
		} else {
			this.idleTime += dt;
		}
	}

	/** The pointer as the simulation wants it. */
	get sample(): { x: number; y: number; idleTime: number } {
		return { x: this.x, y: this.y, idleTime: this.idleTime };
	}
}

export interface ColonyHost {
	readonly sprites: SpriteSource;
	/** Make a view for one more cat, already attached to the overlay. */
	createView(): CatView;
	/**
	 * Make a view for a bed, post or bowl, attached to the overlay *beneath*
	 * the cats, so a cat sleeps on its bed rather than under it.
	 */
	createPropView(): CatView;
	/**
	 * Make a view for the mouse toy, beneath the cats like a prop view, but
	 * never part of arrange mode: the mouse is not furniture.
	 */
	createToyView(): CatView;
	/** Make the label for name tags, above everything and never reactive. */
	createLabelView(): LabelView;
	/**
	 * Make a snowflake or a piece of confetti, behind everything else on the
	 * overlay and never reactive.
	 */
	createFlakeView(look: FlakeLook): FlakeView;
	/** Today's date, for the season. Tests replace it. */
	now?(): Date;
}

/**
 * Beds, posts and bowls alternate along the floor rather than clustering by
 * kind, so one of each ends up spread across the floor instead of side by side.
 */
export function interleaveProps(
	beds: number,
	scratchers: number,
	bowls = 0,
): PropKind[] {
	const out: PropKind[] = [];
	for (let i = 0; i < Math.max(beds, scratchers, bowls); i++) {
		if (i < beds) out.push("bed");
		if (i < scratchers) out.push("scratcher");
		if (i < bowls) out.push("bowl");
	}
	return out;
}

/**
 * The last item whose square, standing on the floor, holds the pointer. Edges
 * count.
 */
function squareUnderPointer<T extends { x: number; size: number }>(
	items: readonly T[],
	pointer: { x: number; y: number },
	floorY: number,
): T | null {
	let hit: T | null = null;
	for (const item of items) {
		const half = item.size * 0.5;
		if (
			pointer.x >= item.x - half &&
			pointer.x <= item.x + half &&
			pointer.y >= floorY - item.size &&
			pointer.y <= floorY
		)
			hit = item;
	}
	return hit;
}

/**
 * The prop the pointer is over, if any: the last one whose square, standing on
 * the floor, holds it. Edges count.
 */
export function propUnderPointer(
	props: readonly Prop[],
	pointer: { x: number; y: number },
	floorY: number,
): Prop | null {
	return squareUnderPointer(props, pointer, floorY);
}

/**
 * The cat the pointer is over, if any: the last one (the one drawn on top)
 * whose on-screen square, standing on the floor, holds it. Edges count.
 */
export function catUnderPointer(
	cats: readonly Cat[],
	pointer: { x: number; y: number },
	floorY: number,
): Cat | null {
	return squareUnderPointer(cats, pointer, floorY);
}

/**
 * The bowl the pointer is over, if any. Rubbing the pointer over a bowl fills
 * it.
 */
export function bowlUnderPointer(
	bowls: readonly Prop[],
	pointer: { x: number; y: number },
	floorY: number,
): Prop | null {
	return propUnderPointer(bowls, pointer, floorY);
}

export class Colony {
	readonly cats: Cat[] = [];
	/** Beds, scratching posts and bowls, left to right. */
	readonly props: Prop[] = [];
	/** The mouse currently out, if any. */
	mouse: Mouse | null = null;
	/**
	 * Set by a platform whose bar often has no buttons at all, so that the cats
	 * keep their size and the furniture its place while there are none. Only
	 * for sizing and layout: the cats are never told of buttons that are gone.
	 */
	lastButtons: LastButtons | null = null;

	private readonly _host: ColonyHost;
	/** Pairs up idle cats for games and runs them. */
	private readonly _playground = new Playground();
	/** Spots the pointer rubbing a cat, which purrs, or a bowl, which fills. */
	private readonly _rub = new RubDetector();
	/** The pointer's x on the previous tick, to tell whether it moved. */
	private _lastPointerX = Number.NaN;
	/** Made on the first update, so a colony that never runs draws nothing. */
	private _nameTag: NameTag | null = null;
	/** Two, so one can land while the other starts when the season changes. */
	private readonly _snow: Snowfall;
	private readonly _confetti: Snowfall;
	/** The season it is, and the seconds until that is looked up again. */
	private _season: Season | null = null;
	private _seasonIn = SEASON_CHECK;
	private _size = 0;
	private _layoutKey = "";
	private _mouseInterval = -1;
	private _mouseIn = 0;

	constructor(host: ColonyHost) {
		this._host = host;
		const createFlake = (look: FlakeLook) => host.createFlakeView(look);
		this._snow = new Snowfall(createFlake, SNOW);
		this._confetti = new Snowfall(createFlake, CONFETTI);
	}

	get beds(): Prop[] {
		return this.props.filter((p) => p.kind === "bed");
	}

	get scratchers(): Prop[] {
		return this.props.filter((p) => p.kind === "scratcher");
	}

	get bowls(): Prop[] {
		return this.props.filter((p) => p.kind === "bowl");
	}

	/**
	 * The Auto cat size: the dock's own icon size. A cat with a size of its own
	 * ignores this; the furniture is always drawn at it.
	 *
	 * The dock often does not exist yet when we start — on GNOME extension load
	 * order is not guaranteed, on Windows the taskbar may not have been read
	 * yet — so this is recomputed from the icons we already measured each tick,
	 * rather than once at startup. Until there are icons it is the size in
	 * {@link lastButtons}, where a platform sets that, and else a fixed one.
	 */
	sizeFor(icons: readonly IconRect[]): number {
		// Match the dock's *logical* icon size. Using the measured on-screen
		// height would make the cats scale-factor times too big on HiDPI.
		const sizes = icons.map((i) => i.logicalSize).filter((n) => n > 0);
		const median = sizes.sort((a, b) => a - b)[Math.floor(sizes.length / 2)];
		const size = median ?? this.lastButtons?.size ?? DEFAULT_SIZE;
		return Math.round(Math.min(96, Math.max(20, size)));
	}

	/** What every cat should have on today, making sure the sprites exist. */
	private _looks(settings: Settings): Look[] {
		this._seasonIn = SEASON_CHECK;
		this._season = currentSeason(
			settings.season,
			this._host.now?.() ?? new Date(),
		);
		const looks = settings.cats.map((cat) =>
			resolveCatLook(cat, settings, this._season),
		);
		this._host.sprites.wear(looks);
		return looks;
	}

	/**
	 * Add or remove cats to match their records, by id, and reapply name, look,
	 * size and temperament to the ones that stay, which otherwise carry on
	 * undisturbed. The same for the furniture, and the mouse timer.
	 *
	 * @param onRemove called for each cat about to be destroyed, so a platform
	 * can undo anything it did on that cat's behalf (GNOME releases the dock
	 * icon it was shaking).
	 */
	sync(
		settings: Settings,
		icons: readonly IconRect[],
		bounds: Bounds | null,
		onRemove?: (cat: Cat) => void,
	): void {
		const size = this.sizeFor(icons);
		const looks = this._looks(settings);

		const wanted = new Set(settings.cats.map((cat) => cat.id));
		const here = new Map<string, Cat>();
		for (const cat of this.cats.splice(0)) {
			if (wanted.has(cat.id)) {
				here.set(cat.id, cat);
				continue;
			}
			onRemove?.(cat);
			cat.destroy();
		}

		// Whoever comes later in the list is drawn on top, as the hover check
		// expects. New views start out on top, so only a cat that joins or moves
		// ahead of one already here calls for restacking.
		let restack = false;
		let last = -1;
		let joined = false;
		settings.cats.forEach((record, i) => {
			const look = looks[i]?.key ?? "";
			const pixels = sizeInPixels(record.size, size);
			let cat = here.get(record.id);
			if (cat) {
				restack ||= joined || cat.index < last;
				last = cat.index;
				cat.look = look;
				cat.name = record.name;
				cat.temperament = record.temperament;
				cat.setSize(pixels);
			} else {
				joined = true;
				// Spread new cats evenly rather than stacking them at one edge.
				const x = bounds
					? bounds.roam.min +
						((bounds.roam.max - bounds.roam.min) * (i + 1)) /
							(settings.cats.length + 1)
					: 100 + i * 60;
				cat = new Cat({
					view: this._host.createView(),
					sprites: this._host.sprites,
					look,
					id: record.id,
					name: record.name,
					size: pixels,
					x,
					index: i,
					temperament: record.temperament,
				});
			}
			this.cats.push(cat);
		});
		this.cats.forEach((cat, i) => {
			cat.index = i;
			if (restack) cat.view.raise();
		});
		this._size = size;

		this._syncProps(settings, size, icons, bounds);
		this._syncMouse(settings);
	}

	private _syncProps(
		settings: Settings,
		size: number,
		icons: readonly IconRect[],
		bounds: Bounds | null,
	): void {
		const wanted = interleaveProps(
			settings.beds,
			settings.scratchers,
			settings.bowls,
		);
		const current = this.props.map((p) => p.kind);
		const same =
			wanted.length === current.length &&
			wanted.every((kind, i) => kind === current[i]);

		if (!same) {
			// Rebuild wholesale: the layout shifts anyway, and a cat holding a
			// destroyed bed drops it on its next tick when it is no longer in
			// the list it is given.
			for (const prop of this.props) prop.destroy();
			this.props.length = 0;
			for (const kind of wanted)
				this.props.push(
					new Prop({
						kind,
						view: this._host.createPropView(),
						sprites: this._host.sprites,
						size,
						x: 0,
					}),
				);
			this._layoutKey = "";
		}
		// Pin whichever ones the user placed; the rest are laid out around them.
		const counters: Record<PropKind, number> = {
			bed: 0,
			scratcher: 0,
			bowl: 0,
		};
		for (const prop of this.props) {
			const list = settings[POSITION_LISTS[prop.kind]];
			const percent = list[counters[prop.kind]++];
			const pinned =
				percent !== undefined && percent !== AUTO_POSITION ? percent : null;
			if (pinned !== prop.pinned) {
				prop.pinned = pinned;
				this._layoutKey = "";
			}
			prop.setSize(size);
		}
		this._layout(bounds, icons);
	}

	/**
	 * Place the props, but only when the floor itself has changed shape.
	 *
	 * The icon span moves a little every time an app is launched or quit, and
	 * a bed that slid sideways under a sleeping cat would wake it to walk after
	 * it. So the layout reacts to the monitor changing and to the dock first
	 * turning up, not to every icon coming and going. Where the icons last were
	 * counts as the dock being there, so it keeps its place when they all go.
	 */
	private _layout(bounds: Bounds | null, icons: readonly IconRect[]): void {
		if (!this.props.length) return;
		const size = this.props[0].size;
		const span = iconSpan(icons) ?? this.lastButtons?.span ?? null;
		const key = bounds
			? `${bounds.roam.min}:${bounds.roam.max}:${span !== null}:${size}`
			: "none";
		if (key === this._layoutKey) return;
		this._layoutKey = key;

		if (!bounds) {
			this.props.forEach((prop, i) => {
				prop.x = 100 + i * 60;
			});
			return;
		}

		// The pinned ones go exactly where they were put, and count as
		// obstacles for the automatic ones along with the dock's icons.
		const blocked: Span[] = [];
		if (span) blocked.push(span);
		const automatic: Prop[] = [];
		for (const prop of this.props) {
			if (prop.pinned === null) {
				automatic.push(prop);
				continue;
			}
			prop.x = pinnedX(prop.pinned, bounds.roam, size);
			blocked.push({ min: prop.x - size * 0.5, max: prop.x + size * 0.5 });
		}
		const xs = layoutProps(automatic.length, bounds.roam, blocked, size);
		automatic.forEach((prop, i) => {
			prop.x = xs[i] ?? prop.x;
		});
	}

	private _syncMouse(settings: Settings): void {
		if (settings.mouseInterval !== this._mouseInterval) {
			this._mouseInterval = settings.mouseInterval;
			this._mouseIn = this._nextMouseIn();
		}
		if (settings.mouseInterval <= 0 && this.mouse) {
			this.mouse.destroy();
			this.mouse = null;
		}
	}

	/** Seconds until the next mouse: the setting, give or take half of it. */
	private _nextMouseIn(): number {
		return this._mouseInterval * (0.5 + Math.random());
	}

	private _spawnMouse(bounds: Bounds, size: number): void {
		const fromLeft = Math.random() < 0.5;
		const half = size * 0.5;
		this.mouse = new Mouse({
			view: this._host.createToyView(),
			sprites: this._host.sprites,
			size,
			x: fromLeft ? bounds.roam.min + half : bounds.roam.max - half,
			facing: fromLeft ? 1 : -1,
		});
	}

	/** Advance every cat one tick against the desktop as it is right now. */
	update(dt: number, world: World, settings: Settings): void {
		// The dock may have appeared, or changed icon size, since we last
		// looked. Cats resize to match rather than staying at the fallback.
		const size = this.sizeFor(world.icons);
		if (size !== this._size) {
			this._size = size;
			this.cats.forEach((cat, i) => {
				cat.setSize(sizeInPixels(settings.cats[i]?.size ?? "normal", size));
			});
			for (const prop of this.props) prop.setSize(size);
			this.mouse?.setSize(size);
		}
		this._layout(world, world.icons);

		// Seasons start and end while the desktop stays logged in.
		this._seasonIn -= dt;
		if (this._seasonIn <= 0) {
			const looks = this._looks(settings);
			this.cats.forEach((cat, i) => {
				cat.look = looks[i]?.key ?? cat.look;
			});
		}

		// The mouse moves first, so the cats chase where it is, not where it was.
		if (this.mouse) {
			this.mouse.update(dt, {
				roam: world.roam,
				floorY: world.floorY,
				cats: this.cats,
				fps: settings.fps,
			});
		} else if (settings.mouseInterval > 0 && this.cats.length) {
			this._mouseIn -= dt;
			if (this._mouseIn <= 0) this._spawnMouse(world, size);
		}

		const ctx = {
			roam: world.roam,
			floorY: world.floorY,
			icons: world.icons,
			pointer: world.pointer,
			neighbours: this.cats,
			beds: this.beds,
			scratchers: this.scratchers,
			bowls: this.bowls,
			mouse: this.mouse,
			cfg: settings as CatConfig,
		};

		// The cat under the pointer holds still; mark it before the cats move.
		// A pointer parked past that cat's nap delay hovers nothing, or the cat it
		// stopped on could never nap or eat, and the colony never sleep.
		const under = catUnderPointer(this.cats, world.pointer, world.floorY);
		const hovered =
			under && world.pointer.idleTime <= under.traits.napAfter ? under : null;
		for (const cat of this.cats) cat.hovered = cat === hovered;

		// Rubbing a cat makes it purr and rubbing a bowl fills it, before the
		// cats look for something to do or eat. A bowl that isn't full wins over
		// the cat hovered beside it: a hungry cat asking for food stands so close
		// that its hover square covers the bowl, and flipping between the two
		// targets would reset the detector so neither rub ever registered.
		const bowl = bowlUnderPointer(this.bowls, world.pointer, world.floorY);
		const rubTarget =
			bowl && bowl.food < BOWL_PORTIONS ? bowl : (hovered ?? bowl);
		this._rub.update(dt, world.pointer.x, rubTarget, rubTarget?.size ?? 0);
		const rubbed = this._rub.rubbing;
		if (rubbed instanceof Prop && rubbed.kind === "bowl") rubbed.refill();
		// Pet only while the pointer is still moving, so the purr ends PET_LINGER
		// after the last stroke rather than after the detector's 1.2 s window.
		// While the pointer keeps moving over the cat, the detector can keep
		// reporting a rub for up to 1.2 s after the last reversal, so the purr
		// continues during that time; once the pointer stops it ends PET_LINGER
		// later.
		if (rubbed instanceof Cat && world.pointer.x !== this._lastPointerX)
			rubbed.pet();
		this._lastPointerX = world.pointer.x;

		// Games start and end before the cats move, so each steers by its role.
		this._playground.update(dt, this.cats, settings.social);
		for (const cat of this.cats) cat.update(dt, ctx);

		this._nameTag ??= new NameTag(this._host.createLabelView());
		this._nameTag.update(dt, hovered, this.cats, world.floorY, settings);

		// Nothing falls over sleeping cats: it would keep the tick at full rate.
		const season = this._catsAsleep() ? null : this._season;
		const area = snowArea(world, world.bar);
		// The icon size again, in the space the cats are placed in.
		const [first] = this.cats;
		const icon = first ? (size * first.size) / first.iconSize : size;
		this._snow.update(
			dt,
			season === "christmas" && settings.christmasSnow,
			area,
			icon,
		);
		this._confetti.update(
			dt,
			season === "new-year" && settings.newYearConfetti,
			area,
			icon,
		);

		for (const prop of this.props)
			prop.update(
				dt,
				world.floorY,
				settings.fps,
				prop.kind === "scratcher" &&
					this.cats.some((cat) => cat.scratchingProp === prop),
			);

		if (this.mouse && (this.mouse.caught || this.mouse.gone)) {
			this.mouse.destroy();
			this.mouse = null;
			this._mouseIn = this._nextMouseIn();
		}
	}

	/** True when nothing is going to move until the user does. */
	allAsleep(): boolean {
		return !this._snow.falling && !this._confetti.falling && this._catsAsleep();
	}

	private _catsAsleep(): boolean {
		return this.cats.length > 0 && this.cats.every((c) => c.soundAsleep);
	}

	destroy(): void {
		this._playground.clear();
		this._rub.reset();
		for (const cat of this.cats) cat.destroy();
		this.cats.length = 0;
		for (const prop of this.props) prop.destroy();
		this.props.length = 0;
		this.mouse?.destroy();
		this.mouse = null;
		this._nameTag?.destroy();
		this._nameTag = null;
		this._snow.destroy();
		this._confetti.destroy();
		this._size = 0;
		this._layoutKey = "";
	}
}
