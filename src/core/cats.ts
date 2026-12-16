/**
 * The cats themselves: one record each, and how records are read and stored.
 *
 * A record is everything that makes a cat that cat. It carries an id of its
 * own, so the cat on screen and the cat in the settings stay the same one
 * however many others come and go around it.
 *
 * Older versions kept a count and one list per trait instead. Those are read
 * once, by {@link convertLegacyCats}, and turned into records.
 */
import {
	CUSTOM_PALETTE,
	FALLBACK_PALETTE,
	FURS,
	parseCoat,
	parseTail,
} from "./coat.js";
import { formatAccessory, parseAccessory } from "./looks.js";
import { readTemperament, type Temperament } from "./temperament.js";

/** Relative to the dock's icons, or an exact number of logical pixels. */
export type CatSize = "small" | "normal" | "large" | number;

export interface CatRecord {
	/** Unique and never shown. It stays with the cat for life. */
	id: string;
	/** Never empty. */
	name: string;
	/** One of `FURS`, or {@link CUSTOM_PALETTE} to wear `coat`. */
	fur: string;
	/**
	 * Its custom coat, as `core/coat.ts` stores it, or "". Kept while another
	 * fur is worn, so trying one on does not throw a coat away.
	 */
	coat: string;
	/** One of `TAILS`, or "" for the regular one. */
	tail: string;
	/** As `core/looks.ts` stores it, like "bell #c0392b", or "" for none. */
	accessory: string;
	size: CatSize;
	/** How it behaves. */
	temperament: Temperament;
}

export const MAX_CATS = 8;
/** The longest name that can be typed, in code points. */
export const NAME_MAX = 24;
export const CAT_SIZE_MIN = 16;
export const CAT_SIZE_MAX = 128;

/** Where the cats are stored, on both platforms. */
export const CATS_KEY = "cats";

/** What held the cats before {@link CATS_KEY}. Only ever read. */
export const LEGACY_CAT_KEYS = {
	count: "cat-count",
	names: "cat-names",
	palettes: "cat-palettes",
	coats: "cat-coats",
	accessories: "cat-accessories",
	tails: "cat-tails",
	sizes: "cat-sizes",
} as const;

const LEGACY_DEFAULT_COUNT = 3;

/** The three cats of a new install, so that their habits can be noticed. */
const STARTERS: readonly Temperament[] = ["playful", "lazy", "hunter"];
/** Settings that say nothing about whether an older version was used. */
const NEW_KEYS: readonly string[] = [CATS_KEY, "follow-pointer"];

/**
 * Names for cats that come without one.
 *
 * Append only: cats converted from older settings are named in this order, and
 * two programs converting the same settings have to agree.
 */
export const CAT_NAMES: readonly string[] = [
	"Pixel",
	"Mochi",
	"Biscuit",
	"Olive",
	"Pepper",
	"Waffles",
	"Juniper",
	"Tofu",
	"Miso",
	"Bean",
	"Clementine",
	"Noodle",
	"Pickle",
	"Maple",
	"Sesame",
	"Ziggy",
	"Nutmeg",
	"Pancake",
	"Luna",
	"Gizmo",
	"Hazel",
	"Dumpling",
	"Socks",
	"Figaro",
	"Poppy",
	"Truffle",
	"Marble",
	"Basil",
	"Cinnamon",
	"Widget",
	"Pumpkin",
	"Felix",
	"Nori",
	"Button",
	"Saffron",
	"Moose",
	"Clover",
	"Toast",
	"Binx",
	"Peaches",
	"Domino",
	"Ramen",
	"Willow",
	"Crumpet",
	"Captain",
	"Mittens",
	"Sprout",
	"Turnip",
];

const NAMED_SIZES = ["small", "normal", "large"] as const;
const SIZE_FACTORS = { small: 0.75, normal: 1, large: 1.3 } as const;

/** The logical pixels to draw a cat at. @param autoSize the dock's icon size. */
export function sizeInPixels(size: CatSize, autoSize: number): number {
	if (typeof size === "number") return size;
	return clampSize(autoSize * SIZE_FACTORS[size]);
}

/** The settings windows cannot see how big the dock's icons really are. */
const TYPICAL_ICON_SIZE = 48;

/** The pixels a custom size starts from: about what the cat had until now. */
export function customSize(size: CatSize): number {
	return sizeInPixels(size, TYPICAL_ICON_SIZE);
}

/**
 * Read stored cats, trusting nothing: both files can be edited by hand.
 *
 * Every field falls back on its own, and what is made up to repair one is
 * always the same for the same input, so everyone reading it sees the same
 * cats. Empty when there is no cat in there at all.
 */
