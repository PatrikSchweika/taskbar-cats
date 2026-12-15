/**
 * The settings both platforms honour, with one copy of the defaults and ranges.
 *
 * GNOME reads these from GSettings and Windows from a JSON file, but a cat
 * should behave identically on both, so the *meaning* of every key lives here.
 * `tests/config.test.ts` parses the GSettings schema and fails if it drifts
 * from this table.
 */
import type { CatConfig } from "./cat.js";
import {
	CAT_SIZE_MAX,
	CAT_SIZE_MIN,
	CATS_KEY,
	type CatRecord,
	convertLegacyCats,
	readCats,
} from "./cats.js";
import { formatAccelerator, parseAccelerator } from "./hotkey.js";

export interface Settings extends CatConfig {
	/** The cats, in the order the settings list them. Never empty. */
	cats: CatRecord[];
	count: number;
	wiggleIcons: boolean;
	/** Idle cats sometimes chase, play-fight or groom each other. */
	social: boolean;
	/** Hovering over a cat shows its name. */
	nameTags: boolean;
	/** How often idle cats start a game, 1 (rarely) to 10 (all the time). */
	playFrequency: number;
	/** Cat beds standing on the floor for sleepy cats to curl up in. */
	beds: number;
	/** Scratching posts on the floor, clawed instead of (or as well as) icons. */
	scratchers: number;
	/** Food bowls on the floor. Hungry cats eat from them. */
	bowls: number;
	/** Average seconds between a mouse running across the floor; 0 for none. */
	mouseInterval: number;
	/**
	 * Where each bed stands, as a percentage of the floor's width from the left
	 * edge of the dock's monitor, indexed by bed. {@link AUTO_POSITION} — or a
	 * missing entry — leaves that bed where the cats would put it.
	 */
	bedPositions: number[];
	/** The same for the scratching posts. */
	scratcherPositions: number[];
	/** The same for the food bowls. */
	bowlPositions: number[];
	/**
	 * Fur palette per cat, indexed by cat. "" or missing means Auto: the cat
	 * takes its turn through every palette.
	 */
	catPalettes: string[];
	/**
	 * Display name per cat, shown in the settings and on the cat's name tag.
	 * "" means "Cat N".
	 */
	catNames: string[];
	/**
	 * Size per cat in logical pixels. 0 or missing means Auto: the dock's own
	 * icon size.
	 */
	catSizes: number[];
	/**
	 * Custom coat per cat, as `core/coat.ts` stores it. Worn only while that
	 * cat's palette is {@link CUSTOM_PALETTE}, and kept when it is not, so
	 * trying a palette on does not throw a coat away.
	 */
	catCoats: string[];
	/**
	 * Accessory per cat, as `core/looks.ts` stores it: "bell #c0392b". "" or
	 * missing means none.
	 */
	catAccessories: string[];
	/**
	 * Tail per cat: one of `TAILS` in `core/coat.ts`. "" or missing means the
	 * regular one.
	 */
	catTails: string[];
	/** The season to dress for: by the date, always the same one, or none. */
	season: SeasonChoice;
	/** Every cat wears a Santa hat at Christmas. */
	christmasHats: boolean;
	/** Snow falls along the floor at Christmas. */
	christmasSnow: boolean;
	/** Every cat wears a party hat at New Year. */
	newYearHats: boolean;
	/** Confetti falls along the floor at New Year. */
	newYearConfetti: boolean;
	/**
	 * The accelerator that hides and shows the cats, in GTK syntax
	 * ("<Control><Alt>c"). At most one entry; an empty list means unbound.
	 */
	toggleHotkey: string[];
}

/** The position value that means "lay this one out automatically". */
export const AUTO_POSITION = -1;

/** An integer setting: its GSettings key, default, and permitted range. */
interface IntSpec {
	key: string;
	default: number;
	min: number;
	max: number;
}

/**
 * Keyed by the property name on {@link Settings}, valued by the GSettings key
 * it comes from. Windows reuses the same key strings in its JSON file so a
 * config is legible next to the schema.
 */
