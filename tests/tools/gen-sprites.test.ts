/**
 * The sprite generator was ported from Python, and the committed frames were
 * produced by the original. These pin the two numeric conventions that differ
 * between the languages: get either wrong and every frame shifts by a pixel.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	PATTERNS,
	type Palette,
	patternOf,
	TAILS,
} from "../../src/core/coat.ts";
import { composeFrame } from "../../src/core/looks.ts";
import {
	buildAccessoryFrame,
	buildFrame,
	buildPropFrame,
	furSvg,
	PALETTES,
	POSES,
	pyInt,
	pyRound,
	toSvg,
} from "../../tools/gen-sprites.ts";

describe("Python numeric semantics", () => {
	describe("pyRound", () => {
		it("rounds halves to even, unlike Math.round", () => {
			assert.equal(pyRound(0.5), 0);
			assert.equal(pyRound(1.5), 2);
			assert.equal(pyRound(2.5), 2);
			assert.equal(pyRound(3.5), 4);
			// the whole point: Math.round would give 1, 2, 3, 4
			assert.notEqual(pyRound(2.5), Math.round(2.5));
		});

		it("rounds negative halves to even too", () => {
			assert.equal(pyRound(-0.5), 0);
			assert.equal(pyRound(-1.5), -2);
			assert.equal(pyRound(-2.5), -2);
		});

		it("rounds ordinary values the usual way", () => {
			assert.equal(pyRound(0.4), 0);
			assert.equal(pyRound(0.6), 1);
			assert.equal(pyRound(-0.4), 0);
			assert.equal(pyRound(-0.6), -1);
			assert.equal(pyRound(7), 7);
		});
	});

	describe("pyInt", () => {
		it("truncates towards zero, unlike Math.floor", () => {
			assert.equal(pyInt(1.9), 1);
			assert.equal(pyInt(-1.9), -1);
			assert.notEqual(pyInt(-1.9), Math.floor(-1.9));
			assert.equal(pyInt(0), 0);
		});
	});
});

describe("bowl art", () => {
	const cells = (c: { g: string[][] }) => new Set(c.g.flat());
	it("fills the bowl with kibble only when it has food", () => {
		assert.ok(!cells(buildPropFrame("bowl", { fill: 0 })).has("P"));
		assert.ok(cells(buildPropFrame("bowl", { fill: 2 })).has("P"));
	});
});

describe("heart art", () => {
	const black = PALETTES.black;
	assert.ok(black, "the black palette exists");
	const cells = (c: { g: string[][] }) => new Set(c.g.flat());
	it("draws a heart in the purr pose, in its own colour cell", () => {
		const c = buildFrame(black, "sit", {
			eye: "closed",
			heart: 0,
		});
		assert.ok(cells(c).has("H"));
	});
	it("draws no heart unless asked", () => {
		const c = buildFrame(black, "sit", {});
		assert.ok(!cells(c).has("H"));
	});
});

describe("sitting art", () => {
	it("rests on the floor from the rump to the front paws", () => {
		// Regression: the rump stopped a pixel above the bottom row, so only the
		// front paws touched down and the cat looked like it sat in air.
		for (const [anim, [plan, frames]] of Object.entries(POSES)) {
			if (plan !== "sit") continue;
			frames.forEach((pose, i) => {
				for (const [name, palette] of Object.entries(PALETTES)) {
					const cat = buildFrame(palette, plan, pose);
					const floor: string[] = cat.g.at(-1) ?? [];
					const touching = floor.flatMap((cell, x) =>
						cell === "." ? [] : [x],
					);
					const left = Math.min(...touching);
					const right = Math.max(...touching);
					const label = `${name}/${anim}_${i}`;
					assert.ok(left <= 8, `${label}: rump off the floor`);
					assert.ok(right >= 20, `${label}: front paws off the floor`);
					assert.equal(
						touching.length,
						right - left + 1,
						`${label}: a gap under the cat`,
					);
				}
			});
		}
	});
});

describe("tail art", () => {
	const orange = PALETTES["tabby-orange"] as Palette;

	it("gives every tail a shape of its own in every frame", () => {
		for (const [anim, [plan, frames]] of Object.entries(POSES))
			frames.forEach((pose, i) => {
				const shapes = [undefined, ...TAILS].map((tail) =>
					buildFrame(orange, plan, { ...pose, tail })
						.g.map((row) => row.join(""))
						.join("\n"),
				);
				assert.equal(new Set(shapes).size, shapes.length, `${anim}_${i}`);
			});
	});

	it("leaves the head where accessories expect it", () => {
		// Accessories are placed on a cat with a regular tail, and worn by all.
		for (const [plan, frames] of Object.values(POSES))
			for (const pose of frames)
				for (const tail of TAILS)
					assert.deepEqual(
						buildFrame(orange, plan, { ...pose, tail }).head,
						buildFrame(orange, plan, pose).head,
					);
	});

	it("runs from a stub to longer than regular", () => {
		const [plan, frames] = POSES.idle as (typeof POSES)[string];
		const top = (tail?: (typeof TAILS)[number]): number =>
			buildFrame(orange, plan, { ...frames[0], tail }).g.findIndex((row) =>
				// The tail is all there is this far back.
				row.slice(0, 9).some((cell) => cell !== "."),
			);
		assert.ok(top("bobtail") > top(), "a bobtail is shorter");
		assert.ok(top("long") < top(), "a long one is longer");
	});
});

/** What an SVG shows: the topmost colour of every cell it paints. */
function painted(svg: string): Map<string, string> {
	const cells = new Map<string, string>();
	for (const [, fill, rects] of svg.matchAll(
		/<g class="\w" fill="([^"]*)">([\s\S]*?)<\/g>/g,
	))
		for (const [, x, y, w] of (rects as string).matchAll(
			/<rect x="(\d+)" y="(\d+)" width="(\d+)" height="1"\/>/g,
		))
			for (let i = 0; i < Number(w); i++)
				cells.set(`${Number(x) + i},${y}`, fill as string);
	return new Map([...cells].sort());
}

