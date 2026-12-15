/**
 * Coats: what a cat's fur is made of, and the colours derived from it.
 *
 * Sprites are drawn in cell roles — body, markings, belly, outline — and a
 * {@link Palette} says which colour each role gets. The fixed palettes spell
 * every role out; a custom {@link Coat} is a pattern and three colours the user
 * picked, and the remaining roles are worked out from those.
 *
 * Nothing is imported here: the sprite generator loads this file directly under
 * Node, without the build that resolves the other core modules.
 */

/** Cell roles that take their colour from the palette, back to front. */
export const ROLES = ["K", "D", "B", "L", "P", "E", "W"] as const;
export type Role = (typeof ROLES)[number];

/**
 * A colour per role:
 *   B body fur    D dark fur: stripes, points or patches    L light fur
 *   K outline     E eye    P pink (nose, ears)    W eye highlight
 *
 * `points` draws extremities (ears/muzzle/legs/tail) in D, siamese-style.
 * `patches` paints fixed calico-style blotches over the body.
 */
export interface Palette extends Record<Role, string> {
	stripes?: boolean;
	points?: boolean;
	patches?: boolean;
}

export const PALETTES: Record<string, Palette> = {
	"tabby-orange": {
		B: "#e8913c",
		D: "#c26a1e",
		L: "#ffe0b5",
		K: "#6b3d13",
		E: "#3f7a44",
		P: "#f2939f",
		W: "#ffffff",
		stripes: true,
	},
	"grey-tabby": {
		B: "#98a0ab",
		D: "#6f7883",
		L: "#d6dce3",
		K: "#414952",
		E: "#5aa06a",
		P: "#e79dab",
		W: "#ffffff",
		stripes: true,
	},
	black: {
		B: "#3c3c46",
		D: "#292930",
		L: "#57576a",
		K: "#15151a",
		E: "#e2bd3f",
		P: "#c97f8d",
		W: "#ffffff",
	},
	white: {
		B: "#f4f2ee",
		D: "#dedad2",
		L: "#ffffff",
		K: "#9c958a",
		E: "#4d84bb",
		P: "#f2a3b2",
		W: "#ffffff",
	},
	siamese: {
		B: "#e6d8c0",
		D: "#5b4335",
		L: "#f7efe0",
		K: "#43301f",
		E: "#4fb0d6",
		P: "#dba0aa",
		W: "#ffffff",
		points: true,
	},
	calico: {
		B: "#f7f1e6",
		D: "#e07f31",
		L: "#ffffff",
		K: "#5b4a3c",
		E: "#6ea24f",
		P: "#f397a5",
		W: "#ffffff",
		patches: true,
	},
};

/** Every fixed fur by name, in the order the manifest lists them. */
export const FURS: readonly string[] = Object.keys(PALETTES).sort();

/** The fur of a cat wearing a coat of its own instead of a fixed one. */
export const CUSTOM_PALETTE = "custom";

/** The fur patterns the generator can draw, in the order the settings show. */
export const PATTERNS = ["plain", "stripes", "points", "patches"] as const;
export type Pattern = (typeof PATTERNS)[number];

/** The pattern a palette is drawn with. */
export function patternOf(palette: Palette): Pattern {
	return PATTERNS.find((p) => p !== "plain" && palette[p]) ?? "plain";
}

/** The tails a cat can have besides the regular one, as the settings show. */
export const TAILS = ["bobtail", "long", "fluffy", "curled"] as const;
export type TailName = (typeof TAILS)[number];

/** A custom coat. Colours are always lower-case `#rrggbb`. */
export interface Coat {
	pattern: Pattern;
	/** The body. The belly and the outline are shades of it. */
	fur: string;
	/** Stripes, points or patches. A plain cat has none. */
	markings: string;
	eyes: string;
}

const COLOUR = /^#[0-9a-f]{6}$/i;

/**
 * Whether `text` is exactly `#rrggbb`.
 *
 * Colours come from settings a user can edit by hand and end up inside SVG
 * markup, so this is the one gate between the two: nothing looser gets through.
 */
export function isColour(text: string): boolean {
	return COLOUR.test(text);
}

/** Read a stored coat: `<pattern> <fur> <markings> <eyes>`. Null for junk. */
export function parseCoat(text: string): Coat | null {
	const [pattern, ...colours] = text.split(" ");
	const known = PATTERNS.find((p) => p === pattern);
	if (!known || colours.length !== 3 || !colours.every(isColour)) return null;
	const [fur, markings, eyes] = colours.map((c) => c.toLowerCase()) as [
		string,
		string,
		string,
	];
	return { pattern: known, fur, markings, eyes };
}

/** Read a stored tail. Null for the regular one, or for junk. */
export function parseTail(text: string): TailName | null {
	return TAILS.find((tail) => tail === text) ?? null;
}

/** The stored form {@link parseCoat} reads. */
export function formatCoat({ pattern, fur, markings, eyes }: Coat): string {
	return [pattern, fur, markings, eyes].join(" ");
}

/** The palette for a cat whose own is unknown, and the one the fur is stored in. */
export const FALLBACK_PALETTE = "tabby-orange";

/** A fixed palette's colours, or the fallback's for a name that has none. */
export function fixedPalette(name: string): Palette {
	return (
		(Object.hasOwn(PALETTES, name) && PALETTES[name]) ||
		(PALETTES[FALLBACK_PALETTE] as Palette)
	);
}

/** A fixed palette as a coat, so customising starts from a cat that exists. */
export function coatOfPalette(name: string): Coat {
	const palette = fixedPalette(name);
	return {
		pattern: patternOf(palette),
		fur: palette.B,
		markings: palette.D,
		eyes: palette.E,
	};
}

type Rgb = [number, number, number];

function toRgb(hex: string): Rgb {
	const n = Number.parseInt(hex.slice(1), 16);
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** `from` moved `amount` (0 to 1) of the way to `to`. */
function mix(from: string, to: string, amount: number): string {
	const a = toRgb(from);
	const b = toRgb(to);
	return `#${a
		.map((v, i) => Math.round(v + ((b[i] as number) - v) * amount))
		.map((v) => v.toString(16).padStart(2, "0"))
		.join("")}`;
}

/** How bright a colour looks, 0 to 1. */
function brightness(hex: string): number {
	const [r, g, b] = toRgb(hex);
	return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/**
 * Every role's colour for a custom coat.
 *
 * The amounts follow the fixed palettes: pale fur has a nearly white belly
 * while black fur only lifts a little, and outlines are the fur's own hue taken
 * most of the way to black, which keeps a soft edge on light cats.
 */
export function coatPalette(coat: Coat): Palette {
	const { pattern, fur, markings, eyes } = coat;
	const bright = brightness(fur);
	const palette: Palette = {
		B: fur,
		D: markings,
		L: mix(fur, "#ffffff", 0.12 + 0.55 * bright),
		K: mix(fur, "#000000", 0.7 - 0.2 * bright),
		E: eyes,
		P: "#f0939f",
		W: "#ffffff",
	};
	if (pattern !== "plain") palette[pattern] = true;
	return palette;
}

/** What a collar is before anyone picks a colour for it. */
export const DEFAULT_ACCESSORY_COLOUR = "#c0392b";

/**
 * The colours of an accessory in one picked colour. Its bell stays brass and
 * its highlights white.
 */
export function accessoryPalette(colour: string): Palette {
	return {
		B: colour,
		D: mix(colour, "#000000", 0.28),
		L: mix(colour, "#ffffff", 0.35),
		K: mix(colour, "#000000", 0.65),
		E: "#f2c53d",
		P: "#8a6414",
		W: "#ffffff",
	};
}
