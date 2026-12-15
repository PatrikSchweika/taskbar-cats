import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type CatRecord,
	decodeCats,
	encodeCats,
} from "../../../src/core/cats.ts";
import { ACTIVE_INTERVAL_MS } from "../../../src/core/colony.ts";
import TaskbarCatsExtension from "../../../src/extension.ts";
import { makeCats } from "../../support/core/harness.ts";
import {
	makeDock,
	pressOn,
	resetEnv,
	testEnv,
} from "../../support/gnome/env.ts";
import type { FakeActor } from "../../support/gnome/stubs/actor.ts";
import Clutter from "../../support/gnome/stubs/Clutter.ts";
import Gio, {
	__finishIO,
	__written,
	Settings,
} from "../../support/gnome/stubs/Gio.ts";
import GLib from "../../support/gnome/stubs/GLib.ts";
import * as Main from "../../support/gnome/stubs/shellMain.ts";

const SRC = join(
	dirname(fileURLToPath(import.meta.url)),
	"..",
	"..",
	"..",
	"src",
);
const METADATA = JSON.parse(
	readFileSync(join(SRC, "metadata.json"), "utf8"),
) as ConstructorParameters<typeof TaskbarCatsExtension>[0];

const DEFAULTS: Record<string, unknown> = {
	cats: [],
	"cat-count": 3,
	"max-speed": 160,
	"mouse-attraction": 60,
	"attract-radius": 260,
	"scratch-icons": true,
	"wiggle-icons": true,
	"sleep-after": 20,
	"animation-fps": 12,
	"bed-count": 0,
	"scratcher-count": 0,
	"mouse-interval": 120,
	"bed-positions": [],
	"scratcher-positions": [],
	"bowl-positions": [],
	"cat-palettes": [],
	"cat-names": [],
	"cat-sizes": [],
	"toggle-hotkey": ["<Control><Alt>c"],
	"arrange-mode": false,
	"name-tags": true,
	"cat-coats": [],
	"cat-accessories": [],
	"cat-tails": [],
	// Not "auto": the suite has to pass in December too.
	season: "off",
	"christmas-hats": true,
	"christmas-snow": true,
	"new-year-hats": true,
	"new-year-confetti": true,
};

interface Harness {
	ext: TaskbarCatsExtension;
	settings: Settings;
}

function enableExtension(over: Record<string, unknown> = {}): Harness {
	const { dash } = makeDock();
	Main.layoutManager.uiGroup.add_child(dash);

	const settings = new Settings({ ...DEFAULTS, ...over });
	const ext = new TaskbarCatsExtension(METADATA);
	(ext as unknown as { path: string }).path = SRC;
	(ext as unknown as { __settings: unknown }).__settings = settings;
	ext.enable();
	Gio.__finishReads();
	return { ext, settings };
}

/** Change the first cats, as the settings window would. */
function changeCats(
	settings: Settings,
	...changes: Partial<CatRecord>[]
): void {
	const cats = decodeCats(settings.get_strv("cats")) as CatRecord[];
	settings.set_strv(
		"cats",
		encodeCats(cats.map((cat, i) => ({ ...cat, ...changes[i] }))),
	);
}

/** Everything parented into the overlay, back to front. */
function layerChildren(): FakeActor[] {
	const layer = Main.layoutManager.uiGroup
		.get_children()
		.find((c) => c.style_class === "taskbar-cats-layer");
	return layer ? layer.get_children() : [];
}

/** The overlay actor itself. */
function layer(): FakeActor {
	const found = Main.layoutManager.uiGroup
		.get_children()
		.find((c) => c.style_class === "taskbar-cats-layer");
	assert.ok(found, "overlay missing");
	return found;
}

/** The cat actors currently parented into the overlay. */
function catActors(): FakeActor[] {
	return layerChildren().filter((c) =>
		c.has_style_class_name("taskbar-cats-cat"),
	);
}

/** The beds, posts and mice currently parented into the overlay. */
function propActors(): FakeActor[] {
	return layerChildren().filter((c) =>
		c.has_style_class_name("taskbar-cats-prop"),
	);
}

/** Every actor on the overlay, at any depth, that takes the mouse. */
function reactiveActors(): FakeActor[] {
	const out: FakeActor[] = [];
	const walk = (actor: FakeActor): void => {
		if (actor.reactive) out.push(actor);
		for (const child of actor.get_children()) walk(child);
	};
	for (const child of layerChildren()) walk(child);
	return out;
}

/** The arrange-mode toolbar, if it is up. */
function arrangeBar(): FakeActor | undefined {
	return layerChildren().find((c) =>
		c.has_style_class_name("taskbar-cats-arrange-bar"),
	);
}

