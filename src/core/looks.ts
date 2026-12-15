/**
 * Looks: everything a cat has on, and how to draw it from the committed art.
 *
 * A look is a coat and a tail, plus layers worn over them. There is one set of
 * fur frames for each tail, whatever the coat: a plain cat, with the groups that
 * add each pattern to it hidden. A look is composed from those once: its own
 * pattern is kept, every colour group is repainted by cell role, and the
 * accessories' groups are laid on top. The result is one SVG per frame, so the
 * rest of the program still sees a cat as a single picture.
 *
 * No file I/O here: `core/wardrobe.ts` drives this over each platform's own.
 */
import {
	accessoryPalette,
	type Coat,
	coatOfPalette,
	coatPalette,
	FALLBACK_PALETTE,
	fixedPalette,
	formatCoat,
	isColour,
	type Palette,
	type Pattern,
	parseCoat,
	parseTail,
	type TailName,
} from "./coat.js";
import { type BOOL_SETTINGS, CUSTOM_PALETTE, type Settings } from "./config.js";
import type { Season } from "./season.js";
import { accessoryPath, furPath } from "./sprites.js";

/** What a cat can be given to wear, in the order the settings show it. */
export const ACCESSORIES = ["collar", "bell", "bow"] as const;
export type AccessoryName = (typeof ACCESSORIES)[number];

/** Worn by every cat in season, each with its switch; not something to pick. */
export const SEASON_HATS = {
	christmas: { name: "santa-hat", setting: "christmasHats" },
	"new-year": { name: "party-hat", setting: "newYearHats" },
} as const satisfies Record<
	Season,
	{ name: string; setting: keyof typeof BOOL_SETTINGS }
>;

/** The switches {@link resolveCatLook} reads. */
type HatSetting = (typeof SEASON_HATS)[Season]["setting"];

export interface Accessory {
	name: AccessoryName;
	/** Lower-case `#rrggbb`. */
	colour: string;
}

/** Read a stored accessory: `<name> <colour>`. Null for none, or for junk. */
export function parseAccessory(text: string): Accessory | null {
	const [name, colour, ...rest] = text.split(" ");
	const known = ACCESSORIES.find((a) => a === name);
	if (!known || !colour || rest.length || !isColour(colour)) return null;
	return { name: known, colour: colour.toLowerCase() };
}

/** The stored form {@link parseAccessory} reads. */
export function formatAccessory({ name, colour }: Accessory): string {
	return `${name} ${colour}`;
}

interface Layer {
	name: string;
	/** Null leaves the layer in the colours it was drawn in. */
	colours: Palette | null;
}

export interface Look {
	/**
	 * Identifies the look: two looks are drawn the same when their keys match.
	 * Holds only `a-z0-9+-`, so a platform can name a directory after it.
	 */
	key: string;
	/** The fur's colours, and which pattern it has. */
	coat: Palette;
	/** Another tail than the regular one. */
	tail: TailName | null;
	/** Worn over the fur, back to front. */
	layers: Layer[];
}

/**
 * The fixed palette cat `index` wears: its own, if that is one the install
 * offers, otherwise its turn through all of them.
 */
export function resolveCatPalette(
	settings: Pick<Settings, "catPalettes">,
	index: number,
	available: readonly string[],
): string {
	const own = settings.catPalettes[index];
	if (own && available.includes(own)) return own;
	return available[index % available.length] ?? FALLBACK_PALETTE;
}

/** The custom coat cat `index` wears, or null when it wears a palette. */
function customCoat(
	settings: Pick<Settings, "catPalettes" | "catCoats">,
	index: number,
): Coat | null {
	if (settings.catPalettes[index] !== CUSTOM_PALETTE) return null;
	return parseCoat(settings.catCoats[index] ?? "");
}

/**
 * Everything cat `index` has on. Shared with the settings UIs, so a preview
 * shows exactly what the cat will get.
 *
 * @param season the one it is right now, if any.
 */