export const INT_SETTINGS = {
	count: { key: "cat-count", default: 3, min: 1, max: 8 },
	maxSpeed: { key: "max-speed", default: 160, min: 40, max: 600 },
	attraction: { key: "mouse-attraction", default: 60, min: 0, max: 100 },
	attractRadius: { key: "attract-radius", default: 260, min: 40, max: 1200 },
	sleepAfter: { key: "sleep-after", default: 20, min: 0, max: 600 },
	fps: { key: "animation-fps", default: 12, min: 4, max: 30 },
	beds: { key: "bed-count", default: 0, min: 0, max: 8 },
	scratchers: { key: "scratcher-count", default: 0, min: 0, max: 8 },
	bowls: { key: "bowl-count", default: 0, min: 0, max: 8 },
	hungerAfter: { key: "hunger-after", default: 1800, min: 60, max: 14400 },
	mouseInterval: { key: "mouse-interval", default: 120, min: 0, max: 3600 },
	playFrequency: { key: "play-frequency", default: 5, min: 1, max: 10 },
} as const satisfies Record<string, IntSpec>;

export const BOOL_SETTINGS = {
	scratchIcons: { key: "scratch-icons", default: true },
	wiggleIcons: { key: "wiggle-icons", default: true },
	social: { key: "cats-play", default: true },
	nameTags: { key: "name-tags", default: true },
	christmasHats: { key: "christmas-hats", default: true },
	christmasSnow: { key: "christmas-snow", default: true },
	newYearHats: { key: "new-year-hats", default: true },
	newYearConfetti: { key: "new-year-confetti", default: true },
} as const satisfies Record<string, { key: string; default: boolean }>;

/** Settings with a fixed set of answers; anything else becomes the default. */
export const CHOICE_SETTINGS = {
	season: {
		key: "season",
		default: "auto",
		choices: ["auto", "christmas", "new-year", "off"],
	},
} as const satisfies Record<
	string,
	{ key: string; default: string; choices: readonly string[] }
>;

export type SeasonChoice = (typeof CHOICE_SETTINGS.season.choices)[number];

/**
 * The position lists: integer arrays keyed by property name. Percentages
 * 0–100, or {@link AUTO_POSITION}; anything else is coerced to one of those.
 */
export const POSITION_SETTINGS = {
	bedPositions: { key: "bed-positions" },
	scratcherPositions: { key: "scratcher-positions" },
	bowlPositions: { key: "bowl-positions" },
} as const satisfies Record<string, { key: string }>;

/** String lists indexed by cat number; junk entries become "". */
export const STRING_LIST_SETTINGS = {
	catPalettes: { key: "cat-palettes" },
	catNames: { key: "cat-names" },
	catCoats: { key: "cat-coats" },
	catAccessories: { key: "cat-accessories" },
	catTails: { key: "cat-tails" },
} as const satisfies Record<string, { key: string }>;

export const CAT_SIZES_KEY = "cat-sizes";

export const HOTKEY_KEY = "toggle-hotkey";
export const DEFAULT_HOTKEY = "<Control><Alt>c";

/**
 * GNOME only, and not a preference: how the preferences ask the shell to let
 * the furniture be dragged. The extension clears it whenever arrange mode
 * ends, so it is never part of {@link Settings}.
 */
export const ARRANGE_KEY = "arrange-mode";

/** Coerce one stored choice: the value if it is on offer, else the default. */
export function normalizeChoice<T extends string>(
	raw: unknown,
	spec: { default: T; choices: readonly T[] },
): T {
	return spec.choices.find((choice) => choice === raw) ?? spec.default;
}

/** Coerce one stored string list, keeping the index of every entry. */
export function normalizeStringList(raw: unknown): string[] {
	if (!Array.isArray(raw)) return [];
	return raw.map((value) => (typeof value === "string" ? value : ""));
}

/** Coerce the per-cat sizes: 0 stays Auto, anything else is clamped. */
export function normalizeCatSizes(raw: unknown): number[] {
	if (!Array.isArray(raw)) return [];
	return raw.map((value) => {
		const n =
			typeof value === "number" && Number.isFinite(value)
				? Math.round(value)
				: 0;
		if (n <= 0) return 0;
		return Math.min(CAT_SIZE_MAX, Math.max(CAT_SIZE_MIN, n));
	});
}

/**
 * Coerce the hotkey list: the first entry that parses, written canonically.
 * An empty list is a deliberate "unbound" and is kept; anything that is not a
 * list at all falls back to the default.
 */
export function normalizeHotkey(raw: unknown): string[] {
	if (!Array.isArray(raw)) return [DEFAULT_HOTKEY];
	for (const value of raw) {
		if (typeof value !== "string") continue;
		const accel = parseAccelerator(value);
		if (accel) return [formatAccelerator(accel)];
	}
	return [];
}

