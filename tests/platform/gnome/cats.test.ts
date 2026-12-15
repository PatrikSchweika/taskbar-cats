import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CAT_NAMES } from "../../../src/core/cats.ts";
import { loadCats, saveCats } from "../../../src/platform/gnome/cats.ts";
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