describe("the shared fur", () => {
	it("makes every cat exactly as drawing it outright would", () => {
		const seen = new Set<string>();
		for (const [anim, [plan, frames]] of Object.entries(POSES))
			frames.forEach((params, i) => {
				for (const tail of [null, ...TAILS]) {
					const pose = { ...params, tail: tail ?? undefined };
					const fur = furSvg(plan, pose);
					for (const [key, coat] of Object.entries(PALETTES)) {
						seen.add(patternOf(coat));
						assert.deepEqual(
							painted(composeFrame({ key, coat, tail, layers: [] }, fur, [])),
							painted(toSvg(buildFrame(coat, plan, pose), coat)),
							`${key}/${tail}/${anim}_${i}`,
						);
					}
				}
			});
		assert.equal(seen.size, PATTERNS.length, "every pattern was checked");
	});

	it("is a plain cat when shown as it is", () => {
		const fur = furSvg("sit", {});
		for (const [group] of fur.matchAll(/<g [^>]*data-pattern[^>]*>/g))
			assert.match(group, /display="none"/);
		const orange = { ...(PALETTES["tabby-orange"] as Palette) };
		delete orange.stripes;
		assert.deepEqual(
			painted(fur),
			painted(toSvg(buildFrame(orange, "sit", {}), orange)),
		);
	});
});

describe("what the runtime relies on to dress a cat", () => {
	it("labels every colour group with its cell role", () => {
		const white = PALETTES.white;
		assert.ok(white);
		// White's belly and eye highlight share a colour but not a role.
		const svg = toSvg(buildFrame(white, "sit", {}), white);
		assert.match(svg, /<g class="L" fill="#ffffff">/);
		assert.match(svg, /<g class="W" fill="#ffffff">/);
	});

	it("keeps a collar on the cat, whatever its palette or pose", () => {
		// Accessories are placed against one cat and worn by all of them.
		for (const [anim, [plan, frames]] of Object.entries(POSES))
			frames.forEach((pose, i) => {
				const collar = buildAccessoryFrame("collar", plan, pose);
				for (const [name, palette] of Object.entries(PALETTES)) {
					const cat = buildFrame(palette, plan, pose);
					let painted = 0;
					collar.g.forEach((row, y) => {
						row.forEach((cell, x) => {
							if (cell === ".") return;
							painted++;
							assert.notEqual(
								cat.g[y]?.[x],
								".",
								`${name}/${anim}_${i}: floating at ${x},${y}`,
							);
						});
					});
					assert.ok(painted > 6, `${name}/${anim}_${i}: no collar to see`);
				}
			});
	});

	it("stands a whole party hat on the head in every pose", () => {
		const shapes = new Set<string>();
		for (const [anim, [plan, frames]] of Object.entries(POSES))
			frames.forEach((pose, i) => {
				const hat = buildAccessoryFrame("party-hat", plan, pose);
				const cat = buildFrame(PALETTES.black as Palette, plan, pose);
				const cells = hat.g.flatMap((row, y) =>
					row.flatMap((cell, x) => (cell === "." ? [] : [{ x, y, cell }])),
				);
				const left = Math.min(...cells.map((c) => c.x));
				const top = Math.min(...cells.map((c) => c.y));
				const brim = Math.max(...cells.map((c) => c.y));
				shapes.add(
					cells.map((c) => `${c.x - left},${c.y - top}${c.cell}`).join(" "),
				);
				assert.ok(
					cells.some((c) => c.y === brim && cat.get(c.x, c.y) !== "."),
					`${anim}_${i}: floating`,
				);
			});
		// Clipped at the edge of one frame, it would have a shape of its own.
		assert.equal(shapes.size, 1);
	});
});
