import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { CatRecord } from "../../src/core/cats.ts";
import { PALETTES, parseCoat, parseTail, TAILS } from "../../src/core/coat.ts";
import {
	composeFrame,
	formatAccessory,
	type Look,
	lookPaths,
	parseAccessory,
	resolveCatLook,
	startingCoat,
} from "../../src/core/looks.ts";
import type { Season } from "../../src/core/season.ts";
import { makeCats, makeSettings } from "../support/core/harness.ts";

const AVAILABLE = Object.keys(PALETTES);
const COAT = "stripes #112233 #445566 #778899";
const CATS = join(
	dirname(fileURLToPath(import.meta.url)),
	"../../src/assets/cats",
);
const read = (path: string) => readFileSync(join(CATS, path), "utf8");

const makeCat = (over: Partial<CatRecord> = {}): CatRecord =>
	makeCats(1, [over])[0] as CatRecord;

const look = (
	over: Partial<CatRecord> = {},
	season: Season | null = null,
	hats = {},
): Look => resolveCatLook(makeCat(over), makeSettings(hats), season);

/** A look composed for real, from the committed art. */
function compose(l: Look, animation = "sit", frame = 0): string {
	const { base, layers } = lookPaths(l, animation, frame);
	return composeFrame(l, read(base), layers.map(read));
}

/** The colour each role's groups are filled with, in paint order. */
function fills(svg: string): [string, string][] {
	return [...svg.matchAll(/<g class="(\w)" fill="([^"]*)">/g)].map((m) => [
		m[1] as string,
		m[2] as string,
	]);
}

describe("resolveCatLook", () => {
	it("is just the palette for a cat with nothing on", () => {
		const l = look({ fur: "siamese" });
		assert.equal(l.key, "siamese");
		assert.deepEqual(l.coat, PALETTES.siamese);
		assert.deepEqual(l.layers, []);
	});

	it("gives a custom coat its own colours", () => {
		const l = look({ fur: "custom", coat: COAT });
		assert.equal(l.coat.B, "#112233");
		assert.equal(l.coat.stripes, true);
	});

	it("falls back for a fur there is not", () => {
		for (const fur of ["chartreuse", "toString", "../x"]) {
			const l = look({ fur });
			assert.equal(l.key, "tabby-orange");
			assert.deepEqual(l.coat, PALETTES["tabby-orange"]);
		}
	});

	it("ignores a stored coat until the cat is set to wear it", () => {
		assert.equal(look({ fur: "black", coat: COAT }).key, "black");
		assert.equal(look({ coat: COAT }).key, AVAILABLE[0]);
	});

	it("falls back for a coat that does not parse", () => {
		for (const coat of ["", 'stripes #112233 #445566 "><script>'])
			assert.equal(look({ fur: "custom", coat }).key, "tabby-orange");
	});

	it("puts the picked accessory on, then the hat at Christmas", () => {
		assert.deepEqual(look().layers, []);
		const worn = look({ accessory: "bell #00ff00" }, "christmas");
		assert.deepEqual(
			worn.layers.map((l) => l.name),
			["bell", "santa-hat"],
		);
		assert.equal(worn.layers[0]?.colours?.B, "#00ff00");
		assert.equal(worn.layers[1]?.colours, null, "the hat stays red");
	});

	it("puts a party hat on instead at New Year", () => {
		const worn = look({ accessory: "bow #00ff00" }, "new-year");
		assert.deepEqual(
			worn.layers.map((l) => l.name),
			["bow", "party-hat"],
		);
		assert.equal(worn.layers[1]?.colours, null, "in its own colours");
	});

	it("leaves the hat off when that is switched off", () => {
		for (const [over, season] of [
			[{ christmasHats: false }, "christmas"],
			[{ newYearHats: false }, "new-year"],
		] as const)
			assert.deepEqual(look({}, season, over).layers, [], season);
	});

	it("keeps each season's hat to its own switch", () => {
		assert.equal(
			look({}, "christmas", { newYearHats: false }).layers.length,
			1,
		);
		assert.equal(
			look({}, "new-year", { christmasHats: false }).layers.length,
			1,
		);
	});

	it("drops an accessory that does not parse", () => {
		for (const junk of ["bell", "crown #00ff00", "bell red", "bell ../../x"])
			assert.deepEqual(look({ accessory: junk }).layers, [], junk);
	});

	it("never offers a season's hat as an accessory", () => {
		assert.equal(parseAccessory("santa-hat #00ff00"), null);
		assert.equal(parseAccessory("party-hat #00ff00"), null);
	});

	it("gives a cat with another tail the frames that have it", () => {
		for (const tail of TAILS)
			for (const palette of AVAILABLE) {
				const l = look({ fur: palette, tail });
				assert.equal(l.key, `${palette}+${tail}`);
				assert.deepEqual(l.coat, PALETTES[palette]);
				assert.equal(lookPaths(l, "sit", 0).base, `tails/${tail}/sit_0.svg`);
			}
	});

	it("keeps the regular tail for none or junk", () => {
		for (const tail of ["", "../x", "LONG"]) {
			const l = look({ tail });
			assert.equal(l.tail, null);
			assert.equal(l.key, AVAILABLE[0]);
			assert.equal(lookPaths(l, "sit", 0).base, "fur/sit_0.svg");
		}
		assert.equal(parseTail("long"), "long");
		assert.equal(parseTail("toString"), null);
	});

	it("gives looks that differ different keys, safe to use as file names", () => {
		const custom = { fur: "custom", coat: COAT };
		const all = [
			look(),
			look({}, "christmas"),
			look({}, "new-year"),
			look({ accessory: "collar #00ff00" }),
			look({ accessory: "collar #00ff01" }),
			look({ accessory: "bow #00ff00" }),
			...TAILS.map((tail) => look({ tail })),
			look({ ...custom, tail: "long" }),
			look({ tail: "long", accessory: "bow #00ff00" }),
			look(custom),
			look({ ...custom, coat: COAT.replace("stripes", "plain") }),
			look({ ...custom, accessory: "bow #00ff00" }, "christmas"),
		].map((l) => l.key);
		assert.equal(new Set(all).size, all.length);
		for (const key of all) assert.match(key, /^[a-z0-9+-]+$/);
	});
});

