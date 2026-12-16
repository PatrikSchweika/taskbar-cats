import type { Cat, CatConfig, CatContext } from "../../../src/core/cat.ts";
import type { CatRecord } from "../../../src/core/cats.ts";
import {
	type Bounds,
	Colony,
	type ColonyHost,
	type World,
} from "../../../src/core/colony.ts";
import { defaultSettings, type Settings } from "../../../src/core/config.ts";
import type { Look } from "../../../src/core/looks.ts";
import { Mouse } from "../../../src/core/mouse.ts";
import { Prop, type PropKind } from "../../../src/core/props.ts";
import {
	type Temperament,
	TRAITS,
	type Traits,
} from "../../../src/core/temperament.ts";
import type {
	CatView,
	FlakeLook,
	FlakeView,
	FrameHandle,
	IconRect,
	LabelView,
	SpriteSource,
} from "../../../src/core/types.ts";

/** A SpriteSource whose frames identify themselves, so tests can read them. */
export function fakeSprites(): SpriteSource {
	return {
		wear: () => {},
		frames: (look: string, animation: string) =>
			[0, 1, 2, 3].map((frame) => ({ look, animation, frame })),
		// A bowl has a frame per fill level, like the real manifest.
		propFrames: (name: string) =>
			(name === "bowl" ? [0, 1, 2] : [0, 1]).map((frame) => ({
				prop: name,
				frame,
			})),
	};
}

let raises = 0;

/**
 * A CatView that just records what the simulation pushed at it.
 *
 * This is the whole rendering contract, which is the point: the physics tests
 * need no windowing system at all, and the same fake stands in for St.Icon and
 * for a DOM element.
 */
export class FakeCatView implements CatView {
	x = 0;
	y = 0;
	facing = 1;
	logicalSize = 0;
	frame: FrameHandle = null;
	destroyed = false;
	/** When this was last put on top, among all views; 0 for never. */
	raisedAt = 0;

	/**
	 * Simulated HiDPI scale: what the platform actually allocates for a given
	 * logical size. St allocates `icon_size * scale_factor`, which is the crux
	 * of the HiDPI bug the tests guard against.
	 */
	scale = 1;
	/** False while the view cannot measure itself yet (not on the stage). */
	measurable = true;

	setSize(logical: number): void {
		this.logicalSize = logical;
	}

	pixelSize(): number {
		return this.measurable ? this.logicalSize * this.scale : 0;
	}

	setFrame(frame: FrameHandle): void {
		this.frame = frame;
	}

	place(x: number, y: number, facing: number): void {
		this.x = x;
		this.y = y;
		this.facing = facing;
	}

	raise(): void {
		this.raisedAt = ++raises;
	}

	destroy(): void {
		this.destroyed = true;
	}
}

/** A LabelView that records what the colony pushed at it. */
export class FakeLabelView implements LabelView {
	text = "";
	centreX = 0;
	bottomY = 0;
	visible = false;
	destroyed = false;

	setText(text: string): void {
		this.text = text;
	}

	place(centreX: number, bottomY: number): void {
		this.centreX = centreX;
		this.bottomY = bottomY;
	}

	setVisible(visible: boolean): void {
		this.visible = visible;
	}

	destroy(): void {
		this.destroyed = true;
	}
}

/** A FlakeView that records what it looks like and where it was put. */
export class FakeFlakeView implements FlakeView {
	x = 0;
	y = 0;
	opacity = 0;
	destroyed = false;
	readonly look: FlakeLook;

	constructor(look: FlakeLook) {
		this.look = look;
	}

	place(x: number, y: number, opacity: number): void {
		this.x = x;
		this.y = y;
		this.opacity = opacity;
	}

	destroy(): void {
		this.destroyed = true;
	}
}

/** The recording view behind a cat built by the test helpers. */
export function viewOf(cat: Cat): FakeCatView {
	return cat.view as FakeCatView;
}

