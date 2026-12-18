import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ShortcutKey } from "../../../src/platform/kde/shortcutKey.ts";

describe("ShortcutKey", () => {
	/** How often something is switched that KWin asks for at these times. */
	const switched = (times: number[]) => {
		const key = new ShortcutKey();
		return times.filter((time) => key.counts(time)).length;
	};

	it("counts every press", () => {
		assert.equal(switched([1000, 1300, 1600, 9000]), 4);
	});

	it("counts one that is undone at once", () => {
		assert.equal(switched([1000, 1120]), 2);
	});

	it("ends where a single press does when the keys are held", () => {
		// KWin waits 600 ms, then repeats 25 times a second.
		const repeats = Array.from({ length: 50 }, (_, i) => 1600 + 40 * i);
		for (const held of [2, 3, 20, 50]) {
			const count = switched([1000, ...repeats.slice(0, held)]);
			assert.equal(count, 3, `${held} repeats`);
		}
	});

	it("takes a single repeat for a second press", () => {
		// Held for 600 to 640 ms. Two presses that far apart look the same.
		assert.equal(switched([1000, 1600]), 2);
	});

	it("counts the next press after that", () => {
		assert.equal(switched([1000, 1600, 1640, 1680, 1720, 2500]), 4);
	});
});
