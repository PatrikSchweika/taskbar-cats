import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { isColour, PALETTES } from "../../../src/core/coat.ts";
import {
	follow,
	type Hsv,
	toHex,
	toHsv,
} from "../../../src/platform/kde/colour.ts";

const COLOURS = Object.values(PALETTES).flatMap((palette) =>
	Object.values(palette).filter((value) => typeof value === "string"),
);

describe("colours", () => {
	it("come back as they were", () => {
		assert.ok(COLOURS.length > 40);
		for (const colour of [
			...COLOURS,
			"#000000",
			"#ffffff",
			"#808080",
			"#ff0000",
			"#00ff00",
			"#0000ff",
			"#010203",
			"#fefdff",
		])
			assert.equal(toHex(toHsv(colour)), colour);
	});

	it("have the hue, the saturation and the brightness they should", () => {
		for (const [colour, h, s, v] of [
			["#ff0000", 0, 1, 1],
			["#ffff00", 1 / 6, 1, 1],
			["#00ff00", 1 / 3, 1, 1],
			["#00ffff", 1 / 2, 1, 1],
			["#0000ff", 2 / 3, 1, 1],
			["#ff00ff", 5 / 6, 1, 1],
			["#000000", 0, 0, 0],
			["#ffffff", 0, 0, 1],
		] as const) {
			const hsv = toHsv(colour);
			for (const [is, should] of [
				[hsv.h, h],
				[hsv.s, s],
				[hsv.v, v],
			] as const)
				assert.ok(Math.abs(is - should) < 1e-9, `${colour}: ${is}`);
		}
	});

	it("are red at both ends of the hues", () => {
		assert.equal(toHex({ h: 1, s: 1, v: 1 }), "#ff0000");
		assert.equal(toHex({ h: 0, s: 1, v: 1 }), "#ff0000");
	});

	it("are always whole ones", () => {
		for (let h = 0; h <= 1; h += 0.01)
			for (const s of [0, 0.004, 0.5, 1])
				for (const v of [0, 0.004, 0.5, 1])
					assert.ok(isColour(toHex({ h, s, v })));
	});

	it("do not mind capitals", () => {
		assert.deepEqual(toHsv("#FF8000"), toHsv("#ff8000"));
	});
});

describe("follow", () => {
	const blue: Hsv = { h: 0.6, s: 0.7, v: 0.8 };

	it("stays where it is when the colour is the one it has", () => {
		const grey: Hsv = { h: 0.6, s: 0, v: 0.5 };
		assert.equal(follow(grey, toHex(grey)), grey);
		// The far end of the hues, which as a colour is the near one.
		const end: Hsv = { h: 1, s: 1, v: 1 };
		assert.equal(follow(end, "#ff0000"), end);
	});

	it("goes to another colour", () => {
		assert.deepEqual(follow(blue, "#e8913c"), toHsv("#e8913c"));
	});

	it("keeps what a grey and a black do not have", () => {
		const { v } = toHsv("#808080");
		assert.deepEqual(follow(blue, "#808080"), { h: 0.6, s: 0, v });
		assert.deepEqual(follow(blue, "#000000"), { h: 0.6, s: 0.7, v: 0 });
	});
});