export function shownAnimation(cat: Cat): string {
	return (viewOf(cat).frame as { animation: string }).animation;
}

/** The frame number a prop or mouse view is showing. */
export function shownPropFrame(thing: { view: CatView }): number {
	return ((thing.view as FakeCatView).frame as { frame: number }).frame;
}

/** A bed, scratching post or bowl standing at `x`, drawn on a recording view. */
export function makeProp(kind: PropKind, x: number, size = 48): Prop {
	return new Prop({
		kind,
		view: new FakeCatView(),
		sprites: fakeSprites(),
		size,
		x,
	});
}

/** A mouse at `x`, setting off in `facing`, drawn on a recording view. */
export function makeMouse(x: number, facing = 1, size = 48): Mouse {
	return new Mouse({
		view: new FakeCatView(),
		sprites: fakeSprites(),
		size,
		x,
		facing,
	});
}

export const DEFAULT_CFG: CatConfig = {
	followPointer: true,
	scratchIcons: true,
	fps: 12,
};

/** The numbers of an easygoing cat that is a little fast. */
export function makeTraits(over: Partial<Traits> = {}): Traits {
	return { ...TRAITS.easygoing, topSpeed: 220, ...over };
}

/** Change some numbers of every cat that is in the colony now. */
export function tune(colony: Colony, over: Partial<Traits>): void {
	for (const cat of colony.cats) cat.traits = { ...cat.traits, ...over };
}

export function makeIcon(x: number, w = 48): IconRect {
	return {
		// Any unique object will do — the simulation only compares identity.
		handle: {},
		x,
		y: 840,
		w,
		h: w,
		logicalSize: w,
	};
}

export function makeContext(over: Partial<CatContext> = {}): CatContext {
	return {
		roam: { min: 0, max: 1600 },
		floorY: 900,
		icons: [],
		// far away and long still: uninteresting by default
		pointer: { x: -5000, y: -5000, idleTime: 0 },
		neighbours: [],
		beds: [],
		scratchers: [],
		bowls: [],
		mouse: null,
		cfg: { ...DEFAULT_CFG },
		...over,
	};
}

/** Advance the simulation. Returns the context for chaining. */
export function run(
	cats: { update(dt: number, ctx: CatContext): void }[],
	ctx: CatContext,
	seconds: number,
	dt = 1 / 30,
): void {
	for (let t = 0; t < seconds; t += dt) for (const c of cats) c.update(dt, ctx);
}

/** Run `fn` with Math.random replaced by a repeating sequence. */
export function withRandom<T>(values: number[], fn: () => T): T {
	const real = Math.random;
	let i = 0;
	Math.random = () => values[i++ % values.length];
	try {
		return fn();
	} finally {
		Math.random = real;
	}
}

