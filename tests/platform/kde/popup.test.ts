import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { MAX_CATS } from "../../../src/core/cats.ts";
import { AUTO_POSITION, type Settings } from "../../../src/core/config.ts";
import { UNDO_MS } from "../../../src/core/rehoming.ts";
import type { App } from "../../../src/platform/kde/app.ts";
import type { Row } from "../../../src/platform/kde/rows.ts";
import { makeCats } from "../../support/core/harness.ts";
import {
	A,
	B,
	desktop,
	dress,
	type FakeHost,
	fakeHost,
	makeApp,
	panel,
	run,
	turn,
	watchedArt,
} from "../../support/kde/harness.ts";

const PLAIN = desktop([A], [panel(A)]);

function setup(settings: Record<string, unknown> = {}, over: object = {}) {
	const host = fakeHost(over);
	const app = makeApp(host, { cats: makeCats(3), ...settings });
	run(app, host, PLAIN);
	const { popup } = app;
	return { host, app, popup };
}

function rows({ popup }: App): Row[] {
	return popup.sections.flatMap((section) => section.rows);
}

function rowFor(app: App, setting: string): Row {
	const row = rows(app).find((it) => "setting" in it && it.setting === setting);
	assert.ok(row, `there is no row for ${setting}`);
	return row;
}

function positions(app: App): Row[] {
	return rows(app).filter(({ kind }) => kind === "position");
}

function storedLast(host: FakeHost): Record<string, unknown> {
	return JSON.parse(host.saved.settings.at(-1) ?? "{}");
}