/**
 * What the shell tracks as chrome. On X11 only chrome is in the stage's input
 * region, so anything that must take a click has to be here.
 */
function tracked(): FakeActor[] {
	return [...Main.layoutManager.tracked.keys()];
}

/** Click the toolbar button with this label. */
function clickBarButton(label: string): void {
	const bar = arrangeBar();
	assert.ok(bar, "no arrange toolbar");
	const button = bar
		.get_children()
		.find((c) => (c as { label?: string }).label === label);
	assert.ok(button, `no ${label} button`);
	button.emit("clicked");
}

function tick(times = 1, dt = 1 / 30): void {
	for (let i = 0; i < times; i++) {
		GLib.__advance(dt);
		GLib.__tick();
	}
}

describe("TaskbarCatsExtension", () => {
	beforeEach(() => resetEnv());

	describe("enable", () => {
		it("puts the configured number of cats on an overlay", () => {
			enableExtension({ "cat-count": 4 });
			assert.equal(catActors().length, 4);
		});

		it("adds the overlay to uiGroup, not as chrome, and unreactive", () => {
			// Reactive chrome would steal clicks from the dock and affect struts.
			enableExtension();
			const layer = Main.layoutManager.uiGroup
				.get_children()
				.find((c) => c.style_class === "taskbar-cats-layer");
			assert.ok(layer, "overlay not parented into uiGroup");
			assert.equal(layer.reactive, false);
			for (const cat of layer.get_children())
				assert.equal((cat as { reactive: boolean }).reactive, false);
		});

		it("draws one name tag on the cat layer, unreactive", () => {
			enableExtension({ "cat-count": 1 });
			tick(2);
			const cat = catActors()[0];
			assert.ok(cat, "no cat");
			const pointer = testEnv().pointer;
			for (let i = 0; i < 15; i++) {
				pointer.x = cat.x + 24;
				pointer.y = cat.y + 24;
				tick();
			}
			const tags = layerChildren().filter((c) =>
				c.has_style_class_name("taskbar-cats-tag"),
			);
			assert.equal(tags.length, 1);
			assert.equal(tags[0]?.visible, true);
			assert.equal(tags[0]?.reactive, false);
		});

		it("tracks nothing as chrome outside arrange mode", () => {
			enableExtension({
				"bed-count": 2,
				"scratcher-count": 1,
				"bowl-count": 1,
			});
			tick(5);
			assert.deepEqual(tracked(), []);
		});

		it("starts a tick", () => {
			enableExtension();
			assert.equal(GLib.__sources().length, 1);
		});

		it("survives having no dock at all", () => {
			const settings = new Settings({ ...DEFAULTS });
			const ext = new TaskbarCatsExtension(METADATA);
			(ext as unknown as { path: string }).path = SRC;
			(ext as unknown as { __settings: unknown }).__settings = settings;
			assert.doesNotThrow(() => ext.enable());
			Gio.__finishReads();
			assert.doesNotThrow(() => tick(5));
			assert.deepEqual(testEnv().loggedErrors, []);
			ext.disable();
		});
	});

	describe("settings", () => {
		it("adds and removes cats live", () => {
			const { settings } = enableExtension({ "cat-count": 2 });
			assert.equal(catActors().length, 2);
			settings.set_strv("cats", encodeCats(makeCats(5)));
			assert.equal(catActors().length, 5);
			settings.set_strv("cats", encodeCats(makeCats(1)));
			assert.equal(catActors().length, 1);
		});

		it("makes the cats again if they are reset while it runs", () => {
			const { settings } = enableExtension({ "cat-count": 2 });
			settings.__change("cats", []);
			assert.equal((settings.values.cats as string[]).length, 2);
			assert.equal(catActors().length, 2);
		});

		it("applies a pinned cat size", () => {
			const { settings } = enableExtension();
			changeCats(settings, { size: 72 }, { size: 72 }, { size: 72 });
			tick(2);
			for (const cat of catActors())
				assert.equal((cat as { icon_size: number }).icon_size, 72);
		});

		it("adds and removes furniture live", () => {
			const { settings } = enableExtension();
			assert.equal(propActors().length, 0);
			settings.__change("bed-count", 2);
			settings.__change("scratcher-count", 1);
			assert.equal(propActors().length, 3);
			settings.__change("bed-count", 0);
			assert.equal(propActors().length, 1);
		});

		it("moves a bed when its position is set", () => {
			const { settings } = enableExtension({ "bed-count": 1 });
			tick(2);
			const [bed] = propActors();
			const automatic = bed.x;
			settings.__change("bed-positions", [10]);
			tick(2);
			assert.notEqual(propActors()[0].x, automatic);
			// 10% of a 1600px stage, less half a 48px bed.
			assert.equal(propActors()[0].x, 160 - 24);
		});

		it("moves a bowl when its position is set", () => {
			const { settings } = enableExtension({ "bowl-count": 1 });
			tick(2);
			settings.__change("bowl-positions", [10]);
			tick(2);
			// 10% of a 1600px stage, less half a 48px bowl.
			assert.equal(propActors()[0].x, 160 - 24);
		});

		it("keeps the furniture beneath the cats", () => {
			// Clutter paints children in order, so every prop has to come
			// before every cat or a cat would sleep behind its bed.
			const { settings } = enableExtension({ "cat-count": 2 });
			settings.__change("bed-count", 1);
			settings.__change("scratcher-count", 1);
			const children = layerChildren();
			const lastProp = Math.max(
				...propActors().map((a) => children.indexOf(a)),
			);
			const firstCat = Math.min(...catActors().map((a) => children.indexOf(a)));
			assert.ok(lastProp < firstCat, "a prop is drawn over a cat");
			for (const prop of propActors()) assert.equal(prop.reactive, false);
		});

		it("lets a mouse in on the configured interval", () => {
			const { settings } = enableExtension({
				"mouse-interval": 5,
				"mouse-attraction": 0,
			});
			assert.equal(propActors().length, 0);
			let seen = false;
			for (let i = 0; i < 400 && !seen; i++) {
				tick();
				if (propActors().length) seen = true;
			}
			assert.ok(seen, "no mouse in 13 seconds");
			settings.__change("mouse-interval", 0);
			assert.equal(propActors().length, 0, "switching mice off removes it");
		});

		it("gives one cat its own size, live", () => {
			const { settings } = enableExtension({ "cat-count": 2 });
			tick(2);
			changeCats(settings, { size: 72 });
			tick(2);
			const sizes = catActors().map(
				(c) => (c as { icon_size: number }).icon_size,
			);
			assert.deepEqual(sizes, [72, 48]);
		});

		it("dresses one cat in its own palette, live", async () => {
			const { settings } = enableExtension({
				"cat-count": 2,
				"cat-palettes": ["black", "black"],
			});
			changeCats(settings, {}, { fur: "siamese" });
			await __finishIO();
			tick(2);
			const worn = catActors().map((c) =>
				String((c as unknown as { gicon: { path: string } }).gicon.path),
			);
			assert.match(worn[0], /\/black\//);
			assert.match(worn[1], /\/siamese\//);
		});

		it("changes a cat's tail live", async () => {
			const { settings } = enableExtension({ "cat-count": 1 });
			await __finishIO();
			tick(2);
			const shown = () =>
				String(
					(catActors()[0] as unknown as { gicon: { path: string } }).gicon.path,
				);
			const before = shown();
			changeCats(settings, { tail: "fluffy" });
			await __finishIO();
			tick(10);
			assert.match(shown(), /\+fluffy\//);
			changeCats(settings, { tail: "" });
			await __finishIO();
			tick(10);
			assert.equal(
				shown().split("/").at(-2),
				before.split("/").at(-2),
				"back to the regular tail",
			);
		});

		it("dresses a cat in its own colours, hat and collar, live", async () => {
			const { ext, settings } = enableExtension({
				"cat-count": 1,
				"cat-coats": ["stripes #112233 #445566 #778899"],
			});
			await __finishIO();
			tick(2);
			changeCats(settings, { fur: "custom", accessory: "collar #00ff00" });
			settings.__change("season", "christmas");
			const shown = () =>
				String(
					(catActors()[0] as unknown as { gicon: { path: string } }).gicon.path,
				);
			assert.match(shown(), /\/black\//, "keeps its coat until then");
			await __finishIO();
			tick(10);
			assert.match(
				shown(),
				/^\/run\/user\/1000\/taskbar-cats\/stripes-112233-445566-778899\+collar-00ff00\+santa-hat\/\w+_\d\.svg$/,
			);
			const svg = __written().get(shown()) ?? "";
			assert.ok(svg.includes("#112233") && svg.includes("#00ff00"));
			assert.deepEqual(testEnv().loggedErrors, []);
			ext.disable();
		});

		it("takes the hats off, live, when they are switched off", async () => {
			const { ext, settings } = enableExtension({
				"cat-count": 1,
				season: "christmas",
			});
			await __finishIO();
			tick(60);
			const shown = () =>
				(catActors()[0] as unknown as { gicon: { path: string } }).gicon.path;
			assert.match(shown(), /santa-hat/);
			settings.__change("christmas-hats", false);
			await __finishIO();
			tick(10);
			assert.doesNotMatch(shown(), /santa-hat/);
			ext.disable();
		});

		it("swaps the hats, live, when the season is changed", async () => {
			const { ext, settings } = enableExtension({
				"cat-count": 1,
				season: "christmas",
			});
			settings.__change("season", "new-year");
			await __finishIO();
			tick(60);
			const shown = () =>
				(catActors()[0] as unknown as { gicon: { path: string } }).gicon.path;
			assert.match(shown(), /\+party-hat\//);
			settings.__change("new-year-hats", false);
			await __finishIO();
			tick(10);
			assert.doesNotMatch(shown(), /party-hat/);
			ext.disable();
		});

		it("gives up on a look quietly when it is disabled meanwhile", async () => {
			const { ext } = enableExtension({ season: "christmas" });
			ext.disable();
			__written().clear();
			await __finishIO();
			assert.equal(__written().size, 0);
			assert.deepEqual(testEnv().loggedErrors, []);
		});

		it("matches the dock's logical icon size at normal size", () => {
			// Regression: measuring the icon's stage height made cats
			// scale-factor times too big on HiDPI.
			resetEnv(2);
			enableExtension();
			tick(2);
			for (const cat of catActors())
				assert.equal((cat as { icon_size: number }).icon_size, 48);
		});
	});

	describe("snow", () => {
		/** Everything on the overlay at any depth, in painting order. */
		const painted = (): FakeActor[] => {
			const walk = (a: FakeActor): FakeActor[] => [
				a,
				...a.get_children().flatMap(walk),
			];
			return layerChildren().flatMap(walk);
		};
		const flakes = () =>
			painted().filter((c) => c.has_style_class_name("taskbar-cats-flake"));

		it("falls behind the cats and never takes the mouse", () => {
			const { ext } = enableExtension({ season: "christmas" });
			tick(60);
			assert.ok(flakes().length > 0);
			assert.deepEqual(reactiveActors(), []);
			assert.deepEqual(tracked(), []);
			const order = painted();
			const highest = Math.max(...flakes().map((f) => order.indexOf(f)));
			const lowest = Math.min(...catActors().map((c) => order.indexOf(c)));
			assert.ok(highest < lowest);
			ext.disable();
		});

		it("falls along the whole floor, but never above the dock", () => {
			// makeDock's bar: 500 wide at x 500, its top at y 830.
			const { ext } = enableExtension({ season: "christmas" });
			let beside = 0;
			for (let i = 0; i < 300; i++) {
				tick(1);
				for (const f of flakes()) {
					if (f.opacity === 0) continue;
					if (f.translation_x < 490 || f.translation_x > 1010) beside++;
					assert.ok(f.translation_y >= 830, `${f.translation_y}`);
				}
			}
			assert.ok(beside > 0, "none beside the dock");
			ext.disable();
		});

		it("falls behind furniture put out while it is snowing", () => {
			const { ext, settings } = enableExtension({ season: "christmas" });
			tick(60);
			settings.__change("bed-count", 2);
			tick(2);
			const order = painted();
			const beds = propActors().map((b) => order.indexOf(b));
			assert.equal(beds.length, 2);
			const highest = Math.max(...flakes().map((f) => order.indexOf(f)));
			assert.ok(highest < Math.min(...beds));
			const lowestCat = Math.min(...catActors().map((c) => order.indexOf(c)));
			assert.ok(Math.max(...beds) < lowestCat);
			ext.disable();
		});

		it("leaves the mouse alone while the furniture is arranged", () => {
			const { ext, settings } = enableExtension({
				season: "christmas",
				"bed-count": 1,
			});
			settings.__change("arrange-mode", true);
			tick(60);
			assert.ok(flakes().length > 0);
			assert.ok(flakes().every((f) => !f.reactive));
			ext.disable();
		});

		it("is confetti in many colours at New Year, until switched off", () => {
			const { ext, settings } = enableExtension({ season: "new-year" });
			tick(60);
			const styles = flakes().map((f) => f.style);
			for (const style of styles)
				assert.match(
					style,
					/^width: \d+px; height: \d+px; background-color: #[0-9a-f]{6};$/,
				);
			const colours = styles.map((s) => s.slice(s.indexOf("#")));
			assert.ok(new Set(colours).size > 2);
			assert.deepEqual(reactiveActors(), []);
			settings.__change("new-year-confetti", false);
			tick(600);
			assert.equal(flakes().length, 0);
			ext.disable();
		});

		it("stops for its own switch", () => {
			const { ext, settings } = enableExtension({ season: "christmas" });
			tick(60);
			settings.__change("christmas-snow", false);
			tick(600);
			assert.equal(flakes().length, 0);
			ext.disable();
		});
	});

	describe("loading the sprites", () => {
		/** Enabled, with the manifest read still in flight. */
		function enabling(path = SRC): Harness {
			const { dash } = makeDock();
			Main.layoutManager.uiGroup.add_child(dash);
			const settings = new Settings({ ...DEFAULTS });
			const ext = new TaskbarCatsExtension(METADATA);
			(ext as unknown as { path: string }).path = path;
			(ext as unknown as { __settings: unknown }).__settings = settings;
			ext.enable();
			return { ext, settings };
		}

		it("does not hold up the shell: cats appear once the read is done", () => {
			enabling();
			assert.equal(catActors().length, 0);
			assert.equal(GLib.__sources().length, 0);
			Gio.__finishReads();
			assert.equal(catActors().length, 3);
			assert.equal(GLib.__sources().length, 1);
		});

		it("starts nothing when disabled before the read is done", () => {
			const { ext, settings } = enabling();
			ext.disable();
			Gio.__finishReads();
			assert.deepEqual(layerChildren(), []);
			assert.equal(GLib.__sources().length, 0);
			assert.equal(settings.__handlerCount(), 0);
			assert.equal(Main.wm.bindings.size, 0);
			assert.deepEqual(testEnv().loggedErrors, []);
		});

		it("starts once when disabled and enabled again mid-read", () => {
			const { ext } = enabling();
			ext.disable();
			ext.enable();
			Gio.__finishReads();
			assert.equal(catActors().length, 3);
			assert.equal(GLib.__sources().length, 1);
			ext.disable();
			assert.equal(GLib.__sources().length, 0);
		});

		it("logs a missing manifest and stays safe to disable", () => {
			const { ext } = enabling("/nonexistent/path");
			Gio.__finishReads();
			assert.equal(testEnv().loggedErrors.length, 1);
			assert.equal(GLib.__sources().length, 0);
			assert.doesNotThrow(() => ext.disable());
			assert.equal(testEnv().loggedErrors.length, 1);
		});
	});

	describe("the tick", () => {
		it("removes the old source before making the next one", () => {
			// extensions.gnome.org rejects a source id overwritten while live, even
			// when the callback is about to return SOURCE_REMOVE.
			enableExtension({ "sleep-after": 1, "mouse-attraction": 0 });
			const { timeout_add } = GLib;
			const alive: number[] = [];
			GLib.timeout_add = (...args) => {
				alive.push(GLib.__sources().length);
				return timeout_add(...args);
			};
			try {
				tick(400);
			} finally {
				GLib.timeout_add = timeout_add;
			}
			assert.ok(alive.length > 0, "the interval never changed");
			assert.ok(
				alive.every((n) => n === 0),
				"a source was replaced while live",
			);
		});

		it("keeps exactly one source alive across interval changes", () => {
			enableExtension({ "sleep-after": 1 });
			tick(200);
			assert.equal(GLib.__sources().length, 1, "sources leaked");
		});

		it("slows down once the cats are asleep", () => {
			enableExtension({ "sleep-after": 1, "mouse-attraction": 0 });
			tick(5);
			const busy = GLib.__sources()[0].intervalMs;
			tick(400);
			const drowsy = GLib.__sources()[0].intervalMs;
			assert.ok(drowsy > busy, `${drowsy} should be slower than ${busy}`);
		});

		it("hides the cats when the dock goes away", () => {
			enableExtension();
			tick(2);
			const layer = Main.layoutManager.uiGroup
				.get_children()
				.find((c) => c.style_class === "taskbar-cats-layer");
			assert.ok(layer, "overlay missing");
			assert.equal(layer.visible, true);

			Main.overview.visible = true;
			tick(2);
			assert.equal(layer.visible, false);

			Main.overview.visible = false;
			tick(2);
			assert.equal(layer.visible, true);
		});

		it("logs nothing while running normally", () => {
			enableExtension();
			tick(300);
			assert.deepEqual(testEnv().loggedErrors, []);
		});
	});

	describe("the hide hotkey", () => {
		it("is bound under the settings key while enabled, and unbound after", () => {
			const { ext } = enableExtension();
			assert.ok(Main.wm.bindings.has("toggle-hotkey"));
			ext.disable();
			assert.equal(Main.wm.bindings.size, 0, "keybinding leaked");
		});

		it("hides the cats, idles the tick, and brings them back where they were", () => {
			enableExtension({ "sleep-after": 0, "mouse-attraction": 0 });
			tick(5);
			assert.equal(layer().visible, true);
			const before = catActors().map((c) => c.x);
			const busy = GLib.__sources()[0].intervalMs;

			Main.wm.__press("toggle-hotkey");
			tick(5);
			assert.equal(layer().visible, false);
			assert.ok(
				GLib.__sources()[0].intervalMs > busy,
				"should idle while hidden",
			);
			assert.deepEqual(
				catActors().map((c) => c.x),
				before,
				"the simulation should pause while hidden",
			);

			Main.wm.__press("toggle-hotkey");
			tick(1);
			assert.equal(layer().visible, true);
			assert.equal(GLib.__sources()[0].intervalMs, busy);
		});

		it("comes back visible after a disable and enable while hidden", () => {
			const { ext } = enableExtension();
			Main.wm.__press("toggle-hotkey");
			tick(2);
			ext.disable();
			(ext as unknown as { __settings: unknown }).__settings = new Settings({
				...DEFAULTS,
			});
			ext.enable();
			Gio.__finishReads();
			tick(2);
			assert.equal(layer().visible, true);
			ext.disable();
		});
	});

	describe("arrange mode", () => {
		/** One bed and one cat on the dock, with arrange mode switched on. */
		function arranging(over: Record<string, unknown> = {}): Harness {
			const h = enableExtension({ "bed-count": 1, "cat-count": 1, ...over });
			tick(2);
			h.settings.__change("arrange-mode", true);
			tick();
			return h;
		}

		/** The centre of an actor standing 48 px square on the floor. */
		function centreOf(actor: FakeActor): [number, number] {
			return [actor.x + 24, actor.y + 24];
		}

		/** Hold the button down with the pointer at `x`, then let go there. */
		function dragTo(x: number): void {
			const pointer = testEnv().pointer;
			pointer.x = x;
			pointer.mods = Clutter.ModifierType.BUTTON1_MASK;
			tick(2);
			pointer.mods = 0;
			tick();
		}

		it("turning arrange-mode on makes only the furniture reactive", () => {
			arranging();
			assert.equal(propActors().length, 1);
			for (const prop of propActors()) {
				assert.equal(prop.reactive, true);
				assert.ok(prop.has_style_class_name("taskbar-cats-arranging"));
			}
			assert.equal(catActors().length, 1);
			for (const cat of catActors()) assert.equal(cat.reactive, false);
		});

		it("lets the furniture and the toolbar take clicks on X11", () => {
			arranging({ "bed-count": 2, "bowl-count": 1 });
			const bar = arrangeBar();
			assert.ok(bar);
			assert.equal(propActors().length, 3);
			assert.deepEqual(new Set(tracked()), new Set([...propActors(), bar]));
			for (const params of Main.layoutManager.tracked.values())
				assert.equal(params.affectsInputRegion, true);
			for (const cat of catActors()) assert.ok(!tracked().includes(cat));
		});

		it("tracks furniture made while arranging, and forgets what is gone", () => {
			const { settings } = arranging();
			settings.__change("bed-count", 3);
			tick();
			const bar = arrangeBar();
			assert.ok(bar);
			assert.equal(propActors().length, 3);
			assert.deepEqual(new Set(tracked()), new Set([...propActors(), bar]));
			settings.__change("bed-count", 0);
			tick();
			assert.deepEqual(tracked(), [bar]);
		});

		it("drags a bed and saves where it lands", () => {
			const { settings } = arranging();
			const [bed] = propActors();
			assert.ok(Math.abs(bed.x + 24 - 160) > 10, "the bed starts at 10%");
			assert.equal(
				pressOn(bed, ...centreOf(bed)),
				Clutter.EVENT_STOP,
				"the dock must not see the press",
			);
			// 10% of the 1600 px stage.
			dragTo(160);
			assert.deepEqual(settings.values["bed-positions"], [10]);
			tick(2);
			assert.equal(propActors()[0].x, 160 - 24, "the bed stays where dropped");
		});

		it("a click without a drag saves nothing", () => {
			const { settings } = arranging();
			const [bed] = propActors();
			const [x, y] = centreOf(bed);
			pressOn(bed, x, y);
			dragTo(x);
			assert.deepEqual(settings.values["bed-positions"], []);
		});

		it("a double-click puts a pinned bed back to automatic", () => {
			const { settings } = arranging({ "bed-positions": [10] });
			const [bed] = propActors();
			const [x, y] = centreOf(bed);
			pressOn(bed, x, y);
			dragTo(x);
			pressOn(bed, x, y);
			dragTo(x);
			assert.deepEqual(settings.values["bed-positions"], [-1]);
		});

		it("marks a pinned prop", () => {
			const { settings } = arranging({ "bed-count": 2, "bed-positions": [10] });
			tick();
			const pinned = propActors().filter((p) =>
				p.has_style_class_name("taskbar-cats-pinned"),
			);
			assert.equal(pinned.length, 1);
			assert.equal(pinned[0].x, 160 - 24);
			settings.__change("arrange-mode", false);
			for (const prop of propActors()) {
				assert.ok(!prop.has_style_class_name("taskbar-cats-pinned"));
				assert.ok(!prop.has_style_class_name("taskbar-cats-arranging"));
			}
		});

		it("drops a drag when the furniture is rebuilt under it", () => {
			const { settings } = arranging();
			const [bed] = propActors();
			pressOn(bed, ...centreOf(bed));
			testEnv().pointer.x = 160;
			tick(2);
			settings.__change("bed-count", 2);
			tick();
			// Still holding the button: the new beds must not follow it.
			const settled = propActors().map((p) => p.x);
			testEnv().pointer.x = 1200;
			assert.doesNotThrow(() => tick(3));
			assert.deepEqual(
				propActors().map((p) => p.x),
				settled,
			);
			testEnv().pointer.mods = 0;
			tick();
			assert.deepEqual(settings.values["bed-positions"], []);
			// The new beds can be arranged too.
			assert.equal(propActors().length, 2);
			for (const prop of propActors()) assert.equal(prop.reactive, true);
		});

		it("leaves the mouse toy out", () => {
			const { settings } = arranging({
				"mouse-interval": 5,
				"mouse-attraction": 0,
			});
			const beds = propActors();
			let mouse: FakeActor | undefined;
			for (let i = 0; i < 400 && !mouse; i++) {
				tick();
				mouse = propActors().find((a) => !beds.includes(a));
			}
			assert.ok(mouse, "no mouse in 13 seconds");
			assert.equal(settings.values["arrange-mode"], true);
			assert.equal(mouse.reactive, false);
			assert.ok(!mouse.has_style_class_name("taskbar-cats-arranging"));
			assert.equal(mouse.handlerCount(), 0, "no press handler");
			assert.ok(!tracked().includes(mouse), "the mouse is never chrome");
		});

		it("keeps the toolbar in front of cats added after it", () => {
			const { settings } = arranging();
			settings.set_strv("cats", encodeCats(makeCats(3)));
			tick();
			assert.equal(layerChildren().at(-1), arrangeBar());
		});

		it("shows the toolbar, and a hint when there is nothing to arrange", () => {
			const { settings } = arranging({ "bed-count": 0 });
			const bar = arrangeBar();
			assert.ok(bar, "no toolbar");
			assert.equal(bar.reactive, true);
			const hint = (): string | undefined =>
				bar
					.get_children()
					.map((c) => (c as { text?: string }).text)
					.find((text) => text !== undefined);
			assert.equal(hint(), "Add a bed, post or bowl first");
			settings.__change("bed-count", 1);
			tick();
			assert.equal(
				hint(),
				"Drag the furniture. Double-click one to place it automatically.",
			);
		});

		it("Done ends arrange mode", () => {
			const { settings } = arranging();
			clickBarButton("Done");
			assert.equal(settings.values["arrange-mode"], false);
			assert.deepEqual(reactiveActors(), []);
			assert.deepEqual(tracked(), []);
			assert.equal(arrangeBar(), undefined);
		});

		it("switching it off ends arrange mode", () => {
			const { settings } = arranging();
			settings.__change("arrange-mode", false);
			assert.deepEqual(reactiveActors(), []);
			assert.deepEqual(tracked(), []);
			assert.equal(arrangeBar(), undefined);
		});

		it("Reset all clears every position", () => {
			const { ext, settings } = arranging({
				"bed-positions": [10],
				"bowl-positions": [50],
			});
			const { colony } = (
				ext as unknown as { _rt: { colony: { sync(...a: unknown[]): void } } }
			)._rt;
			const sync = colony.sync.bind(colony);
			let layouts = 0;
			colony.sync = (...args: unknown[]): void => {
				layouts++;
				sync(...args);
			};
			clickBarButton("Reset all");
			assert.equal(layouts, 1, "lays the furniture out once, not per list");
			assert.deepEqual(settings.values["bed-positions"], []);
			assert.deepEqual(settings.values["scratcher-positions"], []);
			assert.deepEqual(settings.values["bowl-positions"], []);
		});

		it("ends after 120 s without a press", () => {
			const { settings } = arranging();
			tick(119 * 30);
			assert.equal(settings.values["arrange-mode"], true);
			tick(2 * 30);
			assert.equal(settings.values["arrange-mode"], false);
			assert.deepEqual(reactiveActors(), []);
			assert.deepEqual(tracked(), []);
		});

		it("ends when the cats are hidden", () => {
			const { settings } = arranging();
			Main.wm.__press("toggle-hotkey");
			assert.equal(settings.values["arrange-mode"], false);
			assert.deepEqual(reactiveActors(), []);
			assert.deepEqual(tracked(), []);
		});

		it("ends when the overview opens", () => {
			const { settings } = arranging();
			Main.overview.visible = true;
			tick();
			assert.equal(settings.values["arrange-mode"], false);
			assert.deepEqual(reactiveActors(), []);
			assert.deepEqual(tracked(), []);
		});

		it("keeps the tick fast while arranging", () => {
			arranging({ "sleep-after": 1, "mouse-attraction": 0 });
			tick(400);
			assert.equal(GLib.__sources()[0].intervalMs, ACTIVE_INTERVAL_MS);
		});

		it("enable clears a leftover arrange-mode", () => {
			const { settings } = enableExtension({
				"bed-count": 1,
				"arrange-mode": true,
			});
			assert.equal(settings.values["arrange-mode"], false);
			tick(2);
			assert.deepEqual(reactiveActors(), []);
			assert.equal(arrangeBar(), undefined);
		});

		it("disable leaves nothing reactive", () => {
			const { ext, settings } = arranging();
			const props = propActors();
			const bar = arrangeBar();
			assert.ok(bar);
			ext.disable();
			for (const prop of props) assert.equal(prop.reactive, false);
			assert.equal(bar.destroyed, true);
			assert.deepEqual(tracked(), []);
			assert.equal(settings.values["arrange-mode"], false);
			assert.deepEqual(testEnv().loggedErrors, []);
		});
	});

	describe("disable", () => {
		it("stops the tick, empties the overlay and detaches it", () => {
			const { ext } = enableExtension({ "cat-count": 3 });
			tick(10);
			ext.disable();

			assert.equal(GLib.__sources().length, 0, "tick still running");
			assert.equal(catActors().length, 0, "cats left behind");
			assert.equal(
				Main.layoutManager.uiGroup
					.get_children()
					.filter((c) => c.style_class === "taskbar-cats-layer").length,
				0,
				"overlay left behind",
			);
		});

		it("disconnects every signal it connected", () => {
			// A leaked handler fires against torn-down state forever.
			const { ext, settings } = enableExtension();
			assert.ok(settings.__handlerCount() > 0);
			assert.ok(Main.overview.handlerCount() > 0);

			ext.disable();
			assert.equal(settings.__handlerCount(), 0, "settings handler leaked");
			assert.equal(Main.overview.handlerCount(), 0, "overview handler leaked");
			assert.equal(
				Main.extensionManager.handlerCount(),
				0,
				"extensionManager handler leaked",
			);
			assert.equal(
				Main.layoutManager.handlerCount(),
				0,
				"layoutManager handler leaked",
			);
		});

		it("puts every dock icon back exactly as it found it", () => {
			// The one thing that could outlive the extension.
			const { ext } = enableExtension({
				"cat-count": 6,
				"mouse-attraction": 0,
				"sleep-after": 0,
			});
			tick(600);
			const inner = Main.layoutManager.uiGroup
				.get_children()
				.filter((c) => c.name === "dash")
				.flatMap((d) =>
					(d as unknown as { _box: { get_children(): unknown[] } })._box
						.get_children()
						.map(
							(item) =>
								(
									item as {
										child: { icon: { icon: { rotation_angle_z: number } } };
									}
								).child.icon.icon,
						),
				);
			ext.disable();
			for (const icon of inner) assert.equal(icon.rotation_angle_z, 0);
		});

		it("reports no teardown failures", () => {
			const { ext } = enableExtension();
			tick(20);
			ext.disable();
			assert.deepEqual(testEnv().loggedErrors, []);
		});

		it("is safe on an extension that never enabled", () => {
			const ext = new TaskbarCatsExtension(METADATA);
			assert.doesNotThrow(() => ext.disable());
		});

		it("can be enabled again afterwards", () => {
			const { ext } = enableExtension({ "cat-count": 2 });
			ext.disable();
			(ext as unknown as { __settings: unknown }).__settings = new Settings({
				...DEFAULTS,
				"cat-count": 3,
			});
			ext.enable();
			Gio.__finishReads();
			assert.equal(catActors().length, 3);
			assert.equal(GLib.__sources().length, 1);
			ext.disable();
		});
	});
});
