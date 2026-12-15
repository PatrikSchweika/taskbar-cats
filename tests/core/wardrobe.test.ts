import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type Look, resolveCatLook } from "../../src/core/looks.ts";
import { FrameTable } from "../../src/core/sprites.ts";
import { type LookIO, Wardrobe } from "../../src/core/wardrobe.ts";
import { makeSettings } from "../support/core/harness.ts";

const MANIFEST = {
	palettes: ["black", "grey-tabby"],
	animations: { idle: 2, walk: 1 },
	accessories: ["collar", "bell", "bow", "santa-hat"],
};
const SVG = '<svg><g class="B" fill="#000000"></g></svg>';

const dressed = (accessory: string): Look =>
	resolveCatLook(
		makeSettings({ catAccessories: [accessory] }),
		0,
		MANIFEST.palettes,
		null,
	);
const BARE = dressed("");
const RED = dressed("collar #ff0000");
const BLUE = dressed("collar #0000ff");

/** Everything already resolved gets to run. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

function harness(over: Partial<LookIO<string>> = {}) {
	const reads: string[] = [];
	const made: string[] = [];
	const errors: unknown[] = [];
	const stock = new FrameTable(MANIFEST, (path) => path);
	const wardrobe = new Wardrobe<string>(
		stock,
		{
			read: async (path) => {
				reads.push(path);
				return SVG;
			},
			make: async (key, file) => {
				made.push(`${key}/${file}`);
				return `${key}/${file}`;
			},
			...over,
		},
		(e) => errors.push(e),
	);
	return { wardrobe, reads, made, errors };
}

describe("Wardrobe", () => {
	it("makes a cat with nothing on from the shared fur alone", async () => {
		const { wardrobe, reads } = harness();
		wardrobe.wear([BARE]);
		await settle();
		assert.deepEqual(wardrobe.frames("black", "idle"), [
			"black/idle_0.svg",
			"black/idle_1.svg",
		]);
		assert.deepEqual(reads.sort(), [
			"fur/idle_0.svg",
			"fur/idle_1.svg",
			"fur/walk_0.svg",
		]);
	});

	it("has nothing to show until a look is whole, then all of it", async () => {
		const { wardrobe, made } = harness();
		wardrobe.wear([RED]);
		assert.deepEqual(wardrobe.frames(RED.key, "idle"), []);
		await settle();
		assert.deepEqual(wardrobe.frames(RED.key, "idle"), [
			`${RED.key}/idle_0.svg`,
			`${RED.key}/idle_1.svg`,
		]);
		assert.deepEqual(
			wardrobe.frames(RED.key, "moonwalk"),
			wardrobe.frames(RED.key, "idle"),
			"an unknown animation is idle",
		);
		assert.equal(made.length, 3);
	});

	it("builds a look once however often it is worn", async () => {
		const { wardrobe, made } = harness();
		wardrobe.wear([RED, RED]);
		wardrobe.wear([RED]);
		await settle();
		wardrobe.wear([RED]);
		await settle();
		assert.equal(made.length, 3);
	});

	it("reads a file two looks share only once", async () => {
		const { wardrobe, reads } = harness();
		wardrobe.wear([RED, BLUE]);
		await settle();
		assert.equal(new Set(reads).size, reads.length);
	});

	it("forgets a look nobody wears, even one still being made", async () => {
		const { wardrobe } = harness();
		wardrobe.wear([RED]);
		wardrobe.wear([BLUE]);
		await settle();
		assert.deepEqual(wardrobe.frames(RED.key, "idle"), []);
		assert.equal(wardrobe.frames(BLUE.key, "idle").length, 2);
		wardrobe.wear([BARE]);
		assert.deepEqual(wardrobe.frames(BLUE.key, "idle"), []);
	});

	it("shows a plain cat when a look cannot be made, and says why once", async () => {
		const { wardrobe, errors } = harness({
			read: async () => {
				throw new Error("gone");
			},
		});
		wardrobe.wear([RED]);
		await settle();
		assert.deepEqual(wardrobe.frames(RED.key, "walk"), ["fur/walk_0.svg"]);
		assert.equal(errors.length, 1);
	});

	it("keeps quiet and holds nothing once destroyed", async () => {
		let fail = (_e: Error): void => {};
		const { wardrobe, errors } = harness({
			read: () =>
				new Promise((_resolve, reject) => {
					fail = reject;
				}),
		});
		wardrobe.wear([RED]);
		wardrobe.destroy();
		fail(new Error("cancelled"));
		await settle();
		assert.deepEqual(errors, []);
		assert.deepEqual(wardrobe.frames(RED.key, "walk"), []);
	});
});
