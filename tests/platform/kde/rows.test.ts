import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
	AUTO_POSITION,
	BOOL_SETTINGS,
	defaultSettings,
	INT_SETTINGS,
	type Settings,
} from "../../../src/core/config.ts";
import type { Season } from "../../../src/core/season.ts";
import {
	keyOf,
	patchFor,
	type Row,
	sectionsOf,
	updateKeys,
	valueIn,
} from "../../../src/platform/kde/rows.ts";
import { makeSettings } from "../../support/core/harness.ts";

function rowsOf(
	settings: Settings = makeSettings(),
	season: Season | null = null,
): Row[] {
	return sectionsOf(settings, season).flatMap(({ rows }) => rows);
}

function rowFor(setting: string, rows = rowsOf()): Row {
	const row = rows.find((it) => "setting" in it && it.setting === setting);
	assert.ok(row, `there is no row for ${setting}`);
	return row;
}

const everything = makeSettings({ beds: 2, scratchers: 1, bowls: 1 });

describe("sectionsOf", () => {
	it("has the sections of the Windows window, in its order", () => {
		assert.deepEqual(
			sectionsOf(makeSettings(), null).map(({ title }) => title),
			["Seasons", "Behaviour", "Mischief", "Furniture and toys", "Technical"],
		);
	});

	it("has the rows of the Windows window, in its order", () => {
		const sections = sectionsOf(everything, "christmas");
		assert.deepEqual(
			sections.map(({ rows }) => rows.map(({ label }) => label.title)),
			[
				["Season", "Christmas", "Santa hats", "Snow"],
				[
					"Cats follow the pointer",
					"Cats play together",
					"Show names on hover",
					"Hide or show the cats",
				],
				["Claw at panel icons", "Shake the icon being clawed"],
				[
					"Cat beds",
					"Scratching posts",
					"Food bowls",
					"Mouse visits",
					"Place the furniture",
					"Bed positions",
					"Bed 1",
					"Bed 2",
					"Post positions",
					"Post 1",
					"Bowl positions",
					"Bowl 1",
				],
				["Animation frame rate"],
			],
		);
	});

	it("has one row for every number and switch", () => {
		const seasonal = {
			christmas: ["christmasHats", "christmasSnow"],
			"new-year": ["newYearHats", "newYearConfetti"],
		};
		for (const season of [null, "christmas", "new-year"] as const) {
			const own: string[] = season ? seasonal[season] : [];
			const others = Object.values(seasonal)
				.flat()
				.filter((setting) => !own.includes(setting));
			const expected = [
				...Object.keys(INT_SETTINGS),
				...Object.keys(BOOL_SETTINGS),
			].filter((setting) => !others.includes(setting));
			const found = rowsOf(makeSettings(), season).flatMap((row) =>
				row.kind === "slider" || row.kind === "switch" ? [row.setting] : [],
			);
			assert.deepEqual(found.sort(), expected.sort());
		}
	});

	it("calls the bar a panel everywhere", () => {
		for (const season of ["christmas", "new-year"] as const)
			assert.doesNotMatch(
				JSON.stringify(sectionsOf(everything, season)),
				/taskbar/i,
			);
	});

	it("says whose the hide shortcut is and where to change it", () => {
		const note = rowsOf().find(({ kind }) => kind === "note");
		assert.deepEqual(note?.label, {
			title: "Hide or show the cats",
			hint: "Ctrl+Alt+C unless you changed it, in System Settings > Keyboard > Shortcuts",
		});
	});

	it("has no position, and no heading for any, without furniture", () => {
		const kinds = rowsOf().map(({ kind }) => kind);
		assert.ok(!kinds.includes("position"));
		assert.ok(!kinds.includes("heading"));
	});

	it("gives every row a key of its own within its section", () => {
		for (const { title, rows } of sectionsOf(everything, "new-year"))
			assert.equal(new Set(rows.map(keyOf)).size, rows.length, title);
	});
});