describe("PopupModel", () => {
	describe("the settings", () => {
		it("shows a position for every bed, and stores what is picked", () => {
			const { app, host, popup } = setup({ "bed-count": 2 });
			assert.equal(positions(app).length, 2);
			const [first] = positions(app);
			assert.ok(first);
			assert.equal(popup.value(first), AUTO_POSITION);
			popup.set(first, 30);
			assert.equal(popup.value(first), 30);
			assert.deepEqual(storedLast(host)["bed-positions"], [30]);
			popup.set(first, AUTO_POSITION);
			assert.deepEqual(storedLast(host)["bed-positions"], [AUTO_POSITION]);

			popup.set(rowFor(app, "beds"), 0);
			assert.deepEqual(positions(app), []);
			assert.ok(!rows(app).some(({ kind }) => kind === "heading"));
		});

		it("does not touch a position whose bed is gone", () => {
			const { app, host, popup } = setup({ "bed-count": 2 });
			const second = positions(app)[1] as Row;
			popup.set(rowFor(app, "beds"), 1);
			const { revision } = popup;
			const saves = host.saved.settings.length;
			popup.set(second, 40);
			assert.equal(popup.value(second), AUTO_POSITION);
			assert.equal(popup.revision, revision);
			assert.equal(host.saved.settings.length, saves);
		});

		it("shows the shaking icon as disabled, and never changes it", () => {
			const { app, popup } = setup();
			const row = rowFor(app, "wiggleIcons");
			assert.equal(row.kind === "switch" && row.enabled, false);
			const before = app.store.settings;
			popup.set(row, false);
			assert.equal(app.store.settings, before);
		});

		it("keeps the rows while a value changes, and says that one did", () => {
			const { app, popup } = setup();
			const { sections, revision } = popup;
			popup.set(rowFor(app, "fps"), 20);
			assert.equal(popup.sections, sections);
			assert.ok(popup.revision > revision);

			popup.set(rowFor(app, "beds"), 1);
			assert.notEqual(popup.sections, sections);
		});

		it("shows a season's switches only while it is that season", () => {
			const { app, host, popup } = setup();
			const seasonal = () =>
				rows(app).filter(
					(row) => row.kind === "switch" && /Year|christmas/.test(row.setting),
				).length;
			assert.equal(seasonal(), 0);
			const season = rows(app).find(({ kind }) => kind === "season") as Row;
			popup.set(season, "christmas");
			assert.equal(popup.value(season), "christmas");
			assert.equal(seasonal(), 2);

			// The calendar moves on while the popup is closed.
			popup.set(season, "auto");
			assert.equal(seasonal(), 0);
			const { revision } = popup;
			host.time = Date.UTC(2026, 11, 24, 12);
			popup.opened();
			assert.ok(popup.revision > revision);
			assert.equal(seasonal(), 2);
		});

		it("tells whoever draws it about every change", () => {
			const { app, popup } = setup();
			let told = 0;
			popup.onChange = () => told++;
			popup.set(rowFor(app, "fps"), 20);
			assert.equal(told, 1);
			app.store.update({ fps: 21 });
			assert.equal(told, 2, "also when it did not come from the popup");
		});
	});

	describe("a slider that is held", () => {
		const held = () => {
			const it = setup();
			it.popup.opened();
			it.popup.hold();
			for (const fps of [20, 21, 22]) it.popup.set(rowFor(it.app, "fps"), fps);
			return it;
		};

		it("changes the settings, and stores them once it is let go", () => {
			const { app, host, popup } = held();
			assert.equal(app.store.settings.fps, 22);
			assert.deepEqual(host.saved.settings, []);
			popup.release();
			assert.equal(host.saved.settings.length, 1);
			assert.equal(storedLast(host)["animation-fps"], 22);
		});

		it("is stored when the popup closes", () => {
			const { host, popup } = held();
			popup.closed();
			assert.equal(storedLast(host)["animation-fps"], 22);
		});

		it("is stored when the script is unloaded", () => {
			const { app, host } = held();
			app.destroy();
			assert.equal(storedLast(host)["animation-fps"], 22);
		});
	});

	describe("the cats", () => {
		it("lists who they are", () => {
			const { popup } = setup({
				cats: makeCats(2, [
					{ name: "Miso", fur: "calico", accessory: "bell #c0392b" },
				]),
			});
			const [miso, other] = popup.cats;
			assert.equal(miso?.name, "Miso");
			assert.equal(miso?.about, "Easygoing calico, bell");
			assert.notEqual(miso?.look, other?.look);
			assert.notEqual(miso?.id, other?.id);
		});

		it("takes a new one in, and opens its page", () => {
			const { app, host, popup } = setup();
			popup.adopt();
			assert.equal(popup.cats.length, 4);
			assert.equal(popup.openCat, popup.cats[3]?.id);
			run(app, host, PLAIN);
			assert.equal(app.colony.cats.length, 4);
			assert.equal((storedLast(host).cats as unknown[]).length, 4);
		});

		it("is full with eight, and never empty", () => {
			const { host, popup } = setup({ cats: makeCats(MAX_CATS) });
			assert.equal(popup.canAdopt, false);
			popup.adopt();
			assert.equal(popup.cats.length, MAX_CATS);
			assert.equal(popup.openCat, null);
			for (const { id } of popup.cats) {
				popup.rehome(id);
				host.pass(500);
			}
			assert.equal(popup.cats.length, 1);
			assert.equal(popup.canRehome, false);
		});

		it("rehomes one cat with a double click, not the next one as well", () => {
			const { host, popup } = setup();
			const ids = popup.cats.map(({ id }) => id);
			const rehome = (i: number) => popup.rehome(ids[i] ?? "");
			const left = () => popup.cats.map(({ id }) => ids.indexOf(id));
			rehome(0);
			host.pass(499);
			rehome(1);
			assert.deepEqual(left(), [1, 2]);
			assert.equal(popup.notice, "Cat 1 found a new home.");
			popup.undo();
			assert.deepEqual(left(), [0, 1, 2]);

			host.pass(1);
			rehome(1);
			assert.deepEqual(left(), [0, 2]);
			// A clock that was set back must not keep the cats here.
			host.time -= 60_000;
			rehome(0);
			assert.deepEqual(left(), [2]);
		});

		it("leaves the page of a cat that is rehomed", () => {
			const { popup } = setup();
			const id = popup.cats[1]?.id ?? "";
			popup.open(id);
			popup.rehome(id);
			assert.equal(popup.openCat, null);
			assert.equal(popup.notice, "Cat 2 found a new home.");
		});

		it("can be told to undo for eight seconds, closed or not", () => {
			const { app, host, popup } = setup();
			popup.opened();
			const ids = popup.cats.map(({ id }) => id);
			popup.rehome(ids[0] ?? "");
			popup.closed();
			host.pass(UNDO_MS - 1000);
			popup.opened();
			assert.equal(popup.notice, "Cat 1 found a new home.");
			popup.undo();
			assert.equal(popup.notice, null);
			assert.deepEqual(
				popup.cats.map(({ id }) => id),
				ids,
			);
			assert.equal(app.store.settings.cats.length, 3);
		});

		for (const open of [true, false])
			it(`is gone for good after that, the popup ${open ? "open" : "closed"}`, () => {
				const { host, popup } = setup();
				popup.opened();
				popup.rehome(popup.cats[0]?.id ?? "");
				if (!open) popup.closed();
				const { revision } = popup;
				host.pass(UNDO_MS);
				assert.equal(popup.notice, null);
				assert.ok(popup.revision > revision);
				popup.undo();
				assert.equal(popup.cats.length, 2);
			});

		it("takes the undo away with a new cat", () => {
			const { popup } = setup();
			popup.rehome(popup.cats[0]?.id ?? "");
			popup.adopt();
			assert.equal(popup.notice, null);
		});
	});

	describe("a cat's page", () => {
		it("is still open after the popup was closed", () => {
			const { popup } = setup();
			const id = popup.cats[1]?.id ?? "";
			popup.opened();
			popup.open(id);
			popup.closed();
			popup.opened();
			assert.equal(popup.openCat, id);
			popup.back();
			assert.equal(popup.openCat, null);
		});

		it("is closed once the cat is gone", () => {
			const { app, popup } = setup();
			popup.open(popup.cats[2]?.id ?? "");
			app.store.update({ cats: makeCats(2) });
			assert.equal(popup.openCat, null);
		});

		it("does not open for nobody", () => {
			const { popup } = setup();
			popup.open("nobody");
			assert.equal(popup.openCat, null);
		});
	});

	describe("the previews", () => {
		const recolour = (app: App) => {
			const [first, ...others] = app.store.settings.cats;
			const cats = [{ ...first, fur: "white" }, ...others];
			app.store.update({ cats } as Partial<Settings>);
		};

		it("have a picture once they are made, and go round for ever", async () => {
			const { app, popup } = setup();
			const look = popup.cats[0]?.look ?? "";
			assert.equal(popup.frame(look, 0), "");
			popup.opened();
			assert.equal(app.dressing, true);
			await dress(app);
			const { walk = 0 } = fakeHost().art.manifest.animations;
			const frames = Array.from({ length: walk }, (_, i) =>
				popup.frame(look, i),
			);
			assert.equal(new Set(frames).size, walk);
			for (const frame of frames) assert.match(frame, /^data:image\/svg/);
			assert.equal(popup.frame(look, walk + 1), frames[1]);
		});

		it("have none for a look nobody has, or an odd number", async () => {
			const { app, popup } = setup();
			popup.opened();
			await dress(app);
			const look = popup.cats[0]?.look ?? "";
			assert.equal(popup.frame("no such look", 0), "");
			for (const index of [Number.NaN, -1, 0.5, Infinity])
				assert.equal(popup.frame(look, index), "");
		});

		it("are not made while the popup is closed", async () => {
			const made: string[] = [];
			const { app, host, popup } = setup(
				{},
				{ art: watchedArt((path) => made.push(path)) },
			);
			popup.opened();
			await dress(app);
			popup.closed();
			const all = Object.values(host.art.manifest.animations);
			const frames = all.reduce((sum, n) => sum + n, 0);

			made.length = 0;
			recolour(app);
			run(app, host, PLAIN);
			await dress(app);
			assert.equal(made.length, frames, "one look, for the panel");
			const look = popup.cats[0]?.look ?? "";
			assert.equal(popup.frame(look, 0), "");

			made.length = 0;
			popup.opened();
			await dress(app);
			assert.equal(made.length, host.art.manifest.animations.walk);
			assert.match(popup.frame(look, 0), /^data:/);
		});

		it("drop what is waiting when the popup closes, and start again", async () => {
			const made: string[] = [];
			const { app, host, popup } = setup(
				{},
				{ art: watchedArt((path) => made.push(path)) },
			);
			await dress(app);
			run(app, host, PLAIN);
			popup.opened();
			await turn();
			app.compose();
			await turn();
			popup.closed();
			made.length = 0;
			assert.equal(app.dressing, false);
			await dress(app);
			assert.deepEqual(made, []);

			popup.opened();
			await dress(app);
			for (const { look } of popup.cats)
				assert.match(popup.frame(look, 0), /^data:/);
			assert.deepEqual(host.logged, []);
		});
	});

	describe("where it goes", () => {
		it("is on the panel's screen", () => {
			const { app, host, popup } = setup();
			assert.equal(popup.place?.x, 1280 - 16 - 480);
			run(app, host, desktop([A, B], [panel(B)]));
			assert.equal(popup.place?.x, 2560 - 16 - 480);
		});

		it("follows the panel along its screen while it is open", () => {
			const { app, host, popup } = setup();
			popup.opened();
			const { h = 0 } = popup.place ?? {};
			run(app, host, desktop([A], [panel(A, 100)]));
			assert.equal(popup.place?.h, h - 38);
		});

		for (const [what, facts] of [
			["all screens are gone", desktop([], [])],
			["its screen is gone", desktop([B], [panel(B)])],
		] as const)
			it(`is nowhere once ${what}, until it is opened again`, () => {
				const { app, host, popup } = setup();
				popup.opened();
				run(app, host, facts);
				assert.equal(popup.place, null);
				popup.closed();
				run(app, host, PLAIN);
				popup.opened();
				assert.ok(popup.place);
			});

		it("does not mind that the cats are hidden", () => {
			const { app, host, popup } = setup();
			popup.opened();
			app.hidden = true;
			run(app, host, desktop([A], [panel(A, 62, { hidden: true })]));
			assert.ok(popup.place);
		});
	});

	it("can be read at any time, also before the first tick", () => {
		const app = makeApp(fakeHost(), "{oops");
		const { popup } = app;
		assert.equal(popup.cats.length, 3);
		assert.equal(popup.sections.length, 5);
		assert.equal(popup.place, null);
		assert.equal(popup.notice, null);
		assert.equal(popup.frame("", 0), "");
	});
});
