import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { CAT_NAMES, type CatRecord } from "../../../src/core/cats.ts";
import { defaultSettings } from "../../../src/core/config.ts";
import {
	ConfigStore,
	changedKeys,
} from "../../../src/platform/win32/config.ts";
import { makeCats } from "../../support/core/harness.ts";

describe("ConfigStore", () => {
	let dir: string;

	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), "taskbar-cats-test-"));
	});
	afterEach(() => {
		rmSync(dir, { recursive: true, force: true });
	});

	it("starts from the defaults when there is no file", () => {
		const store = new ConfigStore(dir);
		assert.deepEqual(store.settings, defaultSettings());
	});

	it("saves the converted cats at once, with the rest of the settings", () => {
		writeFileSync(
			join(dir, "settings.json"),
			JSON.stringify({
				"cat-count": 2,
				"cat-names": ["Bean"],
				"bed-count": 2,
			}),
		);
		new ConfigStore(dir);
		const raw = JSON.parse(readFileSync(join(dir, "settings.json"), "utf8"));
		assert.deepEqual(
			raw.cats.map((c: CatRecord) => c.name),
			["Bean", CAT_NAMES[0]],
		);
		assert.equal(raw["bed-count"], 2);
		assert.equal("cat-count" in raw, false, "the old keys are gone");
	});

	it("saves the first cats of a new install", () => {
		// So they stay who they are, whatever a later version would call them.
		new ConfigStore(dir);
		const raw = JSON.parse(readFileSync(join(dir, "settings.json"), "utf8"));
		assert.equal(raw.cats.length, 3);
	});

	it("tells a new install from settings an older version saved", () => {
		const kinds = () =>
			new ConfigStore(dir).settings.cats.map((c) => c.temperament);
		assert.deepEqual(kinds(), ["playful", "lazy", "hunter"]);
		assert.deepEqual(kinds(), ["playful", "lazy", "hunter"], "once saved");
		// Older versions wrote every setting out, default or not.
		writeFileSync(
			join(dir, "settings.json"),
			JSON.stringify({ "cat-count": 3, "max-speed": 160 }),
		);
		assert.deepEqual(kinds(), ["easygoing", "easygoing", "easygoing"]);
	});

	it("leaves a file it cannot read alone until something changes", () => {
		for (const text of ["{ not json", '"just a string"']) {
			writeFileSync(join(dir, "settings.json"), text);
			new ConfigStore(dir);
			assert.equal(readFileSync(join(dir, "settings.json"), "utf8"), text);
		}
	});

	it("persists an update and reads it back in a new store", () => {
		const store = new ConfigStore(dir);
		store.update({ beds: 6 });
		assert.equal(new ConfigStore(dir).settings.beds, 6);
	});

	it("writes the file keyed the way the GSettings schema is", () => {
		// So a Windows settings.json and a gsettings dump read the same.
		const store = new ConfigStore(dir);
		store.update({ beds: 5, scratchIcons: false });
		const raw = JSON.parse(
			readFileSync(join(dir, "settings.json"), "utf8"),
		) as Record<string, unknown>;
		assert.equal(raw["bed-count"], 5);
		assert.equal(raw["scratch-icons"], false);
	});

	it("persists the furniture positions, keyed as the schema is", () => {
		const store = new ConfigStore(dir);
		store.update({ bedPositions: [10, -1, 250] });
		const raw = JSON.parse(
			readFileSync(join(dir, "settings.json"), "utf8"),
		) as Record<string, unknown>;
		assert.deepEqual(raw["bed-positions"], [10, -1, 100], "clamped on the way");
		assert.deepEqual(new ConfigStore(dir).settings.bedPositions, [10, -1, 100]);
	});

	it("persists the cats and the hotkey, keyed as the schema is", () => {
		const store = new ConfigStore(dir);
		store.update({
			cats: makeCats(2, [{ name: "Tofu" }, { size: 500 }]),
			toggleHotkey: ["<Alt><Control>x"],
		});
		const raw = JSON.parse(
			readFileSync(join(dir, "settings.json"), "utf8"),
		) as Record<string, unknown>;
		assert.deepEqual(
			raw.cats,
			makeCats(2, [{ name: "Tofu" }, { size: 128 }]),
			"clamped on the way",
		);
		assert.deepEqual(
			raw["toggle-hotkey"],
			["<Control><Alt>x"],
			"canonical form",
		);
		assert.deepEqual(new ConfigStore(dir).settings.toggleHotkey, [
			"<Control><Alt>x",
		]);
	});

	it("clamps what it stores, not just what it serves", () => {
		const store = new ConfigStore(dir);
		store.update({ beds: 100000 });
		assert.equal(store.settings.beds, 8);
		const raw = JSON.parse(readFileSync(join(dir, "settings.json"), "utf8"));
		assert.equal(raw["bed-count"], 8);
	});

	it("reports which keys changed and ignores a no-op update", () => {
		const store = new ConfigStore(dir);
		assert.deepEqual(store.update({ beds: 4 }), ["beds"]);
		assert.deepEqual(store.update({ beds: 4 }), [], "no-op should be quiet");
	});

	it("notifies listeners only on a real change", () => {
		const store = new ConfigStore(dir);
		const seen: string[][] = [];
		store.onChange((_settings, changed) => seen.push(changed));

		store.update({ beds: 2 });
		store.update({ beds: 2 });
		store.update({ cats: makeCats(1) });

		assert.deepEqual(seen, [["beds"], ["cats"]]);
	});

	it("falls back to the defaults on an unreadable file", () => {
		// A hand-edited file with a stray comma must not stop the app starting.
		writeFileSync(join(dir, "settings.json"), "{ not json");
		const store = new ConfigStore(dir);
		assert.deepEqual(store.settings, defaultSettings());
	});

	it("survives a file holding the wrong shape entirely", () => {
		writeFileSync(join(dir, "settings.json"), '"just a string"');
		assert.deepEqual(new ConfigStore(dir).settings, defaultSettings());
	});

	it("keeps the old file if a write fails", () => {
		const store = new ConfigStore(dir);
		store.update({ beds: 7 });
		const before = readFileSync(join(dir, "settings.json"), "utf8");

		// Make the directory unwritable by pointing the store at a path that
		// cannot exist, then confirm the original is untouched.
		const broken = new ConfigStore(join(dir, "settings.json", "nested"));
		broken.update({ beds: 2 });

		assert.equal(readFileSync(join(dir, "settings.json"), "utf8"), before);
	});
});

describe("changedKeys", () => {
	it("sees a change inside a cat, and nothing in an equal copy", () => {
		const a = defaultSettings();
		const b = structuredClone(a);
		assert.deepEqual(changedKeys(a, b), []);
		const [cat] = b.cats;
		assert.ok(cat);
		cat.tail = "long";
		assert.deepEqual(changedKeys(a, b), ["cats"]);
	});

	it("compares lists by contents, not identity", () => {
		const a = { ...defaultSettings(), bedPositions: [10, 20] };
		const b = { ...defaultSettings(), bedPositions: [10, 20] };
		assert.deepEqual(changedKeys(a, b), []);

		const c = { ...defaultSettings(), bedPositions: [20, 10] };
		assert.deepEqual(changedKeys(a, c), ["bedPositions"], "order is a change");

		const d = { ...defaultSettings(), bedPositions: [10] };
		assert.deepEqual(changedKeys(a, d), ["bedPositions"]);
	});

	it("finds every differing key", () => {
		const a = defaultSettings();
		const b = { ...a, beds: 8, fps: 30 };
		assert.deepEqual(changedKeys(a, b).sort(), ["beds", "fps"]);
	});
});
