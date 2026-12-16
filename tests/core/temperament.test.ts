import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { convertLegacyCats, normalizeCats } from "../../src/core/cats.ts";
import {
	TEMPERAMENT_LABELS,
	TEMPERAMENT_LINES,
} from "../../src/core/catText.ts";
import {
	CHARACTERS,
	readTemperament,
	TEMPERAMENTS,
	TRAITS,
} from "../../src/core/temperament.ts";
import { makeCats } from "../support/core/harness.ts";

describe("temperaments", () => {
	it("lets every cat nap within a minute", () => {
		// The app only slows down once all of them are asleep.
		for (const name of TEMPERAMENTS) {
			const { napAfter } = TRAITS[name];
			assert.ok(napAfter > 0 && napAfter <= 60, name);
		}
	});

	it("gives all but the easygoing a habit of their own", () => {
		assert.deepEqual(CHARACTERS, [
			"lazy",
			"playful",
			"hunter",
			"aloof",
			"glutton",
		]);
		assert.equal(new Set(CHARACTERS.map((c) => TRAITS[c].habit)).size, 5);
		assert.ok(CHARACTERS.every((c) => TRAITS[c].habit !== null));
	});

	it("keeps the easygoing just as every cat used to be", () => {
		assert.deepEqual(TRAITS.easygoing, {
			topSpeed: 160,
			pace: 0.55,
			interest: 60,
			noticeRadius: 260,
			napAfter: 20,
			hungerAfter: 1800,
			playfulness: 1,
			playRest: 8,
			habit: null,
		});
	});

	it("reads anything it does not know as easygoing", () => {
		assert.equal(readTemperament("lazy"), "lazy");
		for (const raw of [undefined, null, 5, "toString", "Lazy", {}])
			assert.equal(readTemperament(raw), "easygoing");
	});

	it("has a label and a line for each", () => {
		for (const name of TEMPERAMENTS) {
			assert.ok(TEMPERAMENT_LABELS[name]);
			assert.ok(TEMPERAMENT_LINES[name]);
		}
	});
});

describe("the temperament of cats that are already here", () => {
	const of = (src: Record<string, unknown>) =>
		convertLegacyCats(src).map((c) => c.temperament);

	it("starts a new install off with three characters", () => {
		for (const src of [{}, { cats: [] }, { "follow-pointer": true }])
			assert.deepEqual(of(src), ["playful", "lazy", "hunter"]);
		assert.deepEqual(
			convertLegacyCats({}).map((c) => c.fur),
			["black", "calico", "grey-tabby"],
		);
	});

	it("makes the cats of older settings easygoing, whichever was changed", () => {
		for (const src of [
			{ "cat-count": 3 },
			{ "bed-count": 0 },
			{ "max-speed": 90 },
		])
			assert.deepEqual(of(src), ["easygoing", "easygoing", "easygoing"]);
	});

	it("reads a stored cat from before temperaments as easygoing", () => {
		const [{ temperament: _, ...cat }] = makeCats(1);
		assert.equal(normalizeCats([cat])[0]?.temperament, "easygoing");
		assert.equal(
			normalizeCats([{ ...cat, temperament: "aloof" }])[0]?.temperament,
			"aloof",
		);
	});
});
