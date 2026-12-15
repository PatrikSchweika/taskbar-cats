import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	accessoryPalette,
	type Coat,
	coatOfPalette,
	coatPalette,
	formatCoat,
	isColour,
	PALETTES,
	type Palette,
	parseCoat,
	ROLES,
} from "../../src/core/coat.ts";

const TABBY: Coat = {
	pattern: "stripes",
	fur: "#e8913c",
	markings: "#c26a1e",
	eyes: "#3f7a44",
};

/** Rough lightness, enough to say which of two shades is the darker. */
function light(hex: string): number {
	return [1, 3, 5].reduce(
		(sum, i) => sum + Number.parseInt(hex.slice(i, i + 2), 16),
		0,
	);
}

describe("isColour", () => {
	it("accepts only #rrggbb", () => {
		assert.equal(isColour("#e8913c"), true);
		assert.equal(isColour("#E8913C"), true);
		for (const junk of [
			"",
			"red",
			"#fff",
			"#e8913cff",
			"e8913c",
			"#e8913g",
			" #e8913c",
			"#e8913c\n",
			'#e8913c"/><script>',
		])
			assert.equal(isColour(junk), false, JSON.stringify(junk));
	});
});

describe("parseCoat", () => {
	it("round-trips through its stored form", () => {
		assert.equal(formatCoat(TABBY), "stripes #e8913c #c26a1e #3f7a44");
		assert.deepEqual(parseCoat(formatCoat(TABBY)), TABBY);
	});

	it("writes colours in lower case, so one coat has one spelling", () => {
		assert.deepEqual(parseCoat("stripes #E8913C #C26A1E #3F7A44"), TABBY);
	});

	it("refuses anything that is not exactly a pattern and three colours", () => {
		for (const junk of [
			"",
			"stripes",
			"stripes #e8913c #c26a1e",
			"stripes #e8913c #c26a1e #3f7a44 #ffffff",
			"spots #e8913c #c26a1e #3f7a44",
			"toString #e8913c #c26a1e #3f7a44",
			"stripes #fff #c26a1e #3f7a44",
			'stripes #e8913c #c26a1e "><script>',
		])
			assert.equal(parseCoat(junk), null, junk);
	});
});

describe("coatPalette", () => {
	const coats: Coat[] = ["#000000", "#ffffff", "#808080", "#ff0000"].map(
		(fur) => ({ ...TABBY, fur }),
	);

	it("gives every role a colour, whatever the fur", () => {
		for (const coat of coats) {
			const palette = coatPalette(coat);
			for (const role of ROLES)
				assert.equal(isColour(palette[role]), true, `${coat.fur} ${role}`);
		}
	});

	it("uses the picked colours as they are", () => {
		const palette = coatPalette(TABBY);
		assert.equal(palette.B, TABBY.fur);
		assert.equal(palette.D, TABBY.markings);
		assert.equal(palette.E, TABBY.eyes);
	});

	it("derives a lighter belly and a darker outline", () => {
		for (const fur of ["#3c3c46", "#e8913c", "#98a0ab", "#f0e8e0"]) {
			const palette = coatPalette({ ...TABBY, fur });
			assert.ok(light(palette.L) > light(fur), `belly of ${fur}`);
			assert.ok(light(palette.K) < light(fur), `outline of ${fur}`);
		}
	});

	it("still shows a belly on black fur", () => {
		const palette = coatPalette({ ...TABBY, fur: "#000000" });
		assert.notEqual(palette.L, palette.B);
	});
});

describe("coatOfPalette", () => {
	it("describes each fixed palette as a coat to start from", () => {
		assert.deepEqual(coatOfPalette("tabby-orange"), TABBY);
		assert.equal(coatOfPalette("siamese").pattern, "points");
		assert.equal(coatOfPalette("calico").pattern, "patches");
		assert.equal(coatOfPalette("black").pattern, "plain");
	});

	it("describes something usable for a palette it has never heard of", () => {
		assert.ok(parseCoat(formatCoat(coatOfPalette("chartreuse"))));
		assert.ok(parseCoat(formatCoat(coatOfPalette("toString"))));
	});
});

describe("accessoryPalette", () => {
	it("shades one colour, and leaves the metal alone", () => {
		const red: Palette = accessoryPalette("#c0392b");
		assert.equal(red.B, "#c0392b");
		assert.ok(light(red.D) < light(red.B));
		assert.ok(light(red.K) < light(red.D));
		assert.equal(red.E, accessoryPalette("#2b6cc0").E);
	});
});

describe("PALETTES", () => {
	it("holds only valid colours", () => {
		for (const [name, palette] of Object.entries(PALETTES))
			for (const role of ROLES)
				assert.equal(isColour(palette[role]), true, `${name} ${role}`);
	});
});
