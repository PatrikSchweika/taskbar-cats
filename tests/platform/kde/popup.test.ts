import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

import {
	CAT_SIZE_MAX,
	type CatRecord,
	customSize,
	MAX_CATS,
} from "../../../src/core/cats.ts";
import { FUR_LABELS, TEMPERAMENT_LINES } from "../../../src/core/catText.ts";
import {
	type Coat,
	CUSTOM_PALETTE,
	coatOfPalette,
	DEFAULT_ACCESSORY_COLOUR,
	FURS,
} from "../../../src/core/coat.ts";
import {
	AUTO_POSITION,
	defaultSettings,
	type Settings,
} from "../../../src/core/config.ts";
import { UNDO_MS } from "../../../src/core/rehoming.ts";
import type { App } from "../../../src/platform/kde/app.ts";
import type { Row } from "../../../src/platform/kde/rows.ts";
import { makeCats, seeded } from "../../support/core/harness.ts";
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

/** The same luck for every test, so that none fails by chance. */
beforeEach(() => {
	Math.random = seeded(1);
});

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

const COAT = "stripes #101010 #202020 #303030";

/** Three cats with the first one's page open. */
function onPage(
	first: Partial<CatRecord>,
	settings: Record<string, unknown> = {},
) {
	const it = setup({ cats: makeCats(3, [first]), ...settings });
	it.popup.opened();
	it.popup.open(it.popup.cats[0]?.id ?? "");
	return {
		...it,
		cat: (i = 0) => it.app.store.settings.cats[i] as CatRecord,
		page: () => {
			const { page } = it.popup;
			assert.ok(page);
			return page;
		},
	};
}
type Page = ReturnType<typeof onPage>;

function storedCats(host: FakeHost): Partial<CatRecord>[] {
	return (storedLast(host).cats ?? []) as Partial<CatRecord>[];
}

