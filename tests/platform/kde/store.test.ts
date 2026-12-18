import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
	AUTO_POSITION,
	defaultSettings,
	normalizeSettings,
	type Settings,
	toStorage,
} from "../../../src/core/config.ts";
import type { IconRect } from "../../../src/core/types.ts";
import { ButtonStore, SettingsStore } from "../../../src/platform/kde/store.ts";
import { makeCats } from "../../support/core/harness.ts";

const NAME = 'Žofie "😺" \\ 1';

interface Opened {
	store: SettingsStore;
	written: string[];
	logged: string[];
}

function open(text: string): Opened {
	const written: string[] = [];
	const logged: string[] = [];
	const store = new SettingsStore(
		text,
		(saved) => written.push(saved),
		(line) => logged.push(line),
	);
	return { store, written, logged };
}

/** Settings as they are stored, so that nothing has to be converted. */
function storedText(patch: Partial<Settings> = {}): string {
	return JSON.stringify(
		toStorage({ ...defaultSettings(), cats: makeCats(2), ...patch }),
	);
}

describe("SettingsStore", () => {
	it("starts with three cats, stored at once so that they stay who they are", () => {
		const { store, written, logged } = open("");
		assert.deepEqual(store.settings, defaultSettings());
		assert.equal(written.length, 1);
		assert.deepEqual(logged, []);

		const again = open(written[0] ?? "");
		assert.deepEqual(again.store.settings, store.settings);
		assert.deepEqual(again.written, [], "stored already");
	});

	it("uses what is stored, and does not store it again", () => {
		const { store, written } = open(storedText({ beds: 3 }));
		assert.equal(store.settings.beds, 3);
		assert.equal(store.settings.cats.length, 2);
		assert.deepEqual(written, []);
	});

	it("keeps the cats of an older version's settings", () => {
		const { store, written } = open(
			JSON.stringify({ "cat-count": 2, "cat-names": ["Bean"] }),
		);
		assert.equal(store.settings.cats[0]?.name, "Bean");
		assert.equal(written.length, 1);
	});

	// The last two are no texts: what Qt makes of one with a comma in it that has
	// no quotes, and what main.qml passes when the file holds something else.
	for (const text of ["{oops", "[]", "5", "null", ["{oops", "a"], null])
		it(`leaves ${JSON.stringify(text)} alone until something changes`, () => {
			const { store, written, logged } = open(text as string);
			assert.deepEqual(store.settings, defaultSettings());
			assert.equal(store.unreadable, true);
			assert.equal(logged.length, 1);
			assert.equal(store.update({ beds: 0 }), false);
			assert.deepEqual(written, []);

			assert.equal(store.update({ beds: 2 }), true);
			assert.equal(store.unreadable, false);
			assert.equal(written.length, 1);
			assert.deepEqual(open(written[0] ?? "").store.settings, {
				...defaultSettings(),
				beds: 2,
			});
		});

	// None of these holds a cat, though there is something to lose.
	for (const cats of [['{"name":"Bean"}'], { name: "Bean" }, "junk", null])
		it(`leaves cats that are ${JSON.stringify(cats)} alone until something changes`, () => {
			const text = JSON.stringify({ cats, "bed-count": 3, later: 1 });
			const { store, written, logged } = open(text);
			assert.deepEqual(store.settings, { ...defaultSettings(), beds: 3 });
			assert.equal(store.unreadable, true);
			assert.equal(logged.length, 1);
			assert.deepEqual(written, []);

			assert.equal(store.update({ bowls: 1 }), true);
			assert.equal(store.unreadable, false);
			const stored = JSON.parse(written[0] ?? "");
			assert.deepEqual(stored.cats, defaultSettings().cats);
			assert.equal(stored["bed-count"], 3);
			assert.equal(stored.later, 1);
		});

	it("takes an empty list of cats for a new start", () => {
		const { store, written, logged } = open('{"cats":[]}');
		assert.deepEqual(store.settings, defaultSettings());
		assert.equal(store.unreadable, false);
		assert.equal(written.length, 1);
		assert.deepEqual(logged, []);
	});

	it("keeps what it does not know, such as a newer version's settings", () => {
		const later = { "nap-music": ["purr", { loud: true }] };
		const { store, written } = open(
			JSON.stringify({ ...JSON.parse(storedText()), ...later }),
		);
		store.update({ beds: 1 });
		store.update({ beds: 2 });
		assert.equal(written.length, 2);
		for (const [i, text] of written.entries()) {
			const stored = JSON.parse(text);
			assert.deepEqual(stored["nap-music"], later["nap-music"]);
			assert.equal(stored["bed-count"], i + 1);
		}
	});

	it("drops an older version's cats once they are converted", () => {
		const { store, written } = open(
			JSON.stringify({ "cat-count": 1, "cat-names": ["Bean"], later: 1 }),
		);
		store.update({ beds: 1 });
		assert.equal(written.length, 2);
		for (const text of written) {
			const stored = JSON.parse(text);
			assert.equal(stored.cats[0].name, "Bean");
			assert.equal(stored.later, 1);
			const old = Object.keys(stored).filter((key) => key.startsWith("cat-"));
			assert.deepEqual(old, []);
		}
	});

	it("stores a change and tells everyone", () => {
		const { store, written } = open(storedText());
		const told: Settings[] = [];
		store.onChange((settings) => told.push(settings));
		store.onChange((settings) => told.push(settings));
		assert.equal(store.update({ beds: 4, nameTags: false }), true);
		assert.equal(store.settings.beds, 4);
		assert.equal(written.length, 1);
		assert.deepEqual(told, [store.settings, store.settings]);
	});

	it("does nothing when nothing is new", () => {
		const { store, written } = open(storedText({ beds: 4 }));
		store.onChange(() => assert.fail("told of nothing"));
		assert.equal(store.update({}), false);
		assert.equal(store.update({ beds: 4 }), false);
		assert.equal(store.update({ cats: makeCats(2) }), false);
		assert.deepEqual(written, []);
	});

	it("clamps what is out of range", () => {
		const { store, written } = open(storedText());
		store.update({ beds: 1000, fps: -5, bedPositions: [250, -7] });
		assert.equal(store.settings.beds, 8);
		assert.equal(store.settings.fps, 4);
		assert.deepEqual(store.settings.bedPositions, [100, AUTO_POSITION]);
		assert.deepEqual(open(written[0] ?? "").store.settings, store.settings);
		assert.equal(store.update({ beds: 99 }), false, "still 8");
	});

	it("keeps the hotkey, which KDE does not use", () => {
		const { store, written } = open(storedText({ toggleHotkey: ["<Super>k"] }));
		store.update({ beds: 1 });
		assert.deepEqual(JSON.parse(written[0] ?? "")["toggle-hotkey"], [
			"<Super>k",
		]);
	});

	it("reads back what it wrote, whatever a cat is called", () => {
		const { store, written } = open(storedText());
		store.update({ cats: makeCats(2, [{ name: NAME }]) });
		const again = open(written[0] ?? "").store.settings;
		assert.equal(again.cats[0]?.name, NAME);
		assert.deepEqual(again, store.settings);
		assert.deepEqual(again, normalizeSettings(JSON.parse(written[0] ?? "")));
	});

	it("goes on without saving when it cannot", () => {
		const logged: string[] = [];
		const store = new SettingsStore(
			"",
			() => {
				throw new Error("disk full");
			},
			(line) => logged.push(line),
		);
		let told = 0;
		store.onChange(() => told++);
		assert.equal(store.update({ beds: 2 }), true);
		assert.equal(store.settings.beds, 2);
		assert.equal(told, 1);
		assert.equal(logged.length, 2);
		assert.match(logged.join(), /disk full/);
	});

	describe("while held", () => {
		it("applies every change at once and stores the last one after", () => {
			const { store, written } = open(storedText());
			const told: number[] = [];
			store.onChange(({ fps }) => told.push(fps));
			store.hold();
			for (const fps of [13, 14, 15]) store.update({ fps });
			assert.deepEqual(told, [13, 14, 15]);
			assert.equal(store.settings.fps, 15);
			assert.deepEqual(written, []);

			store.release();
			assert.equal(written.length, 1);
			assert.equal(open(written[0] ?? "").store.settings.fps, 15);
			store.update({ fps: 16 });
			assert.equal(written.length, 2, "stored at once again");
		});

		it("stores nothing when nothing changed, however often it is let go", () => {
			const { store, written } = open(storedText());
			store.hold();
			store.release();
			store.release();
			assert.deepEqual(written, []);
		});

		it("is not over for good after being held twice", () => {
			const { store, written } = open(storedText());
			store.hold();
			store.hold();
			store.update({ fps: 20 });
			store.release();
			assert.equal(written.length, 1);
		});

		it("leaves a file it could not read to the user until it is let go", () => {
			const { store, written } = open("{oops");
			store.hold();
			store.update({ fps: 20 });
			assert.equal(store.unreadable, true);
			store.release();
			assert.equal(store.unreadable, false);
			assert.equal(written.length, 1);
		});
	});
});

