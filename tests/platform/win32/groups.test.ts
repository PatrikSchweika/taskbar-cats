import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BOOL_SETTINGS, INT_SETTINGS } from "../../../src/core/config.ts";
import { SEASON_NAMES, SEASONS } from "../../../src/core/season.ts";
import { groupOf } from "../../../src/platform/win32/renderer/groups.ts";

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
			"attractRadius",
			"attraction",
			"maxSpeed",
			"nameTags",
			"playFrequency",
			"sleepAfter",
			"social",
		]);
		assert.deepEqual(inGroup("Mischief"), ["scratchIcons", "wiggleIcons"]);
		assert.deepEqual(inGroup("Furniture and toys"), [
			"beds",
			"bowls",
			"hungerAfter",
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