describe("a row's value", () => {
	it("is what the settings say", () => {
		const settings = makeSettings({
			fps: 20,
			social: false,
			season: "off",
			beds: 2,
			bedPositions: [30],
		});
		const rows = rowsOf(settings);
		assert.equal(valueIn(settings, rowFor("fps", rows)), 20);
		assert.equal(valueIn(settings, rowFor("social", rows)), false);
		const season = rows.find(({ kind }) => kind === "season");
		assert.equal(valueIn(settings, season), "off");
		const positions = rows.filter(({ kind }) => kind === "position");
		assert.deepEqual(
			positions.map((row) => valueIn(settings, row)),
			[30, AUTO_POSITION],
		);
	});

	it("changes only its own setting", () => {
		const settings = makeSettings({ bowls: 3, bowlPositions: [10] });
		const rows = rowsOf(settings);
		const third = rows.filter(({ kind }) => kind === "position")[2];
		assert.deepEqual(patchFor(settings, third, 70), {
			bowlPositions: [10, AUTO_POSITION, 70],
		});
		assert.deepEqual(patchFor(settings, rowFor("fps", rows), 9.6), {
			fps: 10,
		});
		assert.deepEqual(patchFor(settings, rowFor("social", rows), false), {
			social: false,
		});
	});

	const settings = makeSettings({ beds: 1, bedPositions: [30] });
	const rows = rowsOf(settings);
	const bed = rows.find(({ kind }) => kind === "position") as Row;
	const season = rows.find(({ kind }) => kind === "season") as Row;

	it("is something harmless for a row that is gone or no row at all", () => {
		const none = { ...settings, beds: 0 };
		assert.equal(valueIn(none, bed), AUTO_POSITION);
		assert.equal(patchFor(none, bed, 50), null);
		for (const row of [undefined, null, {}, { kind: "position" }, "junk"]) {
			assert.equal(valueIn(settings, row as Row), "");
			assert.equal(patchFor(settings, row as Row, 1), null);
		}
		const unknown = { ...rowFor("fps"), setting: "toString" } as Row;
		assert.equal(valueIn(settings, unknown), "");
		assert.equal(patchFor(settings, unknown, 1), null);
	});

	for (const [what, row, value] of [
		["no number for a number", rowFor("fps"), Number.NaN],
		["a text for a number", rowFor("fps"), "12"],
		["a number for a switch", rowFor("social"), 0],
		["a season there is not", season, "easter"],
		["no number for a position", bed, Number.NaN],
		["a switch that is disabled", rowFor("wiggleIcons"), false],
		["a row without a value", rows.find((r) => r.kind === "note"), 1],
	] as const)
		it(`cannot be set to ${what}`, () => {
			assert.equal(patchFor(settings, row, value), null);
		});

	it("starts as the default", () => {
		const fresh = defaultSettings();
		for (const [setting, spec] of Object.entries(INT_SETTINGS))
			assert.equal(valueIn(fresh, rowFor(setting)), spec.default);
	});
});

describe("updateKeys", () => {
	/** A QML ListModel, as far as it is used, that notes what happens to it. */
	function listOf(...keys: string[]) {
		const items = keys.map((key) => ({ key }));
		const done: string[] = [];
		return {
			items,
			done,
			get count() {
				return items.length;
			},
			get: (at: number) => items[at] as { key: string },
			insert(at: number, item: { key: string }) {
				items.splice(at, 0, item);
				done.push(`+${item.key}`);
			},
			remove(at: number) {
				done.push(`-${items.splice(at, 1)[0]?.key}`);
			},
		};
	}

	for (const [from, to, changes] of [
		["", "abc", "+a+b+c"],
		["abc", "abc", ""],
		["abc", "axbyc", "+x+y"],
		["axbyc", "abc", "-y-x"],
		["abc", "", "-c-b-a"],
		["abc", "acd", "-b+d"],
	] as const)
		it(`turns "${from}" into "${to}" and leaves the rest alone`, () => {
			const list = listOf(...from);
			updateKeys(list, [...to]);
			assert.equal(list.items.map(({ key }) => key).join(""), to);
			assert.equal(list.done.join(""), changes);
		});

	it("also puts what stays in another order", () => {
		const list = listOf(..."abc");
		updateKeys(list, [..."cab"]);
		assert.equal(list.items.map(({ key }) => key).join(""), "cab");
	});
});
