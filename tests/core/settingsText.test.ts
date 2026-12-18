import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BOOL_SETTINGS, INT_SETTINGS } from "../../src/core/config.ts";
import { SEASON_NAMES, SEASONS } from "../../src/core/season.ts";
import {
	groupOf,
	type Label,
	labelOf,
	type PlatformWords,
	positionsLabel,
	SEASONS_HINT,
	SEASONS_TITLE,
	seasonLabel,
	type TextKey,
} from "../../src/core/settingsText.ts";
import { WINDOWS_WORDS } from "../../src/platform/win32/renderer/words.ts";

const SETTINGS = [...Object.keys(INT_SETTINGS), ...Object.keys(BOOL_SETTINGS)];
const TEXT_KEYS: TextKey[] = ["season", "arrange", "hotkey", "size"];
const PANEL_WORDS: PlatformWords = { bar: "panel", wiggleHint: "w" };

/** Every title and hint as the Windows window had it before they were shared. */
const ON_WINDOWS: Record<string, Label> = {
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
		hint: "on the floor beside the taskbar; a sleepy cat curls up in a free one",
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
		title: "Claw at taskbar icons",
		hint: "cats stop at an icon and scratch it",
	},
	wiggleIcons: {
		title: "Shake the icon being clawed",
		hint: "not available on Windows — the taskbar belongs to explorer.exe",
	},
	christmasHats: { title: "Santa hats", hint: "every cat puts one on" },
	christmasSnow: {
		title: "Snow",
		hint: "along the taskbar, no higher; stops while the cats sleep",
	},
	newYearHats: { title: "Party hats", hint: "every cat puts one on" },
	newYearConfetti: {
		title: "Confetti",
		hint: "along the taskbar, no higher; stops while the cats sleep",
	},
	season: {
		title: "Season",
		hint: "automatic follows the calendar; pick a season to keep it on all year",
	},
	arrange: {
		title: "Place the furniture",
		hint: "drag beds, posts and bowls right on the taskbar",
	},
	hotkey: {
		title: "Hide or show the cats",
		hint: "a keyboard shortcut that works in any program",
	},
	size: { title: "Size", hint: "next to the taskbar's icons" },
};

describe("labelOf", () => {
	it("says on Windows what it always said", () => {
		assert.deepEqual(
			Object.keys(ON_WINDOWS).sort(),
			[...SETTINGS, ...TEXT_KEYS].sort(),
		);
		for (const [name, label] of Object.entries(ON_WINDOWS))
			assert.deepEqual(labelOf(name, WINDOWS_WORDS), label, name);
	});

	it("uses the platform's own words", () => {
		for (const name of [...SETTINGS, ...TEXT_KEYS]) {
			const { title, hint = "" } = labelOf(name, PANEL_WORDS);
			assert.doesNotMatch(`${title} ${hint}`, /taskbar/i, name);
		}
		assert.equal(
			labelOf("scratchIcons", PANEL_WORDS).title,
			"Claw at panel icons",
		);
		assert.equal(labelOf("wiggleIcons", PANEL_WORDS).hint, "w");
	});

	it("shows a setting without a label under its own name", () => {
		for (const name of ["somethingNew", "toString"])
			assert.deepEqual(labelOf(name, WINDOWS_WORDS), { title: name });
	});
});

describe("positionsLabel", () => {
	it("names the furniture in the title and the hint", () => {
		assert.deepEqual(positionsLabel("Bed"), {
			title: "Bed positions",
			hint: "Percent of the floor from the left edge. Auto leaves a bed where the cats would put it.",
		});
		assert.deepEqual(positionsLabel("Post"), {
			title: "Post positions",
			hint: "Percent of the floor from the left edge. Auto leaves a post where the cats would put it.",
		});
		assert.deepEqual(positionsLabel("Bowl"), {
			title: "Bowl positions",
			hint: "Percent of the floor from the left edge. Auto leaves a bowl where the cats would put it.",
		});
	});
});

describe("the seasons", () => {
	it("have a label for every choice, and a hint", () => {
		assert.equal(seasonLabel("auto"), "Automatic");
		assert.equal(seasonLabel("off"), "Off");
		assert.equal(seasonLabel("christmas"), "Christmas");
		assert.equal(seasonLabel("new-year"), "New Year");
		assert.equal(SEASONS_TITLE, "Seasons");
		assert.equal(SEASONS_HINT, "The cats dress up for the time of year.");
	});
});

const seasonal = new Set<string>(
	SEASON_NAMES.flatMap((name) => SEASONS[name].settings),
);

describe("groupOf", () => {
	it("puts each setting where GNOME has it", () => {
		const inGroup = (group: string) =>
			[...Object.keys(INT_SETTINGS), ...Object.keys(BOOL_SETTINGS)]
				.filter((name) => !seasonal.has(name) && groupOf(name) === group)
				.sort();
		assert.deepEqual(inGroup("Behaviour"), [
			"followPointer",
			"nameTags",
			"social",
		]);
		assert.deepEqual(inGroup("Mischief"), ["scratchIcons", "wiggleIcons"]);
		assert.deepEqual(inGroup("Furniture and toys"), [
			"beds",
			"bowls",
			"mouseInterval",
			"scratchers",
		]);
		assert.deepEqual(inGroup("Technical"), ["fps"]);
	});

	it("shows a setting nobody has placed under Technical", () => {
		for (const name of ["somethingNew", "toString"])
			assert.equal(groupOf(name), "Technical");
	});
});
