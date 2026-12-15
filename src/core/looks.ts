/**
 * Looks: everything a cat has on, and how to draw it from the committed art.
 *
 * A look is a coat and a tail, plus layers worn over them. Most cats wear a fixed
 * palette and nothing else, which is a set of files that already exists. Any other look is
 * composed once, from the frames that share its pattern: their colour groups
 * are repainted by cell role and the accessories' groups laid on top. The
 * result is one SVG per frame, so the rest of the program still sees a cat as
 * a single picture.
 *
 * No file I/O here: `core/wardrobe.ts` drives this over each platform's own.
 */
import {
	accessoryPalette,
	type Coat,
	coatOfPalette,
	coatPalette,
	formatCoat,
	isColour,
	PALETTES,
	PATTERN_PALETTES,
	type Palette,
	type Pattern,
	parseCoat,
	parseTail,
	patternOf,
	type TailName,
} from "./coat.js";
import { type BOOL_SETTINGS, CUSTOM_PALETTE, type Settings } from "./config.js";
import type { Season } from "./season.js";
import { accessoryPath, framePath, tailPath } from "./sprites.js";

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
	/** The fixed palette whose frames this look is made from. */
	palette: string;
	/** Null leaves the fur in that palette's own colours. */
	coat: Palette | null;
	/**
	 * Another tail than the regular one, and the fur pattern to draw it with.
	 * Those frames come in one palette per pattern, so this needs a coat.
	 */
	tail: { name: TailName; pattern: Pattern } | null;
	/** Worn over the fur, back to front. */
	layers: Layer[];
}

/** Whether a look is nothing but a fixed palette, which needs no composing. */
export function isStock(look: Look): boolean {
	return !look.coat && !look.layers.length;
}

const FALLBACK_PALETTE = "tabby-orange";

/**
 * The fixed palette cat `index` wears: its own, if it has one that exists on
 * disk, otherwise its turn through every palette the install has.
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
	const coat = customCoat(settings, index);
	const look: Look = coat
		? {
				key: fileSafe(formatCoat(coat)),
				palette: PATTERN_PALETTES[coat.pattern],
				coat: coatPalette(coat),
				tail: null,
				layers: [],
			}
		: {
				key: resolveCatPalette(settings, index, available),
				palette: resolveCatPalette(settings, index, available),
				coat: null,
				tail: null,
				layers: [],
			};

	const tail = parseTail(settings.catTails[index] ?? "");
	const fur =
		look.coat ??
		(Object.hasOwn(PALETTES, look.palette) ? PALETTES[look.palette] : null);
	if (tail && fur) {
		look.key += `+${tail}`;
		look.coat = fur;
		look.tail = { name: tail, pattern: patternOf(fur) };
	}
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
		base: look.tail
			? tailPath(look.tail.name, look.tail.pattern, animation, frame)
			: framePath(look.palette, animation, frame),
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
	const worn = look.layers.map((layer, i) =>
		repaint(split(layers[i] ?? "").body, layer.colours),
	);
	return [head, repaint(body, look.coat), ...worn, tail].join("");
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
