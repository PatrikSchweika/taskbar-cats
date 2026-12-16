/**
 * The habits: the one thing each temperament does that no other does.
 *
 * A habit only says where its cat would go and what it would do there. The cat
 * decides whether anything more important is going on, moves, and tells the
 * habit so on every tick, which ends whatever the habit was doing.
 *
 * Distances are in cat sizes and times in seconds, unless they say otherwise.
 */
import type { Cat, CatState } from "./cat.js";
import type { Prop } from "./props.js";
import type { HabitKind } from "./temperament.js";
import type { IconRect } from "./types.js";

/** What a habit may look at. Positions are in the drawing space. */
export interface HabitScene {
	x: number;
	size: number;
	/** How far this cat's middle can go. */
	minX: number;
	maxX: number;
	icons: readonly IconRect[];
	bowls: readonly Prop[];
	neighbours: readonly Cat[];
	self: Cat;
	pointer: { x: number; y: number; idleTime: number };
}

/** What a habit wants its cat to do now. */
export interface HabitMove {
	target: number;
	/** How fast to go there, as a share of top speed. */
	speed: number;
	/** Shown once the cat stands still. */
	pose?: CatState;
	/** Where to look in that pose. */
	face?: number;
	/** Sleep, in a bed if there is one, instead of going to `target`. */
	nap?: boolean;
	/** Pounce, travelling to `target` while doing it. */
	leap?: boolean;
}

export interface Habit {
	readonly kind: HabitKind;
	/**
	 * One tick.
	 *
	 * @param clear nothing that outranks this habit is going on. If something
	 * is, the habit ends.
	 * @returns what to do, or null to leave the cat to itself.
	 */
	step(dt: number, scene: HabitScene, clear: boolean): HabitMove | null;
	/** Somewhere the cat would rather wander to this time, or null. */
	wander?(scene: HabitScene): number | null;
}

type Range = readonly [number, number];

const NAP_EVERY: Range = [120, 240];
const NAP_SECONDS: Range = [45, 90];
const ZOOM_EVERY: Range = [90, 180];
const ZOOM_SECONDS = 10;
/** How near another cat has to settle to crowd an aloof one, and how long. */
const CROWD_GAP = 1.5;
const CROWD_SECONDS = 2;
/** How far from everyone it then goes, and how long it stays there. */
const SPACE_GAP = 4;
const SPACE_SECONDS = 10;
/** How often a wandering glutton goes to see about the bowl. */
const BOWL_CHANCE = 0.5;
const BOWL_SECONDS: Range = [10, 30];
/** Where it waits: further out than a cat that eats, which needs the room. */
const BOWL_WAIT = 1;
const BEG_EVERY: Range = [120, 240];
const BEG_SECONDS = 5;
/** Give up on reaching a spot after this long. */
const WALK_SECONDS = 60;

/** No stalk starts nearer than this: there has to be room to spring. */
const STALK_FROM = 3;
const CREEP_FROM = 6;
/** Once creeping, the pointer may get this much further before it runs again. */
const CREEP_SLACK = 1;
const CREEP_SPEED = 0.3;
const CREEP_SECONDS = 8;
const SPRING_FROM = 1.5;
const WATCH_SECONDS: Range = [0.5, 1];
/** How far short of the pointer it lands. */
const LAND_SHORT = 0.3;
const STALK_REST: Range = [5, 10];
/** How far the pointer must move after a pounce to be worth another. */
const MOVED = 0.5;

const between = ([min, max]: Range): number =>
	min + Math.random() * (max - min);

const clamp = (v: number, lo: number, hi: number): number =>
	v < lo ? lo : v > hi ? hi : v;

/** Counts down to the next time, from a random point so no two cats keep step. */
class Every {
	private readonly _range: Range;
	private _left: number;

	constructor(range: Range) {
		this._range = range;
		this._left = Math.random() * between(range);
	}

	/** @returns whether it is time. Waits while the cat is asleep. */
	due(dt: number, self: Cat): boolean {
		if (self.state !== "sleep") this._left -= dt;
		return this._left <= 0;
	}

	again(): void {
		this._left = between(this._range);
	}
}

/** Lazy: nods off now and then while its user is at work. */
class NapHabit implements Habit {
	readonly kind = "nap";
	private readonly _every = new Every(NAP_EVERY);
	/** Seconds of sleep left, or 0 when it is not napping. */
	private _left = 0;

	step(dt: number, scene: HabitScene, clear: boolean): HabitMove | null {
		const { self } = scene;
		if (!clear) {
			this._left = 0;
			return null;
		}
		if (this._left > 0) {
			if (self.state === "sleep") this._left = Math.max(0, this._left - dt);
		} else if (this._every.due(dt, self) && !self.play && !self.rooted) {
			this._every.again();
			this._left = between(NAP_SECONDS);
		}
		if (this._left <= 0) return null;
		return { target: scene.x, speed: self.traits.pace, nap: true };
	}
}

/** Playful: tears off to the far end of the floor, for no reason at all. */
class ZoomiesHabit implements Habit {
	readonly kind = "zoomies";
	private readonly _every = new Every(ZOOM_EVERY);
	private _left = 0;
	private _target = 0;

