/**
 * The words for what a cat is like and looks like, the same in both settings windows.
 *
 * Keyed by what is stored, so "" is a regular tail and no accessory.
 */
import type { CatRecord } from "./cats.js";
import { CUSTOM_PALETTE, type Pattern } from "./coat.js";
import { type AccessoryName, parseAccessory } from "./looks.js";
import type { Temperament } from "./temperament.js";

export const TEMPERAMENT_LABELS: Readonly<Record<Temperament, string>> = {
	easygoing: "Easygoing",
	lazy: "Lazy",
	playful: "Playful",
	hunter: "Hunter",
	aloof: "Aloof",
	glutton: "Glutton",
};

/** What to expect of each, in a line. */
export const TEMPERAMENT_LINES: Readonly<Record<Temperament, string>> = {
	easygoing: "A bit of everything, in no hurry.",
	lazy: "Ambles about and naps while you work.",
	playful: "Starts the games and gets the zoomies.",
	hunter: "Stalks your pointer, then pounces.",
	aloof: "Ignores your pointer and likes some space.",
	glutton: "Always hungry, never far from the bowl.",
};

export const FUR_LABELS: Readonly<Record<string, string>> = {
	black: "Black",
	calico: "Calico",
	"grey-tabby": "Grey tabby",
	siamese: "Siamese",
	"tabby-orange": "Orange tabby",
	white: "White",
	[CUSTOM_PALETTE]: "Custom",
};

export const PATTERN_LABELS: Readonly<Record<Pattern, string>> = {
	plain: "Plain",
	stripes: "Stripes",
	points: "Points (siamese)",
	patches: "Patches (calico)",
};

export const TAIL_LABELS: Readonly<Record<string, string>> = {
	"": "Regular",
	bobtail: "Bobtail",
	long: "Long",
	fluffy: "Fluffy",
	curled: "Curled",
};

export const ACCESSORY_LABELS: Readonly<Record<string, string>> = {
	"": "None",
	collar: "Collar",
	bell: "Collar with bell",
	bow: "Bow tie",
};

export const SIZE_LABELS = {
	small: "Small",
	normal: "Normal",
	large: "Large",
	custom: "Custom",
} as const;

const TAIL_WORDS: Readonly<Record<string, string>> = {
	bobtail: "bobtail",
	long: "long tail",
	fluffy: "fluffy tail",
	curled: "curled tail",
};

const ACCESSORY_WORDS: Readonly<Record<AccessoryName, string>> = {
	collar: "collar",
	bell: "bell",
	bow: "bow tie",
};

/** Those that are what a cat is, not what it is like: no "hunter calico". */
const NOUNS: ReadonlySet<Temperament> = new Set(["hunter", "glutton"]);

/** A cat in one line: "Lazy calico, fluffy tail, bell". */
export function describeCat(cat: CatRecord): string {
	const temperament = TEMPERAMENT_LABELS[cat.temperament];
	const custom = cat.fur === CUSTOM_PALETTE;
	const fur = custom
		? "own colours"
		: (FUR_LABELS[cat.fur] ?? "").toLowerCase();
	const apart = custom || NOUNS.has(cat.temperament);
	const accessory = parseAccessory(cat.accessory);
	return [
		`${temperament}${apart ? "," : ""} ${fur}`,
		TAIL_WORDS[cat.tail],
		accessory && ACCESSORY_WORDS[accessory.name],
	]
		.filter(Boolean)
		.join(", ");
}
