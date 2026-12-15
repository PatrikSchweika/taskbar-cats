import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isChristmas } from "../../src/core/season.ts";

/** Local time: the cats keep the user's calendar, not UTC's. */
const on = (month: number, day: number, hour = 12) =>
	new Date(2026, month - 1, day, hour);

describe("isChristmas", () => {
	it("runs from 1 December to 6 January, both included", () => {
		assert.equal(isChristmas("auto", on(11, 30, 23)), false);
		assert.equal(isChristmas("auto", on(12, 1, 0)), true);
		assert.equal(isChristmas("auto", on(12, 31)), true);
		assert.equal(isChristmas("auto", on(1, 1)), true);
		assert.equal(isChristmas("auto", on(1, 6, 23)), true);
		assert.equal(isChristmas("auto", on(1, 7, 0)), false);
		assert.equal(isChristmas("auto", on(7, 1)), false);
	});

	it("does as it is told whatever the date", () => {
		assert.equal(isChristmas("christmas", on(7, 1)), true);
		assert.equal(isChristmas("off", on(12, 25)), false);
	});
});