function namesIn(host: FakeHost): unknown[] {
	return storedCats(host).map(({ name }) => name);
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
			assert.ok(popup.page);
			app.store.update({ cats: makeCats(2) });
			assert.equal(popup.openCat, null);
			assert.equal(popup.page, null);
		});

		it("does not open for nobody", () => {
			const { popup } = setup();
			popup.open("nobody");
			assert.equal(popup.openCat, null);
			assert.equal(popup.page, null);
		});

		it("says what the cat is like and looks like", () => {
			const { cat, page } = onPage({
				name: "Miso",
				fur: "calico",
				accessory: "bell #2E86AB",
				temperament: "lazy",
			});
			const shown = page();
			assert.deepEqual(shown.cat, cat());
			assert.equal(shown.line, TEMPERAMENT_LINES.lazy);
			assert.equal(shown.accessory, "bell");
			assert.equal(shown.accessoryColour, "#2e86ab");
			assert.equal(shown.showColour, true);
			assert.equal(shown.size, "normal");
			assert.equal(shown.showCoat, false);
			assert.equal(shown.canUndoRoll, false);
			assert.deepEqual(
				shown.furs.map(({ fur, label }) => [fur, label]),
				[...FURS, CUSTOM_PALETTE].map((fur) => [fur, FUR_LABELS[fur]]),
			);
		});

		it("shows the season's hat on the cat and not on the furs", () => {
			const { page } = onPage({ fur: "white" }, { season: "christmas" });
			assert.match(page().look, /santa-hat/);
			for (const { look } of page().furs) assert.doesNotMatch(look, /hat/);
		});
	});

	describe("a cat's fur", () => {
		it("becomes its own from the coat it wears", () => {
			const { cat, page, popup } = onPage({ fur: "siamese" });
			popup.pickFur(CUSTOM_PALETTE);
			assert.equal(cat().fur, CUSTOM_PALETTE);
			assert.deepEqual(page().coat, coatOfPalette("siamese"));
			assert.equal(page().showCoat, true);
		});

		it("is as it was when another was tried in between", () => {
			const { page, popup } = onPage({ fur: "siamese" });
			popup.pickFur(CUSTOM_PALETTE);
			popup.setCoat({ pattern: "patches", eyes: "#112233" });
			const { coat } = page();
			popup.pickFur("black");
			assert.equal(page().showCoat, false);
			popup.pickFur(CUSTOM_PALETTE);
			assert.deepEqual(page().coat, coat);
			assert.deepEqual(coat, {
				...coatOfPalette("siamese"),
				pattern: "patches",
				eyes: "#112233",
			});
		});

		it("has markings only with a pattern", () => {
			const { page, popup } = onPage({ fur: "calico" });
			assert.equal(page().showMarkings, false);
			popup.pickFur(CUSTOM_PALETTE);
			assert.equal(page().showMarkings, true);
			popup.setCoat({ pattern: "plain" });
			assert.equal(page().showMarkings, false);
			assert.equal(page().showCoat, true);
		});

		it("is not changed into one there is not", () => {
			const { app, popup } = onPage({ fur: "calico" });
			popup.pickFur(CUSTOM_PALETTE);
			const before = app.store.settings;
			popup.pickFur("tartan");
			popup.setCoat({ fur: "red" });
			popup.setCoat({ pattern: "tartan" } as unknown as Partial<Coat>);
			assert.equal(app.store.settings, before);
		});
	});

	describe("an accessory", () => {
		it("comes in the colour that was picked last", () => {
			const { cat, page, popup } = onPage({ accessory: "" });
			assert.equal(page().showColour, false);
			popup.setAccessory("collar");
			assert.equal(cat().accessory, `collar ${DEFAULT_ACCESSORY_COLOUR}`);
			assert.equal(page().showColour, true);
			popup.setAccessory("collar", "#2e86ab");
			popup.setAccessory("bow");
			assert.equal(cat().accessory, "bow #2e86ab");
			popup.setAccessory("");
			assert.equal(cat().accessory, "");
			assert.equal(page().accessory, "");
			popup.setAccessory("bell");
			assert.equal(cat().accessory, "bell #2e86ab");
		});

		it("takes no colour from another cat", () => {
			const { cat, popup } = onPage({ accessory: "collar #2e86ab" });
			popup.open(popup.cats[1]?.id ?? "");
			popup.setAccessory("bow");
			assert.equal(cat(1).accessory, `bow ${DEFAULT_ACCESSORY_COLOUR}`);
		});

		it("is not changed into one there is not", () => {
			const { app, popup } = onPage({ accessory: "collar #2e86ab" });
			const before = app.store.settings;
			popup.setAccessory("crown");
			popup.setAccessory("bow", "blue");
			assert.equal(app.store.settings, before);
		});
	});

	describe("a cat's size", () => {
		for (const size of ["small", "normal", "large"] as const)
			it(`of its own starts from what ${size} is`, () => {
				const { cat, page, popup } = onPage({ size });
				assert.equal(page().size, size);
				assert.equal(page().pixels, customSize(size));
				popup.setSize("custom");
				assert.equal(cat().size, customSize(size));
				assert.equal(page().size, "custom");
			});

		it("is a whole number within bounds, or one of the names", () => {
			const { app, cat, page, popup } = onPage({ size: 60 });
			popup.setSize(70.4);
			assert.equal(cat().size, 70);
			assert.equal(page().pixels, 70);
			popup.setSize(5000);
			assert.equal(cat().size, CAT_SIZE_MAX);
			const before = app.store.settings;
			popup.setSize(Number.NaN);
			popup.setSize("huge" as "large");
			assert.equal(app.store.settings, before);
			popup.setSize("small");
			assert.equal(cat().size, "small");
		});

		it("is stored once the slider is let go", () => {
			const { host, popup } = onPage({ size: 60 });
			popup.hold();
			for (const size of [61, 62, 63]) popup.setSize(size);
			assert.deepEqual(host.saved.settings, []);
			popup.release();
			assert.equal(host.saved.settings.length, 1);
		});
	});

	describe("a name", () => {
		it("is the old one again when the popup closes on an empty field", () => {
			const { cat, host, popup } = onPage({ name: "Miso" });
			popup.beginName();
			popup.typeName("Mi");
			popup.typeName("");
			popup.closed();
			assert.equal(cat().name, "Miso");
			assert.deepEqual(namesIn(host), ["Miso", "Cat 2", "Cat 3"]);
			// The field was left, so that this is nobody's old name any more.
			popup.opened();
			popup.typeName("");
			assert.equal(cat().name, "Miso");
		});

		it("is kept when the popup closes while it is typed", () => {
			const { cat, host, popup } = onPage({ name: "Miso" });
			popup.beginName();
			popup.typeName("Tom");
			popup.closed();
			assert.equal(cat().name, "Tom");
			assert.deepEqual(namesIn(host), ["Tom", "Cat 2", "Cat 3"]);
		});

		it("shows with every letter, and is stored when the field is left", () => {
			const { cat, host, popup } = onPage({ name: "Miso" });
			popup.beginName();
			for (const text of ["T", "To", "Tom "]) popup.typeName(text);
			assert.equal(cat().name, "Tom");
			assert.equal(popup.cats[0]?.name, "Tom");
			assert.deepEqual(host.saved.settings, []);
			popup.endName();
			assert.equal(host.saved.settings.length, 1);
			assert.deepEqual(namesIn(host), ["Tom", "Cat 2", "Cat 3"]);
		});

		it("is stored when the script is unloaded or the page is left", () => {
			for (const leave of [
				({ app }: Page) => app.destroy(),
				({ popup }: Page) => popup.back(),
			]) {
				const it = onPage({ name: "Miso" });
				it.popup.beginName();
				it.popup.typeName("Tom");
				leave(it);
				assert.deepEqual(namesIn(it.host), ["Tom", "Cat 2", "Cat 3"]);
			}
		});

		it("can be anybody's when no page is open", () => {
			const { popup } = setup();
			popup.beginName();
			popup.typeName("Tom");
			popup.endName();
			assert.equal(popup.cats[0]?.name, "Cat 1");
		});
	});

	describe("a colour that is being picked", () => {
		const picking = () => {
			const it = onPage({ fur: "black", accessory: "bow #2e86ab" });
			it.popup.pickFur(CUSTOM_PALETTE);
			it.host.saved.settings.length = 0;
			return it;
		};

		it("is only worn once the slider is let go", () => {
			const { app, host, page, popup } = picking();
			const before = app.store.settings;
			for (const colour of ["#101010", "#202020", "#303030"])
				popup.pickColour("fur", colour);
			assert.equal(app.store.settings, before);
			popup.takeColour();
			assert.equal(page().coat.fur, "#303030");
			assert.equal(host.saved.settings.length, 1);
			popup.takeColour();
			assert.equal(host.saved.settings.length, 1);
		});

		it("is for the part it was picked for", () => {
			const { cat, page, popup } = picking();
			popup.setCoat({ pattern: "stripes" });
			for (const [part, colour] of [
				["fur", "#111111"],
				["markings", "#222222"],
				["eyes", "#333333"],
				["accessory", "#444444"],
			] as const) {
				popup.pickColour(part, colour);
				popup.takeColour();
			}
			assert.deepEqual(page().coat, {
				pattern: "stripes",
				fur: "#111111",
				markings: "#222222",
				eyes: "#333333",
			});
			assert.equal(cat().accessory, "bow #444444");
		});

		it("is worn before another part's is picked", () => {
			// Nothing said that the first slider was let go.
			const { page, popup } = picking();
			popup.pickColour("fur", "#111111");
			popup.pickColour("fur", "#222222");
			const { fur } = page().coat;
			assert.notEqual(fur, "#222222");
			popup.pickColour("eyes", "#333333");
			assert.equal(page().coat.fur, "#222222");
			assert.notEqual(page().coat.eyes, "#333333");
			popup.takeColour();
			assert.equal(page().coat.fur, "#222222");
			assert.equal(page().coat.eyes, "#333333");
		});

		it("counts in capitals, and not at all when it is none", () => {
			const { app, page, popup } = picking();
			popup.pickColour("eyes", "#ABCDEF");
			popup.takeColour();
			assert.equal(page().coat.eyes, "#abcdef");
			const before = app.store.settings;
			for (const text of ["", "red", "#12345", "#1234567", "123456"]) {
				popup.pickColour("eyes", text);
				popup.takeColour();
			}
			assert.equal(app.store.settings, before);
		});

		for (const [what, leave] of [
			["the popup closes", ({ popup }: Page) => popup.closed()],
			["the script is unloaded", ({ app }: Page) => app.destroy()],
			["the page is left", ({ popup }: Page) => popup.back()],
			[
				"another cat's page opens",
				({ popup }: Page) => popup.open(popup.cats[1]?.id ?? ""),
			],
		] as const)
			it(`is not lost when ${what}`, () => {
				const it = picking();
				it.popup.pickColour("fur", "#123456");
				leave(it);
				assert.match(String(storedCats(it.host)[0]?.coat), /^plain #123456 /);
				assert.equal(storedCats(it.host).length, 3);

				const other = picking();
				other.popup.pickColour("fur", "#12");
				leave(other);
				assert.deepEqual(other.host.saved.settings, []);
			});

		it("goes with a cat that is gone", () => {
			const { app, cat, popup } = picking();
			popup.pickColour("fur", "#123456");
			app.store.update({ cats: makeCats(3).slice(1) });
			popup.takeColour();
			assert.equal(cat().coat, "");
			assert.equal(cat(1).coat, "");
		});

		it("does not put on an accessory", () => {
			const { cat, popup } = onPage({ accessory: "" });
			popup.pickColour("accessory", "#123456");
			popup.takeColour();
			assert.equal(cat().accessory, "");
		});

		it("tells nobody once all is being taken away", () => {
			const { app, popup } = picking();
			let told = 0;
			popup.onChange = () => told++;
			popup.pickColour("fur", "#123456");
			app.destroy();
			assert.equal(told, 0);
		});
	});

	describe("a surprise", () => {
		it("can be taken back", () => {
			const { cat, page, popup } = onPage({ fur: "black" });
			const before = cat();
			popup.editor.surprise(before.id);
			assert.notDeepEqual(cat(), before);
			assert.equal(page().canUndoRoll, true);
			popup.editor.undoRoll(before.id);
			assert.deepEqual(cat(), before);
			assert.equal(page().canUndoRoll, false);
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

	describe("the previews on a page", () => {
		/** Everything dressed, with a list of the frames made from then on. */
		const dressed = async (on: Partial<CatRecord> = {}) => {
			const made: string[] = [];
			const art = watchedArt((path) => made.push(path));
			const it = setup({ cats: makeCats(3, [on]) }, { art });
			it.popup.opened();
			await dress(it.app);
			made.length = 0;
			return { ...it, made };
		};
		const openFirst = ({ popup }: { popup: App["popup"] }) =>
			popup.open(popup.cats[0]?.id ?? "");

		it("are one picture of each fur, and the cat as it walks", async () => {
			const it = await dressed({ fur: "white", tail: "long" });
			openFirst(it);
			await dress(it.app);
			const { page } = it.popup;
			assert.ok(page);
			assert.equal(it.made.length, page.furs.length);
			const stills = page.furs.map(({ look }) => it.popup.still(look));
			for (const still of stills) assert.match(still, /^data:/);
			// Custom starts as the fur it wears, in other shades.
			assert.equal(new Set(stills).size, page.furs.length);
			assert.match(it.popup.frame(page.look, 1), /^data:/);
		});

		it("are only made anew for what changed", async () => {
			const it = await dressed({ fur: "custom", coat: COAT });
			openFirst(it);
			await dress(it.app);
			run(it.app, it.host, PLAIN);
			it.made.length = 0;
			it.popup.setCoat({ eyes: "#123456" });
			await dress(it.app);
			const { walk } = it.host.art.manifest.animations;
			assert.equal(it.made.length, (walk ?? 0) + 1);
		});

		it("leave the list alone until it is back", async () => {
			const it = await dressed();
			openFirst(it);
			await dress(it.app);
			it.made.length = 0;
			const [first, second, third] = it.app.store.settings.cats;
			const cats = [first, { ...second, fur: "white", tail: "long" }, third];
			it.app.store.update({ cats } as Partial<Settings>);
			await dress(it.app);
			assert.deepEqual(it.made, []);
			it.popup.back();
			// The other rows have theirs at once.
			assert.match(it.popup.frame(it.popup.cats[2]?.look ?? "", 0), /^data:/);
			await dress(it.app);
			assert.equal(it.made.length, it.host.art.manifest.animations.walk);
		});

		it("stop being made when the page is left, and go on after", async () => {
			const it = await dressed();
			openFirst(it);
			await turn();
			it.popup.back();
			assert.equal(it.app.dressing, false);
			await dress(it.app);
			assert.deepEqual(it.made, []);
			openFirst(it);
			await dress(it.app);
			for (const { look } of it.popup.page?.furs ?? [])
				assert.match(it.popup.still(look), /^data:/);
			assert.deepEqual(it.host.logged, []);
		});

		it("are kept while the popup is closed", async () => {
			const it = await dressed();
			openFirst(it);
			await dress(it.app);
			it.popup.closed();
			it.made.length = 0;
			it.popup.opened();
			await dress(it.app);
			assert.deepEqual(it.made, []);
			assert.equal(it.popup.still("no such look"), "");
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

		it("counts as open while it is being shown", () => {
			const { app, host, popup } = setup();
			run(app, host, desktop([A, B], [panel(A)]));
			let shown = 0;
			popup.opened(() => {
				shown++;
				assert.equal(app.dressing, true, "its previews are on their way");
			});
			assert.equal(shown, 1);
			run(app, host, desktop([A, B], [panel(B)]));
			assert.equal(popup.place, null, "it is on the other screen");
		});

		const broken = () => {
			throw new Error("no window");
		};
		for (const [what, open] of [
			["cannot be shown", ({ popup }: App) => popup.opened(broken)],
			[
				"cannot be told of it",
				({ popup }: App) => {
					popup.onChange = broken;
					popup.opened();
				},
			],
		] as const)
			it(`is closed when the window ${what}, and opens elsewhere later`, async () => {
				const { app, host, popup } = setup();
				await dress(app);
				run(app, host, desktop([A, B], [panel(A)]));
				assert.throws(() => open(app), /no window/);
				assert.equal(app.dressing, false, "there is nobody to see them");

				popup.onChange = () => {};
				run(app, host, desktop([A, B], [panel(B)]));
				assert.ok(popup.place);
				popup.opened();
				assert.ok(popup.place, "and it stays");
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
		assert.equal(popup.still(""), "");
		assert.equal(popup.page, null);
		popup.takeColour();
		popup.pickFur("black");
		popup.setCoat({});
		popup.setAccessory("bow");
		popup.setSize("custom");
		assert.deepEqual(app.store.settings.cats, defaultSettings().cats);
	});
});