/** A small repeatable stand-in for Math.random. */
export function seeded(seed: number): () => number {
	let a = seed * 0x9e3779b1;
	return () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

// -- the colony -------------------------------------------------------------

/**
 * A ColonyHost whose views are kept, so a test can inspect what the colony
 * drew without reaching through the cats. Cat views and prop views are kept
 * apart, the way the platforms keep them in separate layers.
 */
export function fakeHost(): ColonyHost & {
	views: FakeCatView[];
	propViews: FakeCatView[];
	toyViews: FakeCatView[];
	labels: FakeLabelView[];
	flakes: FakeFlakeView[];
	/** The looks last asked for, by key. */
	worn: string[];
	/** Settable, and out of season unless a test says otherwise. */
	date: Date;
} {
	const views: FakeCatView[] = [];
	const propViews: FakeCatView[] = [];
	const toyViews: FakeCatView[] = [];
	const labels: FakeLabelView[] = [];
	const flakes: FakeFlakeView[] = [];
	const host = {
		labels,
		flakes,
		worn: [] as string[],
		date: new Date(2026, 6, 1),
		now: (): Date => host.date,
		views,
		propViews,
		toyViews,
		sprites: {
			...fakeSprites(),
			wear: (looks: readonly Look[]): void => {
				host.worn = looks.map((look) => look.key);
			},
		},
		createFlakeView: (look: FlakeLook) => {
			const flake = new FakeFlakeView(look);
			flakes.push(flake);
			return flake;
		},
		createView: () => {
			const view = new FakeCatView();
			views.push(view);
			return view;
		},
		createPropView: () => {
			const view = new FakeCatView();
			propViews.push(view);
			return view;
		},
		createLabelView: () => {
			const label = new FakeLabelView();
			labels.push(label);
			return label;
		},
		createToyView: () => {
			const view = new FakeCatView();
			toyViews.push(view);
			return view;
		},
	};
	return host;
}

/**
 * That many cats, "Cat 1" and up, all in the same plain fur.
 * @param over what is different about each, by position.
 */
export function makeCats(
	count: number,
	over: readonly Partial<CatRecord>[] = [],
): CatRecord[] {
	return Array.from({ length: count }, (_, i) => ({
		id: `cat-${i + 1}`,
		name: `Cat ${i + 1}`,
		fur: "tabby-orange",
		coat: "",
		tail: "",
		accessory: "",
		size: "normal" as const,
		temperament: "easygoing" as const,
		...over[i],
	}));
}

export function makeSettings(over: Partial<Settings> = {}): Settings {
	const defaults = defaultSettings();
	// The three every install starts with, but with no habits to get in the way.
	const cats = defaults.cats.map((cat) => ({
		...cat,
		temperament: "easygoing" as const,
	}));
	return { ...defaults, cats, ...over };
}

/** Bounds a cat can walk: 0..1200 with the floor at 900. */
export function makeBounds(over: Partial<Bounds> = {}): Bounds {
	return { roam: { min: 0, max: 1200 }, floorY: 900, ...over };
}

export function makeWorld(over: Partial<World> = {}): World {
	return {
		...makeBounds(),
		bar: { x: 0, y: 834, w: 1200, h: 66 },
		icons: [],
		// far away and long still: uninteresting by default
		pointer: { x: -5000, y: -5000, idleTime: 0 },
		...over,
	};
}

/** The pointer in one place, moving just enough never to be still. */
export const pointerAt = (x: number, up: number) => () => ({
	pointer: { x, y: 900 - up, idleTime: 0 },
});

/**
 * A colony of cats of these temperaments on a wide floor, with no mice, and a
 * clock to run it by. Its luck is seeded, so a test sees the same every time.
 */
export function colonyOf(
	temperaments: readonly Temperament[],
	over: Partial<Settings> = {},
	{ width = 3000, seed = 3 } = {},
) {
	const host = fakeHost();
	const colony = new Colony(host);
	const roam = { min: 0, max: width };
	const random = seeded(seed);
	const luck = <T>(fn: () => T): T => {
		const real = Math.random;
		Math.random = random;
		try {
			return fn();
		} finally {
			Math.random = real;
		}
	};
	const out = {
		host,
		colony,
		cats: colony.cats,
		settings: makeSettings({
			cats: makeCats(
				temperaments.length,
				temperaments.map((temperament) => ({ temperament })),
			),
			mouseInterval: 0,
			...over,
		}),
		/** Change the settings the way the settings window does. */
		sync(change: Partial<Settings> = {}): void {
			out.settings = { ...out.settings, ...change };
			luck(() => colony.sync(out.settings, [], { roam, floorY: 900 }));
		},
		/** Run for `seconds`, or until `each` returns true. */
		run(
			seconds: number,
			world: (t: number) => Partial<World>,
			each?: (t: number) => unknown,
		): boolean {
			return luck(() => {
				for (let t = 0; t < seconds; t += 1 / 30) {
					colony.update(1 / 30, makeWorld({ roam, ...world(t) }), out.settings);
					if (each?.(t)) return true;
				}
				return false;
			});
		},
	};
	out.sync();
	return out;
}
