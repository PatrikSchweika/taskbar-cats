import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	CAT_NAMES,
	type CatRecord,
	convertLegacyCats,
	customSize,
	decodeCats,
	encodeCats,
	NAME_MAX,
	normalizeCats,
	readCats,
	sizeInPixels,
} from "../../src/core/cats.ts";
import { FURS } from "../../src/core/coat.ts";

const COAT = "stripes #112233 #445566 #778899";
const whole: CatRecord = {
	id: "x1",
	name: "Miso",
	fur: "calico",
	coat: "",
	tail: "fluffy",
	accessory: "bell #c0392b",
	size: "large",
	temperament: "hunter",
};

describe("normalizeCats", () => {
	it("keeps a whole record as it is", () =>
		assert.deepEqual(normalizeCats([whole]), [whole]));
	it("drops entries that are not objects and everything after the eighth", () => {
		assert.deepEqual(normalizeCats([null, "cat", 7, [], whole]), [whole]);
		const nine = Array.from({ length: 9 }, (_, i) => ({
			...whole,
			id: `x${i}`,
		}));
		assert.equal(normalizeCats(nine).length, 8);
	});
	it("is empty for anything that holds no cat", () => {
		for (const raw of [undefined, null, "cats", {}, [], [null]])
			assert.deepEqual(normalizeCats(raw), []);
	});
	it("repairs each bad field on its own", () => {
		const [cat] = normalizeCats([
			{
				id: 5,
				name: "  ",
				fur: "toString",
				coat: "junk",
				tail: "x",
				accessory: "crown #fff",
				size: "huge",
				temperament: "grumpy",
			},
		]);
		assert.deepEqual(cat, {
			id: "cat-1",
			name: CAT_NAMES[0],
			fur: "tabby-orange",
			coat: "",
			tail: "",
			accessory: "",
			size: "normal",
			temperament: "easygoing",
		});
	});
	it("gives custom fur without a readable coat the fallback fur", () => {
		assert.equal(
			normalizeCats([{ ...whole, fur: "custom" }])[0]?.fur,
			"tabby-orange",
		);
		assert.equal(
			normalizeCats([{ ...whole, fur: "custom", coat: COAT }])[0]?.fur,
			"custom",
		);
	});
	it("clamps an exact size", () =>
		assert.deepEqual(
			[4, 64.4, 999].map(
				(size) => normalizeCats([{ ...whole, size }])[0]?.size,
			),
			[16, 64, 128],
		));
	it("repairs ids and names the same way on every read, clashing with none", () => {
		const raw = [
			{ ...whole },
			{ ...whole },
			{ id: "cat-1", name: CAT_NAMES[0] },
			{},
		];
		const cats = normalizeCats(raw);
		assert.deepEqual(cats, normalizeCats(raw));
		assert.equal(cats[0]?.id, "x1", "the first of two keeps the id");
		assert.equal(cats[2]?.id, "cat-1", "a good id is not taken by a repair");
		assert.equal(new Set(cats.map((c) => c.id)).size, 4);
		assert.equal(cats[3]?.name, CAT_NAMES[1]);
	});
});

describe("convertLegacyCats", () => {
	it("turns untouched settings into the three cats of today, with names", () => {
		const cats = convertLegacyCats({});
		assert.deepEqual(
			cats.map((c) => c.fur),
			["black", "calico", "grey-tabby"],
		);
		assert.deepEqual(
			cats.map((c) => c.name),
			CAT_NAMES.slice(0, 3),
		);
		assert.deepEqual(
			cats.map((c) => c.id),
			["cat-1", "cat-2", "cat-3"],
		);
		assert.ok(cats.every((c) => c.size === "normal"));
	});
	it("freezes Auto fur at the cat's turn, also past the sixth", () => {
		const furs = convertLegacyCats({ "cat-count": 8 }).map((c) => c.fur);
		assert.deepEqual(furs, [...FURS, FURS[0], FURS[1]]);
	});
	it("keeps what each cat has and drops leftovers beyond the count", () => {
		const cats = convertLegacyCats({
			"cat-count": 2,
			"cat-names": [" Bean ", "", "Gone"],
			"cat-palettes": ["custom", "siamese"],
			"cat-coats": [COAT, COAT],
			"cat-tails": ["", "long"],
			"cat-accessories": ["bow #00ff00"],
			"cat-sizes": [0, 72],
		});
		assert.deepEqual(cats, [
			{
				id: "cat-1",
				name: "Bean",
				fur: "custom",
				coat: COAT,
				tail: "",
				accessory: "bow #00ff00",
				size: "normal",
				temperament: "easygoing",
			},
			{
				id: "cat-2",
				name: CAT_NAMES[0],
				fur: "siamese",
				coat: COAT,
				tail: "long",
				accessory: "",
				size: 72,
				temperament: "easygoing",
			},
		]);
	});
	it("gives an unreadable custom coat or unknown fur the cat's turn", () => {
		const cats = convertLegacyCats({
			"cat-count": 2,
			"cat-palettes": ["custom", "gone"],
			"cat-coats": ["junk"],
		});
		assert.deepEqual(
			cats.map((c) => c.fur),
			[FURS[0], FURS[1]],
		);
	});
	it("never hands out a name a later cat already has", () => {
		const cats = convertLegacyCats({
			"cat-count": 2,
			"cat-names": ["", CAT_NAMES[0]],
		});
		assert.deepEqual(
			cats.map((c) => c.name),
			[CAT_NAMES[1], CAT_NAMES[0]],
		);
	});
	it("keeps a name longer than 24 characters", () => {
		const name = "x".repeat(40);
		assert.equal(convertLegacyCats({ "cat-names": [name] })[0]?.name, name);
	});
});

describe("readCats", () => {
	it("converts only when there is no usable cat", () => {
		assert.deepEqual(readCats({ cats: [whole], "cat-count": 5 }), {
			cats: [whole],
			converted: false,
		});
		const read = readCats({ cats: [null], "cat-count": 5 });
		assert.equal(read.converted, true);
		assert.equal(read.cats.length, 5);
		assert.deepEqual(
			readCats({ "cat-count": 5 }),
			read,
			"twice gives the same cats",
		);
	});
});

it("stores any name as typed", () => {
	const cat = { ...whole, name: 'Tom & "Jerry" <b>🐈' };
	assert.deepEqual(normalizeCats(decodeCats(encodeCats([cat]))), [cat]);
	assert.deepEqual(decodeCats(["{oops"]), [null]);
});

it("starts a custom size close to the size the cat had", () => {
	assert.deepEqual(
		(["small", "normal", "large", 72] as const).map((s) => customSize(s)),
		[36, 48, 62, 72],
	);
});

it("works out sizes from the dock's icons", () => {
	assert.deepEqual(
		(["small", "normal", "large", 72] as const).map((s) => sizeInPixels(s, 40)),
		[30, 40, 52, 72],
	);
	assert.deepEqual(
		[sizeInPixels("small", 20), sizeInPixels("large", 120)],
		[16, 128],
	);
});

it("has enough names", () => {
	assert.ok(new Set(CAT_NAMES).size >= 40);
	assert.ok(CAT_NAMES.every((n) => n.length <= NAME_MAX));
});
