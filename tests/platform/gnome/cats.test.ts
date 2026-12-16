import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CAT_NAMES } from "../../../src/core/cats.ts";
import {
	loadCats,
	loadFollowPointer,
	saveCats,
} from "../../../src/platform/gnome/cats.ts";
import { Settings } from "../../support/gnome/stubs/Gio.ts";

describe("cats in GSettings", () => {
	it("converts once and saves, leaving the old keys alone", () => {
		const settings = new Settings({
			cats: [],
			"cat-count": 2,
			"cat-names": ["Bean"],
		});
		const cats = loadCats(settings as never);
		assert.deepEqual(
			cats.map((c) => c.name),
			["Bean", CAT_NAMES[0]],
		);
		assert.equal(settings.values["cat-count"], 2);
		assert.deepEqual(settings.values["cat-names"], ["Bean"]);
		const saved = settings.values.cats;
		assert.deepEqual(loadCats(settings as never), cats);
		assert.equal(settings.values.cats, saved, "not written again");
	});

	it("starts a new install off with three characters, and keeps them", () => {
		const settings = new Settings({});
		const cats = loadCats(settings as never);
		const characters = ["playful", "lazy", "hunter"];
		assert.deepEqual(
			cats.map((c) => c.temperament),
			characters,
		);
		assert.deepEqual(loadCats(settings as never), cats);
		// Converted by the other program at the same moment: the same cats.
		assert.deepEqual(loadCats(new Settings({}) as never), cats);
	});

	it("leaves the cats of someone who changed anything easygoing", () => {
		const settings = new Settings({ "bed-count": 2 });
		assert.deepEqual(
			loadCats(settings as never).map((c) => c.temperament),
			["easygoing", "easygoing", "easygoing"],
		);
	});

	it("does not take arranging the furniture for a changed setting", () => {
		const settings = new Settings({ "arrange-mode": false });
		assert.equal(loadCats(settings as never)[0]?.temperament, "playful");
	});

	it("does not write back cats it only repaired", () => {
		const stored = ['{"name":"Bean"}', "{oops"];
		const settings = new Settings({ cats: stored });
		assert.deepEqual(
			loadCats(settings as never).map((c) => c.name),
			["Bean"],
		);
		assert.equal(settings.values.cats, stored);
	});

	it("reads back what it saved", () => {
		const settings = new Settings({ cats: [], "cat-count": 1 });
		const [cat] = loadCats(settings as never);
		assert.ok(cat);
		const next = [{ ...cat, name: 'Tom & "Jerry"', tail: "long" }];
		saveCats(settings as never, next);
		assert.deepEqual(loadCats(settings as never), next);
	});
});

describe("follow-pointer in GSettings", () => {
	it("is switched off once for those who had no attraction", () => {
		const settings = new Settings({ "mouse-attraction": 0 });
		loadFollowPointer(settings as never);
		assert.equal(settings.values["follow-pointer"], false);
		settings.set_boolean("follow-pointer", true);
		loadFollowPointer(settings as never);
		assert.equal(settings.values["follow-pointer"], true, "the user's now");
	});

	it("is not written for anyone else", () => {
		for (const values of [{}, { "mouse-attraction": 40 }]) {
			const settings = new Settings({ ...values });
			loadFollowPointer(settings as never);
			assert.equal("follow-pointer" in settings.values, false);
		}
	});
});
