import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BOOL_SETTINGS, CHOICE_SETTINGS } from "../../src/core/config.ts";
import { currentSeason, SEASON_NAMES, SEASONS } from "../../src/core/season.ts";

/** Local time: the cats keep the user's calendar, not UTC's. */
const on = (month: number, day: number, hour = 12) =>
	new Date(2026, month - 1, day, hour);

describe("currentSeason", () => {
	it("is Christmas from 1 December to 6 January, but for New Year", () => {
		for (const [date, season] of [
			[on(11, 30, 23), null],
			[on(12, 1, 0), "christmas"],
			[on(12, 30, 23), "christmas"],
			[on(12, 31, 0), "new-year"],
			[on(1, 1, 23), "new-year"],
			[on(1, 2, 0), "christmas"],
			[on(1, 6, 23), "christmas"],
			[on(1, 7, 0), null],
			[on(7, 1), null],
		] as const)
			assert.equal(currentSeason("auto", date), season, String(date));
	});

	it("does as it is told whatever the date", () => {
		assert.equal(currentSeason("christmas", on(7, 1)), "christmas");
		assert.equal(currentSeason("christmas", on(12, 31)), "christmas");
		assert.equal(currentSeason("new-year", on(12, 25)), "new-year");
		assert.equal(currentSeason("off", on(12, 25)), null);
		assert.equal(currentSeason("off", on(12, 31)), null);
	});
});

describe("SEASONS", () => {
	it("can each be picked, between automatic and off", () => {
		assert.deepEqual(CHOICE_SETTINGS.season.choices, [
			"auto",
			...SEASON_NAMES,
			"off",
		]);
	});

	it("own settings that exist, and share none", () => {
		const all = SEASON_NAMES.flatMap((name) => SEASONS[name].settings);
		for (const name of all) assert.ok(name in BOOL_SETTINGS, name);
		assert.equal(new Set(all).size, all.length);
	});

	it("never overlap, so automatic is never a toss-up", () => {
		for (let day = 1; day <= 366; day++) {
			const date = new Date(2028, 0, day, 12);
			const running = SEASON_NAMES.filter((name) => SEASONS[name].runs(date));
			assert.ok(running.length <= 1, `${date}: ${running}`);
		}
	});
});