export function normalizeCats(raw: unknown): CatRecord[] {
	if (!Array.isArray(raw)) return [];
	const found = raw.filter(isObject).slice(0, MAX_CATS);
	const ids = new Set<string>();
	// The first of two cats with one id keeps it.
	const ownIds = found.map(({ id }) => {
		if (typeof id !== "string" || !id || ids.has(id)) return null;
		ids.add(id);
		return id;
	});
	const names = nameEveryCat(found.map(({ name }) => name));
	return found.map((cat, i) => {
		const coat = cleanCoat(cat.coat);
		return {
			id: ownIds[i] ?? freeId(ids),
			name: names[i] as string,
			fur: cleanFur(cat.fur, coat) ?? FALLBACK_PALETTE,
			coat,
			tail: cleanTail(cat.tail),
			accessory: cleanAccessory(cat.accessory),
			size:
				NAMED_SIZES.find((size) => size === cat.size) ?? exactSize(cat.size),
			temperament: readTemperament(cat.temperament),
		};
	});
}

/**
 * The cats an older version's settings describe, looking and acting just as
 * they did. Without any older settings this is a new install, whose cats get a
 * character each.
 *
 * Auto fur becomes the fur the cat was showing: its turn through all of them.
 * There is no chance in any of this, because the GNOME extension and its
 * settings window are separate programs and either may be the one to convert.
 *
 * @param src only what was stored or changed, never defaults filled in.
 */
export function convertLegacyCats(src: Record<string, unknown>): CatRecord[] {
	const list = (key: string): unknown[] => {
		const value = src[key];
		return Array.isArray(value) ? value : [];
	};
	const stored = src[LEGACY_CAT_KEYS.count];
	const count =
		typeof stored === "number" && Number.isFinite(stored)
			? Math.min(MAX_CATS, Math.max(1, Math.round(stored)))
			: LEGACY_DEFAULT_COUNT;
	const each = Array.from({ length: count }, (_, i) => i);
	const isNew = Object.keys(src).every((key) => NEW_KEYS.includes(key));
	const names = nameEveryCat(each.map((i) => list(LEGACY_CAT_KEYS.names)[i]));
	return each.map((i) => {
		const coat = cleanCoat(list(LEGACY_CAT_KEYS.coats)[i]);
		return {
			id: `cat-${i + 1}`,
			name: names[i] as string,
			fur:
				cleanFur(list(LEGACY_CAT_KEYS.palettes)[i], coat) ??
				FURS[i % FURS.length] ??
				FALLBACK_PALETTE,
			coat,
			tail: cleanTail(list(LEGACY_CAT_KEYS.tails)[i]),
			accessory: cleanAccessory(list(LEGACY_CAT_KEYS.accessories)[i]),
			size: exactSize(list(LEGACY_CAT_KEYS.sizes)[i]),
			temperament: readTemperament(isNew && STARTERS[i]),
		};
	});
}

/** The cats in a settings object, made from the old settings if need be. */
export function readCats(src: Record<string, unknown>): {
	cats: CatRecord[];
	/** They came from the old settings, so they should be stored. */
	converted: boolean;
} {
	const cats = normalizeCats(src[CATS_KEY]);
	if (cats.length) return { cats, converted: false };
	return { cats: convertLegacyCats(src), converted: true };
}

/** One JSON text per cat, for a store that can only hold a list of strings. */
export function encodeCats(cats: readonly CatRecord[]): string[] {
	return cats.map((cat) => JSON.stringify(cat));
}

/** What {@link encodeCats} wrote, for {@link normalizeCats}; null for junk. */
export function decodeCats(stored: readonly string[]): unknown[] {
	return stored.map((text) => {
		try {
			return JSON.parse(text) as unknown;
		} catch {
			return null;
		}
	});
}

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Each cat's own name, or for those without, the first that nobody has. */
function nameEveryCat(raw: readonly unknown[]): string[] {
	const own = raw.map((name) => (typeof name === "string" ? name.trim() : ""));
	const taken = new Set(own);
	return own.map((name, i) => {
		if (name) return name;
		const free = CAT_NAMES.find((n) => !taken.has(n)) ?? `Cat ${i + 1}`;
		taken.add(free);
		return free;
	});
}

/** The first `cat-<n>` nobody has, which is then taken. */
function freeId(taken: Set<string>): string {
	let n = 1;
	while (taken.has(`cat-${n}`)) n++;
	taken.add(`cat-${n}`);
	return `cat-${n}`;
}

/** Null for a fur there is not, and for a custom one with no coat to show. */
function cleanFur(raw: unknown, coat: string): string | null {
	if (raw === CUSTOM_PALETTE) return coat ? CUSTOM_PALETTE : null;
	return FURS.find((fur) => fur === raw) ?? null;
}

function cleanCoat(raw: unknown): string {
	return typeof raw === "string" && parseCoat(raw) ? raw : "";
}

function cleanTail(raw: unknown): string {
	return (typeof raw === "string" && parseTail(raw)) || "";
}

function cleanAccessory(raw: unknown): string {
	const accessory = typeof raw === "string" ? parseAccessory(raw) : null;
	return accessory ? formatAccessory(accessory) : "";
}

/** A number of pixels, or normal for anything else, 0 included. */
function exactSize(raw: unknown): CatSize {
	if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0)
		return "normal";
	return clampSize(raw);
}

function clampSize(pixels: number): number {
	return Math.min(CAT_SIZE_MAX, Math.max(CAT_SIZE_MIN, Math.round(pixels)));
}
