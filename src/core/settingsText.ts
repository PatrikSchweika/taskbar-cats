/**
 * The words and headings of the settings windows on Windows and KDE.
 *
 * Both say the same, except for what the bar is called and why its icons do
 * not shake, so those two are passed in.
 */
import type { BOOL_SETTINGS, INT_SETTINGS, SeasonChoice } from "./config.js";
import { SEASONS } from "./season.js";

/** The headings after the seasons', the same and in the same order as GNOME's. */
export const GROUPS = [
	"Behaviour",
	"Mischief",
	"Furniture and toys",
	"Technical",
] as const;

export type Group = (typeof GROUPS)[number];

const PLACES = new Map<string, Group>([
	["followPointer", "Behaviour"],
	["social", "Behaviour"],
	["nameTags", "Behaviour"],
	["scratchIcons", "Mischief"],
	["wiggleIcons", "Mischief"],
	["beds", "Furniture and toys"],
	["scratchers", "Furniture and toys"],
	["bowls", "Furniture and toys"],
	["mouseInterval", "Furniture and toys"],
	["fps", "Technical"],
]);

/**
 * The heading a setting goes under. One that nobody has placed still shows up,
 * under Technical, so a new setting can never go missing.
 */
export function groupOf(setting: string): Group {
	return PLACES.get(setting) ?? "Technical";
}

export interface PlatformWords {
	/** What the cats live on: "taskbar" or "panel". */
	bar: string;
	/** Why the icon a cat claws does not shake here. */
	wiggleHint: string;
}

export interface Label {
	title: string;
	hint?: string;
}

/** The rows that are not a plain number or switch. */
export type TextKey = "season" | "arrange" | "hotkey" | "size";

type Labelled =
	| keyof typeof INT_SETTINGS
	| keyof typeof BOOL_SETTINGS
	| TextKey;

function labels({ bar, wiggleHint }: PlatformWords): Record<Labelled, Label> {
	const falling = `along the ${bar}, no higher; stops while the cats sleep`;
	return {
		followPointer: {
			title: "Cats follow the pointer",
			hint: "each in its own way; off means they ignore it",
		},
		social: {
			title: "Cats play together",
			hint: "idle cats sometimes chase, play-fight or groom each other",
		},
		nameTags: {
			title: "Show names on hover",
			hint: "hold the pointer over a cat to see its name",
		},
		fps: { title: "Animation frame rate" },
		beds: {
			title: "Cat beds",
			hint: `on the floor beside the ${bar}; a sleepy cat curls up in a free one`,
		},
		scratchers: {
			title: "Scratching posts",
			hint: "something to claw that is not one of your icons",
		},
		bowls: {
			title: "Food bowls",
			hint: "hungry cats eat here; rub the pointer over an empty bowl to fill it",
		},
		mouseInterval: {
			title: "Mouse visits",
			hint: "roughly this many seconds apart; every cat joins the hunt. 0 means no mice",
		},
		scratchIcons: {
			title: `Claw at ${bar} icons`,
			hint: "cats stop at an icon and scratch it",
		},
		wiggleIcons: { title: "Shake the icon being clawed", hint: wiggleHint },
		season: {
			title: "Season",
			hint: "automatic follows the calendar; pick a season to keep it on all year",
		},
		christmasHats: { title: "Santa hats", hint: "every cat puts one on" },
		christmasSnow: { title: "Snow", hint: falling },
		newYearHats: { title: "Party hats", hint: "every cat puts one on" },
		newYearConfetti: { title: "Confetti", hint: falling },
		arrange: {
			title: "Place the furniture",
			hint: `drag beds, posts and bowls right on the ${bar}`,
		},
		hotkey: {
			title: "Hide or show the cats",
			hint: "a keyboard shortcut that works in any program",
		},
		size: { title: "Size", hint: `next to the ${bar}'s icons` },
	};
}

/**
 * The words for a setting or a {@link TextKey}. One without any goes by its own
 * name, so that it still shows up.
 */
export function labelOf(name: string, words: PlatformWords): Label {
	// By way of a Map, because a plain object also answers to "toString".
	const known = new Map<string, Label>(Object.entries(labels(words)));
	return known.get(name) ?? { title: name };
}

/** The words above the positions of one kind of furniture. */
export function positionsLabel(noun: "Bed" | "Post" | "Bowl"): Label {
	return {
		title: `${noun} positions`,
		hint: `Percent of the floor from the left edge. Auto leaves a ${noun.toLowerCase()} where the cats would put it.`,
	};
}

export const SEASONS_TITLE = "Seasons";
export const SEASONS_HINT = "The cats dress up for the time of year.";

export function seasonLabel(choice: SeasonChoice): string {
	if (choice === "auto") return "Automatic";
	return choice === "off" ? "Off" : SEASONS[choice].title;
}