describe("ButtonStore", () => {
	const SAVED = { size: 46, min: 400, max: 700, screenWidth: 1280 };

	function buttons(text = "") {
		const written: string[] = [];
		const store = new ButtonStore(
			text,
			(saved) => written.push(saved),
			() => {},
		);
		return { store, written };
	}

	const row = (min: number, count = 1): IconRect[] =>
		Array.from({ length: count }, (_, i) => ({
			x: min + i * 50,
			y: 190,
			w: 46,
			h: 46,
			handle: i,
			logicalSize: 46,
		}));

	/** A tick: what is there, and where the time for it has come, storing it. */
	function tick(store: ButtonStore, now: number, icons = row(100), w = 1280) {
		store.see(icons, 46, w, now);
		store.save(now);
	}

	it("knows the stored ones, and their place only on as wide a screen", () => {
		const { store, written } = buttons(JSON.stringify(SAVED));
		assert.deepEqual(store.on(1280), {
			size: 46,
			span: { min: 400, max: 700 },
		});
		assert.deepEqual(store.on(1920), { size: 46, span: null });
		assert.deepEqual(written, []);
	});

	for (const [what, text] of Object.entries({
		nothing: "",
		"no JSON": "{oops",
		"a list": "[]",
		"a number": "5",
		null: "null",
		"no size": JSON.stringify({ ...SAVED, size: undefined }),
		"a size of 0": JSON.stringify({ ...SAVED, size: 0 }),
		"a size below 0": JSON.stringify({ ...SAVED, size: -46 }),
		"a size that is text": JSON.stringify({ ...SAVED, size: "46" }),
		"an endless size": '{"size":1e999,"min":1,"max":2,"screenWidth":1280}',
	}))
		it(`knows none from ${what}`, () => {
			assert.equal(buttons(text).store.on(1280), null);
		});

	for (const [what, text] of Object.entries({
		"no end": JSON.stringify({ ...SAVED, max: undefined }),
		"a start that is text": JSON.stringify({ ...SAVED, min: "400" }),
		"an endless end": '{"size":46,"min":1,"max":1e999,"screenWidth":1280}',
		"its ends swapped": JSON.stringify({ ...SAVED, min: 700, max: 400 }),
		"no length": JSON.stringify({ ...SAVED, min: 700 }),
		"no screen": JSON.stringify({ ...SAVED, screenWidth: undefined }),
	}))
		it(`knows only the size from a stretch with ${what}`, () => {
			assert.deepEqual(buttons(text).store.on(1280), { size: 46, span: null });
		});

	for (const [what, min, max, span] of [
		["past the right edge", 2000, 3000, null],
		["far past it", 1e300, 1e301, null],
		["past the left edge", -300, -100, null],
		["that only touches the edge", 1280, 1400, null],
		["partly past the right edge", 1000, 3000, { min: 1000, max: 1280 }],
		["wider than the screen", -50, 1300, { min: 0, max: 1280 }],
	] as const)
		it(`keeps a stretch ${what} to the screen`, () => {
			const { store } = buttons(JSON.stringify({ ...SAVED, min, max }));
			assert.deepEqual(store.on(1280), { size: 46, span });
		});

	it("remembers the ones it saw last, at once", () => {
		const { store } = buttons(JSON.stringify(SAVED));
		store.see(row(100, 2), 32, 1280, 0);
		store.see([], 32, 1280, 33);
		assert.deepEqual(store.on(1280), {
			size: 32,
			span: { min: 100, max: 196 },
		});
	});

	it("stores them once they have been the same for five seconds", () => {
		const { store, written } = buttons();
		for (let now = 0; now < 5000; now += 100) tick(store, now);
		assert.deepEqual(written, []);
		for (let now = 5000; now < 20_000; now += 100) tick(store, now);
		assert.deepEqual(
			written.map((text) => JSON.parse(text)),
			[{ size: 46, min: 100, max: 146, screenWidth: 1280 }],
		);
	});

	it("waits again after every change, and after they were gone", () => {
		const { store, written } = buttons();
		for (let now = 0; now < 60_000; now += 1000) {
			// Opening and closing apps, with none at all now and then.
			const count = ((now / 4000) % 3) | 0;
			tick(store, now, row(100, count));
		}
		assert.deepEqual(written, []);
	});

	it("does not store again what is stored", () => {
		const { store, written } = buttons(
			JSON.stringify({ size: 46, min: 100, max: 146, screenWidth: 1280 }),
		);
		for (let now = 0; now < 20_000; now += 1000) tick(store, now);
		assert.deepEqual(written, []);
		for (let now = 20_000; now < 40_000; now += 1000)
			tick(store, now, row(100), 1920);
		assert.equal(written.length, 1, "the same place on another screen");
	});

	it("still stores them after the clock was set back", () => {
		const { store, written } = buttons();
		tick(store, 1e12);
		for (let now = 0; now <= 5000; now += 1000) tick(store, now);
		assert.equal(written.length, 1);
	});

	it("does not fail, nor try for ever, when they cannot be stored", () => {
		let tries = 0;
		const logged: string[] = [];
		const store = new ButtonStore(
			"",
			() => {
				tries++;
				throw new Error("disk full");
			},
			(line) => logged.push(line),
		);
		for (let now = 0; now < 20_000; now += 1000) tick(store, now);
		assert.equal(tries, 1);
		assert.match(logged.join(), /disk full/);
	});
});
