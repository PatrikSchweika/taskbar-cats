/**
 * What a cat's own page in the settings popup shows.
 *
 * The rows, their order and their words are those of the Windows window. What
 * happens when one is used is up to {@link PopupModel} in popup.ts.
 */
import { type CatRecord, customSize } from "../../core/cats.js";
import {
	ACCESSORY_LABELS,
	FUR_LABELS,
	PATTERN_LABELS,
	SIZE_LABELS,
	TAIL_LABELS,
	TEMPERAMENT_LABELS,
	TEMPERAMENT_LINES,
} from "../../core/catText.js";
import {
	type Coat,
	CUSTOM_PALETTE,
	DEFAULT_ACCESSORY_COLOUR,
	FURS,
	formatCoat,
	PATTERNS,
	TAILS,
} from "../../core/coat.js";
import { defaultSettings, type Settings } from "../../core/config.js";
import {
	ACCESSORIES,
	type Look,
	parseAccessory,
	resolveCatLook,
	startingCoat,
} from "../../core/looks.js";
import type { Season } from "../../core/season.js";
import { labelOf } from "../../core/settingsText.js";
import { TEMPERAMENTS } from "../../core/temperament.js";
import { KDE_WORDS } from "./rows.js";

const SIZES = ["small", "normal", "large", "custom"] as const;
export type SizeChoice = (typeof SIZES)[number];

/** Each thing about a cat that has a colour to pick. */
export type ColourPart = "fur" | "markings" | "eyes" | "accessory";

export interface CatPageValues {
	cat: CatRecord;
	/** Its look, for {@link PopupModel.frame}. */
	look: string;
	/** What to expect of its temperament. */
	line: string;
	/** Its own coat, or the one that would start from what it wears. */
	coat: Coat;
	/** Always the same ones. Their looks are for {@link PopupModel.still}. */
	furs: { fur: string; label: string; look: string }[];
	/** "" for none. */
	accessory: string;
	accessoryColour: string;
	size: SizeChoice;
	/** What a size of its own is, or would start from. */
	pixels: number;
	showCoat: boolean;
	showMarkings: boolean;
	showColour: boolean;
	canUndoRoll: boolean;
}

/** What there is to pick from, as it is stored and as it is called. */
export const CHOICES = {
	temperament: choices(TEMPERAMENTS, TEMPERAMENT_LABELS),
	pattern: choices(PATTERNS, PATTERN_LABELS),
	tail: choices(["", ...TAILS], TAIL_LABELS),
	accessory: choices(["", ...ACCESSORIES], ACCESSORY_LABELS),
	size: choices(SIZES, SIZE_LABELS),
};

export const SIZE_ROW = labelOf("size", KDE_WORDS);

function choices<T extends string>(
	values: readonly T[],
	labels: Readonly<Record<string, string>>,
): { value: T; text: string }[] {
	return values.map((value) => ({ value, text: labels[value] ?? value }));
}

/** Furs are shown by themselves, with nothing on. */
const BARE = { christmasHats: false, newYearHats: false };

/** Every fur a cat can be given, its own one last. */
export function furLooks(cat: CatRecord): { fur: string; look: Look }[] {
	const coat = formatCoat(startingCoat(cat));
	return [...FURS, CUSTOM_PALETTE].map((fur) => ({
		fur,
		look: resolveCatLook({ fur, coat, tail: "", accessory: "" }, BARE, null),
	}));
}

/**
 * @param accessoryColour the one to show while the cat wears none.
 * @param season the one it is right now, if any.
 */
export function pageOf(
	cat: CatRecord,
	settings: Settings,
	season: Season | null,
	accessoryColour: string,
	canUndoRoll: boolean,
): CatPageValues {
	const coat = startingCoat(cat);
	const accessory = parseAccessory(cat.accessory);
	const showCoat = cat.fur === CUSTOM_PALETTE;
	return {
		cat,
		look: resolveCatLook(cat, settings, season).key,
		line: TEMPERAMENT_LINES[cat.temperament],
		coat,
		furs: furLooks(cat).map(({ fur, look }) => ({
			fur,
			label: FUR_LABELS[fur] ?? fur,
			look: look.key,
		})),
		accessory: accessory?.name ?? "",
		accessoryColour: accessory?.colour ?? accessoryColour,
		size: typeof cat.size === "number" ? "custom" : cat.size,
		pixels: customSize(cat.size),
		showCoat,
		// A plain cat has no markings to colour.
		showMarkings: showCoat && coat.pattern !== "plain",
		showColour: accessory !== null,
		canUndoRoll,
	};
}

/** Some page or other, for what QML makes before one is ever opened. */
export function anyPage(): CatPageValues {
	const settings = defaultSettings();
	const [cat] = settings.cats as [CatRecord];
	return pageOf(cat, settings, null, DEFAULT_ACCESSORY_COLOUR, false);
}