describe("accessories", () => {
	it("round-trip through their stored form", () => {
		const accessory = { name: "bow", colour: "#c0392b" } as const;
		assert.equal(formatAccessory(accessory), "bow #c0392b");
		assert.deepEqual(parseAccessory("bow #C0392B"), accessory);
	});
});

describe("startingCoat", () => {
	it("starts from what the cat is wearing", () => {
		const coat = startingCoat(makeCat({ fur: "siamese" }));
		assert.equal(coat.pattern, "points");
		assert.equal(coat.fur, PALETTES.siamese?.B);
	});

	it("brings back the coat the cat had before", () => {
		assert.deepEqual(
			startingCoat(makeCat({ fur: "siamese", coat: COAT })),
			parseCoat(COAT),
		);
	});
});

describe("composeFrame", () => {
	it("repaints by role, even where two roles share a colour", () => {
		const svg = compose(
			look({
				fur: "custom",
				coat: "plain #102030 #405060 #708090",
			}),
		);
		const roles = Object.fromEntries(fills(svg));
		assert.equal(roles.B, "#102030");
		assert.equal(roles.E, "#708090");
		assert.equal(roles.W, "#ffffff");
		assert.notEqual(roles.L, "#ffffff");
		assert.ok(
			!svg.includes(PALETTES["tabby-orange"]?.B ?? "?"),
			"old fur left",
		);
	});

	it("draws the coat's own pattern and leaves the others out", () => {
		const groups = (pattern: string) =>
			compose(
				look({
					fur: "custom",
					coat: `${pattern} #102030 #405060 #708090`,
				}),
			);
		const plain = groups("plain");
		const drawn = ["stripes", "points", "patches"].map(groups);
		for (const svg of [plain, ...drawn])
			assert.doesNotMatch(svg, /display|data-pattern/);
		assert.equal(new Set([plain, ...drawn]).size, 4);
		// Each is the plain cat with its markings painted over it.
		const body = plain.slice(0, plain.lastIndexOf("</svg>"));
		for (const svg of drawn) assert.ok(svg.startsWith(body));
	});

	it("only changes the tail when the tail is all that changes", () => {
		// The frames are stored in one palette's colours. A cat in any other has to
		// come out in exactly its own.
		for (const [name, palette] of Object.entries(PALETTES)) {
			for (const tail of TAILS) {
				const svg = compose(look({ fur: name, tail }), "walk");
				for (const [role, colour] of fills(svg))
					assert.equal(
						colour,
						palette[role as keyof typeof palette],
						`${name}/${tail}: ${role}`,
					);
			}
		}
	});

	it("puts a custom coat, an accessory and a hat on any tail", () => {
		for (const tail of TAILS) {
			const svg = compose(
				look(
					{
						fur: "custom",
						coat: COAT,
						tail,
						accessory: "collar #00ff00",
					},
					"christmas",
				),
			);
			for (const colour of ["#112233", "#445566", "#00ff00", "#d22f2f"])
				assert.ok(svg.includes(colour), `${tail}: ${colour}`);
		}
	});

	it("leaves the heart red whatever the coat", () => {
		const svg = compose(look({ fur: "custom", coat: COAT }), "purr");
		assert.equal(Object.fromEntries(fills(svg)).H, "#e5484d");
	});

	it("lays accessories over the cat inside one document", () => {
		const svg = compose(look({ accessory: "collar #00ff00" }, "christmas"));
		assert.equal(svg.match(/<svg/g)?.length, 1);
		assert.equal(svg.match(/<\/svg>/g)?.length, 1);
		assert.equal(svg.trimEnd().endsWith("</svg>"), true);
		assert.ok(svg.includes("#00ff00"));
		// Later groups paint on top, so the hat's red has to come last.
		assert.ok(svg.lastIndexOf("#d22f2f") > svg.indexOf("#00ff00"));
		assert.ok(svg.indexOf("#00ff00") > svg.indexOf(PALETTES.black?.E ?? ""));
	});

	it("refuses art it cannot read, rather than drawing half a cat", () => {
		const l = look({ accessory: "collar #00ff00" });
		assert.throws(() => composeFrame(l, "not svg", ["<svg></svg>"]));
		assert.throws(() => composeFrame(l, "<svg></svg>", [""]));
	});
});