	step(dt: number, scene: HabitScene, clear: boolean): HabitMove | null {
		const due = this._every.due(dt, scene.self);
		if (!clear) {
			this._left = 0;
			return null;
		}
		const { x, minX, maxX } = scene;
		if (this._left > 0) this._left -= dt;
		else if (due) {
			this._every.again();
			this._left = ZOOM_SECONDS;
			this._target = maxX - x > x - minX ? maxX : minX;
		}
		if (Math.abs(this._target - x) < scene.size * 0.5) this._left = 0;
		return this._left > 0 ? { target: this._target, speed: 1 } : null;
	}
}

/** Aloof: moves away from whoever settles beside it. */
class DistanceHabit implements Habit {
	readonly kind = "distance";
	/** How long somebody has been sitting too close. */
	private _crowded = 0;
	/** Where it went for some space, while it goes and stays there. */
	private _spot: number | null = null;
	/** Seconds until it may move away again, once it is there. */
	private _stay = 0;
	private _walk = 0;

	step(dt: number, scene: HabitScene, clear: boolean): HabitMove | null {
		const { x, size, self } = scene;
		const arrived =
			this._spot === null ||
			Math.abs(this._spot - x) < size * 0.5 ||
			this._walk <= 0;
		if (arrived) this._stay = Math.max(0, this._stay - dt);
		else this._walk -= dt;
		if (!clear) {
			this._spot = null;
			this._crowded = 0;
			return null;
		}
		if (this._stay <= 0) {
			this._spot = null;
			const close = scene.neighbours.some(
				(cat) =>
					cat !== self &&
					Math.abs(cat.vx) <= 6 &&
					Math.abs(cat.x - x) < CROWD_GAP * size,
			);
			this._crowded = close ? this._crowded + dt : 0;
			if (this._crowded >= CROWD_SECONDS) {
				this._crowded = 0;
				this._stay = SPACE_SECONDS;
				this._walk = WALK_SECONDS;
				this._spot = roomiestSpot(scene);
			}
		}
		if (this._spot === null) return null;
		return { target: this._spot, speed: self.traits.pace };
	}
}

/**
 * The nearest place with {@link SPACE_GAP} to every other cat, or the one with
 * most if there is none. Where it is now, unless elsewhere is clearly better.
 */
function roomiestSpot(scene: HabitScene): number {
	const { x, size, minX, maxX, self } = scene;
	const others = scene.neighbours.filter((cat) => cat !== self);
	const room = (at: number) =>
		Math.min(...others.map((cat) => Math.abs(cat.x - at))) / size;
	// A little more than asked for, as a cat stops just short of its target.
	const enough = SPACE_GAP + 0.3;
	let best = x;
	let most = room(x) + 0.25;
	let nearest: number | null = null;
	for (let at = minX; at <= maxX; at += size / 4) {
		const here = room(at);
		if (here > most) {
			most = here;
			best = at;
		}
		if (
			here >= enough &&
			(nearest === null || Math.abs(at - x) < Math.abs(nearest - x))
		)
			nearest = at;
	}
	return nearest ?? best;
}

/** Glutton: waits by the bowl, or begs at the end of the icons without one. */
class FoodHabit implements Habit {
	readonly kind = "food";
	private readonly _every = new Every(BEG_EVERY);
	/** The bowl it waits by, and on which side. */
	private _bowl: Prop | null = null;
	private _side = 1;
	private _begging = false;
	/** Whether it has arrived, after which it stays put. */
	private _there = false;
	/** Seconds left there once it has arrived, and to get there. */
	private _stay = 0;
	private _walk = 0;

	step(dt: number, scene: HabitScene, clear: boolean): HabitMove | null {
		const { self, bowls } = scene;
		const due = !bowls.length && this._every.due(dt, self);
		if (!clear || (this._bowl && !bowls.includes(this._bowl)))
			this._bowl = null;
		if (!clear || bowls.length) this._begging = false;
		if (!clear) return null;

		if (due && !this._begging && !self.rooted) {
			this._every.again();
			this._begging = true;
			this._there = false;
			this._stay = BEG_SECONDS;
			this._walk = WALK_SECONDS;
		}
		if (!this._bowl && !this._begging) return null;

		const target = this._bowl
			? this._waitingPlace(this._bowl, scene)
			: beggingPlace(scene);
		// Another glutton may hold it off the exact spot.
		this._there ||= Math.abs(target - scene.x) < scene.size * 0.4;
		if (this._there && Math.abs(self.vx) <= 6) this._stay -= dt;
		else this._walk -= dt;
		if (this._stay <= 0 || this._walk <= 0) {
			this._bowl = null;
			this._begging = false;
			return null;
		}
		const speed = self.traits.pace;
		if (!this._there) return { target, speed };
		return {
			target: scene.x,
			speed,
			pose: this._bowl ? "sit" : "alert",
			face: this._bowl ? this._bowl.x : iconsMiddle(scene.icons),
		};
	}