/** Coerce one stored position list: numbers clamped to 0–100, junk to auto. */
export function normalizePositions(raw: unknown): number[] {
	if (!Array.isArray(raw)) return [];
	return raw.map((value) => {
		const n = typeof value === "number" && Number.isFinite(value) ? value : NaN;
		if (Number.isNaN(n) || n < 0) return AUTO_POSITION;
		return Math.min(100, Math.round(n));
	});
}

export function defaultSettings(): Settings {
	const out = {
		cats: convertLegacyCats({}),
		bedPositions: [] as number[],
		scratcherPositions: [] as number[],
		bowlPositions: [] as number[],
		catPalettes: [] as string[],
		catNames: [] as string[],
		catCoats: [] as string[],
		catAccessories: [] as string[],
		catTails: [] as string[],
		catSizes: [] as number[],
		toggleHotkey: [DEFAULT_HOTKEY],
	} as Settings;
	for (const [name, spec] of Object.entries(INT_SETTINGS))
		(out as unknown as Record<string, number>)[name] = spec.default;
	for (const [name, spec] of Object.entries(BOOL_SETTINGS))
		(out as unknown as Record<string, boolean>)[name] = spec.default;
	for (const [name, spec] of Object.entries(CHOICE_SETTINGS))
		(out as unknown as Record<string, string>)[name] = spec.default;
	return out;
}

function clampInt(value: unknown, spec: IntSpec): number {
	const n = typeof value === "number" && Number.isFinite(value) ? value : NaN;
	if (Number.isNaN(n)) return spec.default;
	return Math.min(spec.max, Math.max(spec.min, Math.round(n)));
}

/**
 * Coerce arbitrary parsed JSON into usable settings.
 *
 * The Windows config is a file a user can hand-edit, so every field is treated
 * as hostile: wrong types, out-of-range numbers and missing keys all fall back
 * rather than reaching the simulation, where a NaN speed would strand every cat
 * off-screen. GNOME gets the same guarantees from GSettings' own ranges.
 */
export function normalizeSettings(raw: unknown): Settings {
	// A hand-edited file can hold any JSON at all, including a bare string or
	// number, so anything that is not an object is treated as absent.
	const src =
		raw && typeof raw === "object" && !Array.isArray(raw)
			? (raw as Record<string, unknown>)
			: {};
	const out = defaultSettings();
	out.cats = readCats(src).cats;

	for (const [name, spec] of Object.entries(INT_SETTINGS)) {
		if (spec.key in src)
			(out as unknown as Record<string, number>)[name] = clampInt(
				src[spec.key],
				spec,
			);
	}
	for (const [name, spec] of Object.entries(BOOL_SETTINGS)) {
		const value = src[spec.key];
		if (typeof value === "boolean")
			(out as unknown as Record<string, boolean>)[name] = value;
	}
	for (const [name, spec] of Object.entries(CHOICE_SETTINGS))
		(out as unknown as Record<string, string>)[name] = normalizeChoice(
			src[spec.key],
			spec,
		);
	for (const [name, spec] of Object.entries(POSITION_SETTINGS))
		(out as unknown as Record<string, number[]>)[name] = normalizePositions(
			src[spec.key],
		);
	for (const [name, spec] of Object.entries(STRING_LIST_SETTINGS))
		(out as unknown as Record<string, string[]>)[name] = normalizeStringList(
			src[spec.key],
		);
	out.catSizes = normalizeCatSizes(src[CAT_SIZES_KEY]);
	if (HOTKEY_KEY in src) out.toggleHotkey = normalizeHotkey(src[HOTKEY_KEY]);

	return out;
}

/** Settings back out as the flat, GSettings-keyed object stored on disk. */
export function toStorage(settings: Settings): Record<string, unknown> {
	const out: Record<string, unknown> = { [CATS_KEY]: settings.cats };
	for (const [name, spec] of Object.entries(INT_SETTINGS))
		out[spec.key] = (settings as unknown as Record<string, number>)[name];
	for (const [name, spec] of Object.entries(BOOL_SETTINGS))
		out[spec.key] = (settings as unknown as Record<string, boolean>)[name];
	for (const [name, spec] of Object.entries(CHOICE_SETTINGS))
		out[spec.key] = (settings as unknown as Record<string, string>)[name];
	for (const [name, spec] of Object.entries(POSITION_SETTINGS))
		out[spec.key] = (settings as unknown as Record<string, number[]>)[name];
	for (const [name, spec] of Object.entries(STRING_LIST_SETTINGS))
		out[spec.key] = (settings as unknown as Record<string, string[]>)[name];
	out[CAT_SIZES_KEY] = settings.catSizes;
	out[HOTKEY_KEY] = settings.toggleHotkey;
	return out;
}
