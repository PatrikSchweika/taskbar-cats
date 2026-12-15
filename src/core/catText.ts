/**
 * The words for what a cat looks like, the same in both settings windows.
 *
 * Keyed by what is stored, so "" is a regular tail and no accessory.
 */
import type { CatRecord } from "./cats.js";
import { CUSTOM_PALETTE, type Pattern, type TailName } from "./coat.js";
import { type AccessoryName, parseAccessory } from "./looks.js";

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

export const TAIL_LABELS: Readonly<Record<TailName | "", string>> = {
	"": "Regular",
	bobtail: "Bobtail",
	long: "Long",
	fluffy: "Fluffy",
	curled: "Curled",
};

export const ACCESSORY_LABELS: Readonly<Record<AccessoryName | "", string>> = {
	"": "None",
	collar: "Collar",
	bell: "Collar with bell",
	bow: "Bow tie",
};

export const SIZE_LABELS = {
	small: "Small",
	normal: "Normal",
	large: "Large",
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

/** A cat in one line: "Calico, fluffy tail, bell". */
export function describeCat(cat: CatRecord): string {
	const fur =
		cat.fur === CUSTOM_PALETTE ? "Own colours" : (FUR_LABELS[cat.fur] ?? "");
	const accessory = parseAccessory(cat.accessory);
	return [
		fur,
		TAIL_WORDS[cat.tail],
		accessory && ACCESSORY_WORDS[accessory.name],
	]
		.filter(Boolean)
		.join(", ");
}