export function resolveCatLook(
	settings: Pick<
		Settings,
		"catPalettes" | "catCoats" | "catTails" | "catAccessories" | HatSetting
	>,
	index: number,
	available: readonly string[],
	season: Season | null,
): Look {
	const custom = customCoat(settings, index);
	const palette = resolveCatPalette(settings, index, available);
	const look: Look = custom
		? {
				key: fileSafe(formatCoat(custom)),
				coat: coatPalette(custom),
				tail: null,
				layers: [],
			}
		: { key: palette, coat: fixedPalette(palette), tail: null, layers: [] };

	look.tail = parseTail(settings.catTails[index] ?? "");
	if (look.tail) look.key += `+${look.tail}`;
	const accessory = parseAccessory(settings.catAccessories[index] ?? "");
	if (accessory) {
		look.key += `+${fileSafe(formatAccessory(accessory))}`;
		look.layers.push({
			name: accessory.name,
			colours: accessoryPalette(accessory.colour),
		});
	}
	const hat = season && SEASON_HATS[season];
	if (hat && settings[hat.setting]) {
		look.key += `+${hat.name}`;
		look.layers.push({ name: hat.name, colours: null });
	}
	return look;
}

/**
 * The coat to show when cat `index` is switched to a custom one: the coat it
 * had before, or else the palette it is wearing.
 */
export function startingCoat(
	settings: Pick<Settings, "catPalettes" | "catCoats">,
	index: number,
	available: readonly string[],
): Coat {
	return (
		parseCoat(settings.catCoats[index] ?? "") ??
		coatOfPalette(resolveCatPalette(settings, index, available))
	);
}

/** "stripes #e8913c …" as "stripes-e8913c-…". */
function fileSafe(stored: string): string {
	return stored.replace(/ #/g, "-");
}

/** The committed files one frame of a look is made from, back to front. */
export function lookPaths(
	look: Look,
	animation: string,
	frame: number,
): { base: string; layers: string[] } {
	return {
		base: furPath(look.tail, animation, frame),
		layers: look.layers.map(({ name }) =>
			accessoryPath(name, animation, frame),
		),
	};
}

/**
 * Draw one frame of a look from the SVGs {@link lookPaths} names.
 *
 * Throws when one of them is not an SVG: a caller that cannot dress a cat
 * should show it undressed, not in pieces.
 */
export function composeFrame(
	look: Look,
	base: string,
	layers: readonly string[],
): string {
	const { head, body, tail } = split(base);
	const fur = repaint(wearPattern(body, look.coat), look.coat);
	const worn = look.layers.map((layer, i) =>
		repaint(split(layers[i] ?? "").body, layer.colours),
	);
	return [head, fur, ...worn, tail].join("");
}

/** An SVG document in three: its opening tag, its contents, its closing tag. */
function split(svg: string): { head: string; body: string; tail: string } {
	const start = svg.indexOf(">", svg.indexOf("<svg")) + 1;
	const end = svg.lastIndexOf("</svg>");
	if (!svg.includes("<svg") || end < start)
		throw new Error("taskbar-cats: a sprite is not an SVG");
	return {
		head: svg.slice(0, start),
		body: svg.slice(start, end),
		tail: svg.slice(end),
	};
}

/** Show the groups of the coat's own pattern, and take the others out. */
function wearPattern(body: string, coat: Palette): string {
	return body.replace(
		/(<g [^>]*?) data-pattern="(\w+)" display="none"(>[\s\S]*?<\/g>\n?)/g,
		(_group, open: string, pattern: string, rest: string) =>
			coat[pattern as Exclude<Pattern, "plain">] ? open + rest : "",
	);
}

/**
 * Give every colour group its role's new colour. Roles the palette does not
 * name, like the heart's, keep the one they were drawn in.
 */
function repaint(body: string, colours: Palette | null): string {
	if (!colours) return body;
	return body.replace(
		/<g class="(\w)" fill="[^"]*">/g,
		(group, role: string) => {
			const colour = Object.hasOwn(colours, role)
				? colours[role as keyof Palette]
				: undefined;
			return typeof colour === "string"
				? `<g class="${role}" fill="${colour}">`
				: group;
		},
	);
}