	wander(scene: HabitScene): number | null {
		const { bowls, x } = scene;
		if (!bowls.length || Math.random() >= BOWL_CHANCE) return null;
		const bowl = bowls[Math.floor(Math.random() * bowls.length)];
		this._bowl = bowl;
		this._side = Math.sign(x - bowl.x) || 1;
		this._there = false;
		this._stay = between(BOWL_SECONDS);
		this._walk = WALK_SECONDS;
		return this._waitingPlace(bowl, scene);
	}

	private _waitingPlace(bowl: Prop, { size, minX, maxX }: HabitScene): number {
		return clamp(bowl.x + this._side * size * BOWL_WAIT, minX, maxX);
	}
}

/** What a begging cat looks at. */
function iconsMiddle(icons: readonly IconRect[]): number | undefined {
	if (!icons.length) return undefined;
	const left = Math.min(...icons.map((i) => i.x));
	return (left + Math.max(...icons.map((i) => i.x + i.w))) / 2;
}

/** Just outside the nearer end of the icons, or right here without any. */
function beggingPlace({ x, size, minX, maxX, icons }: HabitScene): number {
	if (!icons.length) return x;
	const left = Math.min(...icons.map((i) => i.x)) - size * 0.5;
	const right = Math.max(...icons.map((i) => i.x + i.w)) + size * 0.5;
	return clamp(x - left < right - x ? left : right, minX, maxX);
}

type Phase = "off" | "run" | "creep" | "watch" | "leap" | "rest";

/** Hunter: runs at the pointer, creeps up on it, and springs. */
class StalkHabit implements Habit {
	readonly kind = "stalk";
	private _phase: Phase = "off";
	/** Seconds left of the phases that have an end. */
	private _left = 0;
	private _landing = 0;
	/** The cat has left the ground: it is in the pouncing state. */
	private _sprung = false;
	/** Where the pointer was at the last pounce. */
	private _pounced: { x: number; y: number } | null = null;

	step(dt: number, scene: HabitScene, clear: boolean): HabitMove | null {
		const { x, size, minX, maxX, pointer, self } = scene;

		// A cat in the air comes down, whatever happens meanwhile.
		if (this._phase === "leap") {
			const airborne = self.state === "pounce";
			if (airborne) this._sprung = true;
			if (airborne || (clear && !this._sprung))
				return { target: this._landing, speed: 1, leap: true };
			this._rest();
		}
		if (this._phase === "rest") {
			this._left -= dt;
			if (this._left > 0) return null;
			this._phase = "off";
		}
		if (!clear) {
			this._phase = "off";
			return null;
		}

		// The pointer can be a little beyond the ends of the floor.
		const prey = clamp(pointer.x, minX, maxX);
		const gap = Math.abs(prey - x) / size;
		if (this._phase === "off") {
			if (gap < STALK_FROM || !this._isNews(pointer, size)) return null;
			this._phase = "run";
		}
		if (this._phase === "watch") {
			this._left -= dt;
			if (gap >= STALK_FROM) this._phase = "run";
			else if (this._left <= 0) return this._spring(prey, scene);
			else return { target: x, speed: 0, pose: "alert", face: prey };
		}
		if (this._phase === "run" && gap <= CREEP_FROM) {
			this._phase = "creep";
			this._left = CREEP_SECONDS;
		}
		if (this._phase === "creep") {
			this._left -= dt;
			if (gap > CREEP_FROM + CREEP_SLACK) this._phase = "run";
			else if (gap <= SPRING_FROM) {
				this._phase = "watch";
				this._left = between(WATCH_SECONDS);
				return { target: x, speed: 0, pose: "alert", face: prey };
			} else if (this._left <= 0) {
				// Somebody is in the way. Near enough will do, or never mind.
				if (gap < STALK_FROM) return this._spring(prey, scene);
				this._pounced = { x: pointer.x, y: pointer.y };
				this._rest();
				return null;
			}
		}
		return { target: prey, speed: this._phase === "run" ? 1 : CREEP_SPEED };
	}

	/** Whether the pointer is somewhere else than it last pounced at. */
	private _isNews({ x, y }: { x: number; y: number }, size: number): boolean {
		const last = this._pounced;
		return !last || Math.hypot(x - last.x, y - last.y) > MOVED * size;
	}

	private _spring(prey: number, { x, size, pointer }: HabitScene): HabitMove {
		this._phase = "leap";
		this._sprung = false;
		this._pounced = { x: pointer.x, y: pointer.y };
		const reach = Math.max(0, Math.abs(prey - x) - LAND_SHORT * size);
		this._landing = x + Math.sign(prey - x) * reach;
		return { target: this._landing, speed: 1, leap: true };
	}

	private _rest(): void {
		this._phase = "rest";
		this._left = between(STALK_REST);
	}
}

/** A habit of this kind for one cat, or null for a cat without one. */
export function makeHabit(kind: HabitKind | null): Habit | null {
	switch (kind) {
		case "nap":
			return new NapHabit();
		case "zoomies":
			return new ZoomiesHabit();
		case "distance":
			return new DistanceHabit();
		case "food":
			return new FoodHabit();
		case "stalk":
			return new StalkHabit();
		case null:
			return null;
	}
}
