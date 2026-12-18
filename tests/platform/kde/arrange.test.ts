import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

import {
	ARRANGE_EMPTY_HINT,
	ARRANGE_HINT,
	ARRANGE_TIMEOUT,
	percentAt,
} from "../../../src/core/arrange.ts";
import { ACTIVE_INTERVAL_MS } from "../../../src/core/colony.ts";
import { AUTO_POSITION, INT_SETTINGS } from "../../../src/core/config.ts";
import { type Prop, pinnedX } from "../../../src/core/props.ts";
import type { App, Scene } from "../../../src/platform/kde/app.ts";
import {
	type Arranging,
	TOOLBAR_GAP,
	toolbarPlace,
} from "../../../src/platform/kde/arranging.ts";
import type { DesktopFacts } from "../../../src/platform/kde/desktop.ts";
import { TickGuard } from "../../../src/platform/kde/guard.ts";
import type { Row } from "../../../src/platform/kde/rows.ts";
import { makeCats, seeded } from "../../support/core/harness.ts";
import {
	A,
	appWindow,
	B,
	desktop,
	type FakeHost,
	fakeHost,
	makeApp,
	panel,
	run,
} from "../../support/kde/harness.ts";

const PLAIN = desktop([A], [panel(A)]);
/** What a piece measures on a panel without any buttons: as high as it is. */
const SIZE = 62;
/** On every piece of furniture, as far down as it goes. */
const LOW = 700;

/** The same luck for every test, so that none fails by chance. */
beforeEach(() => {
	Math.random = seeded(1);
});

/** An App that is arranging, and a hand to do it with. */
class Bench {
	readonly host: FakeHost;
	readonly app: App;
	/** The desktop as it is now, without the pointer. */
	facts: DesktopFacts;
	scene: Scene;
	private _pointer = { x: 5, y: 5 };

	constructor(
		settings: Record<string, unknown> = { "bed-count": 1 },
		facts = PLAIN,
	) {
		this.host = fakeHost();
		this.facts = facts;
		this.app = makeApp(this.host, { cats: makeCats(1), ...settings });
		this.scene = this.tick();
		this.app.setArranging(true);
		this.tick();
		this.host.saved.settings.length = 0;
	}

	get arranging(): Arranging {
		assert.ok(this.scene.arranging);
		return this.scene.arranging;
	}

	/** What was stored last, under its name in the file. */
	get stored(): Record<string, unknown> {
		const text = this.host.saved.settings.at(-1);
		assert.ok(text, "nothing was stored");
		return JSON.parse(text);
	}

	get saves(): number {
		return this.host.saved.settings.length;
	}

	prop(at = 0): Prop {
		const prop = this.app.colony.props[at];
		assert.ok(prop);
		return prop;
	}

	tick(ticks = 1): Scene {
		const facts = { ...this.facts, pointer: this._pointer };
		this.scene = run(this.app, this.host, facts, ticks);
		return this.scene;
	}

	/** Move the pointer, across all screens. */
	to(x: number, y = LOW): void {
		this._pointer = { x, y };
		this.tick();
	}

	by(dx: number): void {
		this.to(this._pointer.x + dx, this._pointer.y);
	}

	press(): void {
		this.app.press(this._pointer.x, this._pointer.y);
	}

	click(): void {
		this.press();
		this.tick(3);
		this.app.release();
	}

	/** Take hold of a piece and move it, without letting go. */
	drag(at: number, dx: number): void {
		this.to(this.prop(at).x);
		this.press();
		this.by(dx);
	}
}

describe("arranging", () => {
	it("is off until it is asked for, and ticks faster while it is on", () => {
		const host = fakeHost();
		const app = makeApp(host, { "bed-count": 1 });
		let scene = run(app, host, PLAIN);
		assert.equal(app.arranging, false);
		assert.equal(scene.arranging, null);
		assert.equal(scene.interval, ACTIVE_INTERVAL_MS);

		app.setArranging(true);
		scene = run(app, host, PLAIN);
		assert.equal(app.arranging, true);
		assert.ok(scene.arranging);
		assert.equal(scene.interval, 16);

		app.setArranging(false);
		scene = run(app, host, PLAIN);
		assert.equal(app.arranging, false);
		assert.equal(scene.arranging, null);
		assert.equal(scene.interval, ACTIVE_INTERVAL_MS);
	});

	it("keeps ticking fast while every cat sleeps", () => {
		const bench = new Bench({ "bed-count": 1, "mouse-interval": 0 });
		const { app } = bench;
		for (let i = 0; i < 20_000 && !app.colony.allAsleep(); i++) {
			app.setArranging(true);
			bench.tick();
		}
		assert.equal(app.colony.allAsleep(), true);
		assert.equal(bench.scene.interval, 16);
	});

	it("does nothing while the cats are not shown", () => {
		const ways: [string, (app: App) => DesktopFacts][] = [
			[
				"by the user",
				(app) => {
					app.hidden = true;
					return PLAIN;
				},
			],
			["panel", () => desktop([A], [panel(A, 62, { hidden: true })])],
			["no screen", () => desktop([], [])],
		];
		for (const [what, hide] of ways) {
			const host = fakeHost();
			const app = makeApp(host, { "bed-count": 1 });
			run(app, host, PLAIN);
			run(app, host, hide(app));
			app.setArranging(true);
			assert.equal(app.arranging, false, what);
			app.hidden = false;
			assert.equal(run(app, host, PLAIN).arranging, null, what);
		}
		const host = fakeHost();
		const app = makeApp(host);
		app.setArranging(true);
		assert.equal(app.arranging, false, "before the first tick");
		run(app, host, PLAIN);
		app.hidden = true;
		app.setArranging(true);
		assert.equal(app.arranging, false, "hidden since the last tick");
	});

	it("takes no notice of the mouse while it is off", () => {
		const bench = new Bench();
		bench.app.setArranging(false);
		const { x } = bench.prop();
		bench.drag(0, 200);
		bench.app.release();
		assert.equal(bench.prop().x, x);
		assert.equal(bench.saves, 0);
	});

	describe("the handle", () => {
		it("lies over the furniture under the pointer, and nowhere else", () => {
			const bench = new Bench();
			const { x } = bench.prop();
			bench.to(x + 20);
			assert.deepEqual(bench.arranging.handle, {
				x: Math.round(x - SIZE / 2),
				y: 720 - SIZE,
				w: SIZE,
				h: SIZE,
			});
			bench.to(x + SIZE / 2 + 2);
			assert.equal(bench.arranging.handle, null);
			bench.to(x, 720 - SIZE - 2);
			assert.equal(bench.arranging.handle, null);
		});

		it("goes along with the piece that is held, wherever the pointer is", () => {
			const bench = new Bench({ "bed-count": 2 });
			const start = bench.prop().x;
			bench.drag(0, 100);
			for (const [x, y] of [
				[start + 150, 300],
				[start + 200, -4000],
				[bench.prop(1).x, LOW],
			] as const) {
				bench.to(x, y);
				assert.equal(bench.prop().x, x);
				assert.equal(bench.arranging.handle?.x, Math.round(x - SIZE / 2));
				assert.equal(bench.arranging.handle?.y, 720 - SIZE);
			}
		});

		it("is in KWin's positions on a second screen, and outlines are not", () => {
			const bench = new Bench(
				{ "bed-count": 1 },
				desktop([A, B], [panel(B)], {}),
			);
			const { x } = bench.prop();
			bench.to(1280 + x);
			const left = Math.round(x - SIZE / 2);
			const { handle, outlines, toolbar } = bench.arranging;
			assert.equal(handle?.x, 1280 + left);
			assert.equal(handle?.y, 720 - SIZE);
			assert.deepEqual(outlines, [
				{
					rect: { x: left, y: bench.scene.strip.h - SIZE, w: SIZE, h: SIZE },
					pinned: false,
				},
			]);
			assert.equal(toolbar.centreX, 1280 + 640);
		});
	});

	describe("under a popup", () => {
		const popup = { x: 784, y: 64, w: 480, h: 640 };
		/** On furniture that reaches out from under it, below its lower edge. */
		const BELOW = 710;

		it("the handle leaves the click to the popup", () => {
			const bench = new Bench({ "bed-count": 1, "bed-positions": [80] });
			bench.to(1024, 690);
			assert.ok(bench.arranging.handle);
			bench.facts = { ...PLAIN, popups: [popup] };
			bench.tick();
			assert.equal(bench.arranging.handle, null);
			assert.equal(bench.arranging.outlines.length, 1, "it is still shown");
			bench.facts = PLAIN;
			bench.tick();
			assert.ok(bench.arranging.handle, "once the popup is gone");
		});

		it("the rest can still be arranged", () => {
			const bench = new Bench({ "bed-count": 2, "bed-positions": [20, 80] });
			bench.facts = { ...PLAIN, popups: [popup] };
			bench.to(1024, BELOW);
			assert.ok(bench.arranging.handle, "where it reaches out");
			bench.drag(0, 100);
			assert.ok(bench.arranging.handle);
			bench.to(1000, 300);
			assert.ok(bench.arranging.handle, "held, so it may cross the popup");
			assert.equal(bench.prop(0).x, 1000);
			bench.app.release();
			assert.deepEqual(bench.stored["bed-positions"], [78, 80]);
		});
	});

	describe("a drag", () => {
		it("stores where the piece was let go, once", () => {
			const bench = new Bench({ "bed-count": 2 });
			const { x } = bench.prop(1);
			bench.drag(1, -100);
			bench.by(-100);
			assert.equal(bench.prop(1).x, x - 200, "follows at once");
			assert.equal(bench.saves, 0);
			bench.app.release();
			const percent = percentAt(x - 200, { min: 0, max: 1280 });
			assert.deepEqual(bench.stored["bed-positions"], [AUTO_POSITION, percent]);
			bench.tick(10);
			assert.equal(bench.saves, 1);
			assert.deepEqual(
				bench.arranging.outlines.map(({ pinned }) => pinned),
				[false, true],
			);
		});

		it("works for every kind of furniture", () => {
			const bench = new Bench({
				"bed-count": 1,
				"scratcher-count": 1,
				"bowl-count": 1,
			});
			const keys = { bed: "bed", scratcher: "scratcher", bowl: "bowl" };
			for (const i of [0, 1, 2]) {
				bench.to(5, 5);
				bench.drag(i, 40);
				bench.app.release();
				const key = `${keys[bench.prop(i).kind]}-positions`;
				assert.equal((bench.stored[key] as number[]).length, 1, key);
			}
		});

		it("goes on when the pointer leaves the strip and the screen", () => {
			const bench = new Bench({ "bed-count": 1 }, desktop([A, B], [panel(A)]));
			bench.drag(0, 100);
			bench.to(2000, 10);
			assert.equal(bench.prop().x, 1280 - SIZE / 2);
			assert.equal(bench.arranging.handle?.x, 1280 - SIZE);
			bench.app.release();
			assert.deepEqual(bench.stored["bed-positions"], [98]);
		});

		it("puts the piece back when it ends up where it was pinned", () => {
			const bench = new Bench({ "bed-count": 1, "bed-positions": [50] });
			bench.drag(0, 5);
			assert.equal(bench.prop().x, 645);
			bench.app.release();
			bench.tick();
			assert.equal(bench.prop().x, 640);
			assert.equal(bench.saves, 0);
		});

		it("shows in the settings, with Auto off", () => {
			const bench = new Bench();
			const { popup } = bench.app;
			const row = popup.sections
				.flatMap(({ rows }) => rows)
				.find(({ kind }) => kind === "position") as Row;
			assert.equal(popup.value(row), AUTO_POSITION);
			const before = popup.revision;
			bench.drag(0, -60);
			bench.app.release();
			assert.deepEqual([popup.value(row)], bench.stored["bed-positions"]);
			assert.ok(popup.revision > before);
		});

		it("does not jump when furniture is laid out again in the middle of it", () => {
			const bench = new Bench({ "bed-count": 2 });
			bench.drag(1, -50);
			const { x } = bench.prop(1);
			// The first button there is moves all of the furniture.
			const icon = { x: 900, y: 666, w: 46, h: 46 };
			bench.facts = desktop([A], [panel(A), appWindow(A, { icon })]);
			bench.tick();
			assert.equal(bench.prop(1).x, x);
			bench.app.setArranging(false);
			const given = bench.prop(1).x;

			const fresh = new Bench({ "bed-count": 2 }, bench.facts);
			assert.equal(given, fresh.prop(1).x, "back where it belongs now");
		});
	});

	describe("a click", () => {
		/** The first button there is moves all of the furniture. */
		const BUTTON = desktop(
			[A],
			[panel(A), appWindow(A, { icon: { x: 900, y: 666, w: 46, h: 46 } })],
		);
		const placed = (bench: Bench) =>
			new Bench({ "bed-count": 2 }, bench.facts).prop(1).x;

		it("leaves the piece in its new place when all is laid out again", () => {
			const bench = new Bench({ "bed-count": 2 });
			const { x } = bench.prop(1);
			bench.to(x);
			bench.press();
			bench.facts = BUTTON;
			bench.tick();
			bench.app.release();
			bench.tick();
			assert.notEqual(placed(bench), x);
			assert.equal(bench.prop(1).x, placed(bench));
			assert.equal(bench.saves, 0);
		});

		it("leaves it there as well when it is the second of two", () => {
			const bench = new Bench({ "bed-count": 2 });
			bench.to(bench.prop(1).x);
			bench.click();
			bench.press();
			bench.facts = BUTTON;
			bench.tick();
			bench.app.release();
			bench.tick();
			assert.equal(bench.prop(1).x, placed(bench));
		});

		it("changes nothing", () => {
			const bench = new Bench();
			bench.to(bench.prop().x);
			bench.click();
			bench.tick(100);
			assert.equal(bench.saves, 0);
		});

		it("twice within 0.4 s hands the piece back to Auto", () => {
			const bench = new Bench({ "bed-count": 1, "bed-positions": [20] });
			bench.to(bench.prop().x);
			bench.click();
			bench.tick(5);
			bench.click();
			assert.deepEqual(bench.stored["bed-positions"], [AUTO_POSITION]);
			bench.tick();
			assert.equal(bench.arranging.outlines[0]?.pinned, false);
		});

		it("twice, but slowly, does not", () => {
			const bench = new Bench({ "bed-count": 1, "bed-positions": [20] });
			bench.to(bench.prop().x);
			bench.click();
			bench.tick(40);
			bench.click();
			assert.equal(bench.saves, 0);
		});

		it("twice, with the clock set back in between, does not", () => {
			const bench = new Bench({ "bed-count": 1, "bed-positions": [20] });
			bench.to(bench.prop().x);
			bench.click();
			bench.host.time -= 3_600_000;
			bench.tick(40);
			bench.click();
			assert.equal(bench.saves, 0);
		});
	});

	describe("a release that is never reported", () => {
		it("ends with the next press, which puts the piece down there", () => {
			const bench = new Bench();
			bench.drag(0, 100);
			bench.by(60);
			const roam = { min: 0, max: 1280 };
			const percent = percentAt(bench.prop().x, roam);
			bench.press();
			assert.deepEqual(bench.stored["bed-positions"], [percent]);
			bench.tick();
			bench.app.release();
			bench.by(200);
			assert.equal(bench.prop().x, pinnedX(percent, roam, SIZE));
			assert.equal(bench.saves, 1);
		});

		it("puts the piece back when the press is cancelled instead", () => {
			const bench = new Bench();
			const { x } = bench.prop();
			bench.drag(0, 100);
			bench.app.cancelPress();
			bench.by(60);
			assert.equal(bench.prop().x, x);
			assert.equal(bench.app.arranging, true);
			bench.app.release();
			assert.equal(bench.saves, 0);
			bench.drag(0, 100);
			assert.equal(bench.prop().x, x + 100, "the next press works");
		});

		it("ends with the timeout, and nothing is stored", () => {
			const bench = new Bench();
			const { x } = bench.prop();
			bench.drag(0, 100);
			bench.tick(ARRANGE_TIMEOUT * 63);
			assert.equal(bench.app.arranging, false);
			assert.equal(bench.prop().x, x);
			assert.equal(bench.saves, 0);
		});
	});

	describe("Reset all", () => {
		it("hands every piece back to Auto, with one save", () => {
			const bench = new Bench({
				"bed-count": 1,
				"scratcher-count": 1,
				"bowl-count": 1,
				"bed-positions": [10],
				"scratcher-positions": [50],
				"bowl-positions": [90],
			});
			assert.ok(bench.arranging.outlines.every(({ pinned }) => pinned));
			bench.app.resetAll();
			for (const key of ["bed", "scratcher", "bowl"])
				assert.deepEqual(bench.stored[`${key}-positions`], []);
			assert.equal(bench.saves, 1);
			bench.tick();
			assert.ok(bench.arranging.outlines.every(({ pinned }) => !pinned));
		});

		it("also puts back a piece that is still held", () => {
			const bench = new Bench();
			const { x } = bench.prop();
			bench.drag(0, 200);
			bench.app.resetAll();
			bench.by(50);
			assert.equal(bench.prop().x, x);
			bench.app.release();
			assert.equal(bench.saves, 0);
		});
	});

	describe("ends by itself", () => {
		it("after two minutes without a press", () => {
			const bench = new Bench();
			const ticks = Math.floor((ARRANGE_TIMEOUT * 1000) / 16);
			bench.tick(ticks - 10);
			assert.equal(bench.app.arranging, true);
			bench.tick(20);
			assert.equal(bench.app.arranging, false);
			assert.equal(bench.scene.arranging, null);
		});

		it("two minutes after the last press", () => {
			const bench = new Bench();
			const ticks = Math.floor((ARRANGE_TIMEOUT * 1000) / 16);
			bench.tick(ticks - 100);
			bench.to(bench.prop().x);
			bench.click();
			bench.tick(ticks - 100);
			assert.equal(bench.app.arranging, true);
		});

		const ways: Record<string, (bench: Bench) => void> = {
			"when the user hides the cats": ({ app }) => {
				app.hidden = true;
			},
			"when the panel hides": (bench) => {
				bench.facts = desktop([A], [panel(A, 62, { hidden: true })]);
			},
			"when something goes fullscreen": (bench) => {
				const frame = A.rect;
				const film = appWindow(A, { fullScreen: true, frame });
				bench.facts = desktop([A], [panel(A), film]);
			},
			"when all screens are gone": (bench) => {
				bench.facts = desktop([], [panel(A)]);
			},
		};
		for (const [when, end] of Object.entries(ways))
			it(`${when}, in the middle of a drag, and stays ended`, () => {
				const bench = new Bench({ "bed-count": 2 });
				const { app } = bench;
				const xs = app.colony.props.map(({ x }) => x);
				bench.drag(0, 200);
				const { revision } = app.popup;
				end(bench);
				bench.tick();
				assert.equal(app.arranging, false);
				assert.equal(bench.scene.arranging, null);
				assert.ok(app.popup.revision > revision, "the settings are told");
				app.release();

				app.hidden = false;
				bench.facts = PLAIN;
				bench.by(50);
				assert.equal(bench.scene.visible, true);
				assert.equal(bench.scene.arranging, null);
				assert.deepEqual(
					app.colony.props.map(({ x }) => x),
					xs,
					"all of it is where it was",
				);
				assert.equal(bench.saves, 0);
			});
	});

	it("drops a held piece when the panel moves to another screen", () => {
		const bench = new Bench({ "bed-count": 1 }, desktop([A, B], [panel(A)]));
		bench.drag(0, 100);
		bench.facts = desktop([A, B], [panel(B)]);
		bench.tick();
		bench.by(40);
		bench.app.release();
		assert.equal(bench.app.arranging, true);
		assert.equal(bench.saves, 0);
	});

	it("drops a piece without storing it when its kind is removed", () => {
		for (const ticks of [0, 1]) {
			const bench = new Bench();
			bench.drag(0, 200);
			bench.app.store.update({ beds: 0 });
			assert.equal(bench.saves, 1);
			if (ticks) {
				bench.tick(ticks);
				assert.equal(bench.arranging.handle, null, "nothing to hold");
			}
			bench.app.release();
			bench.tick();
			assert.deepEqual(bench.stored["bed-positions"], []);
			assert.equal(bench.saves, 1);
			assert.deepEqual(bench.arranging.outlines, []);
			assert.equal(bench.arranging.handle, null);
			assert.equal(bench.arranging.hint, ARRANGE_EMPTY_HINT);
		}
	});

	it("stores nothing that is half dragged when the script goes away", () => {
		const bench = new Bench();
		bench.drag(0, 200);
		bench.app.destroy();
		bench.app.release();
		assert.equal(bench.app.arranging, false);
		assert.equal(bench.saves, 0);
	});

	it("stores nothing that is half dragged after a stop by the guard", () => {
		const bench = new Bench();
		const { app, host } = bench;
		const { x } = bench.prop();
		// As Cats.qml's leave() does. The rest of it only concerns windows.
		const guard = new TickGuard(host.log, host.now, () => app.popup.closed());
		bench.drag(0, 200);
		for (let i = 0; i < 3; i++)
			guard.run(() => {
				throw new Error("broken");
			});
		assert.equal(guard.stopped, true);
		guard.once("letting go", () => app.release());
		assert.equal(bench.saves, 0);

		// Once the script is unloaded, which may be much later.
		const bed = bench.prop();
		app.destroy();
		assert.equal(app.arranging, false);
		assert.equal(bed.x, x);
		assert.equal(bench.saves, 0);
	});

	describe("from the settings", () => {
		it("starts, and says whether it did", () => {
			const host = fakeHost();
			const app = makeApp(host);
			run(app, host, PLAIN);
			const { popup } = app;
			assert.equal(popup.arranging, false);
			const before = popup.revision;
			assert.equal(popup.arrange(), true);
			assert.equal(app.arranging, true);
			assert.equal(popup.arranging, true);
			assert.ok(popup.revision > before);

			app.hidden = true;
			run(app, host, PLAIN);
			assert.equal(popup.arranging, false);
			assert.equal(popup.arrange(), false);
		});
	});

	describe("the toolbar", () => {
		it("says what to do, and what to add when there is nothing", () => {
			assert.equal(new Bench().arranging.hint, ARRANGE_HINT);
			assert.equal(new Bench({}).arranging.hint, ARRANGE_EMPTY_HINT);
		});

		it("stands over the middle of the screen, above the tallest piece", () => {
			const { toolbar } = new Bench().arranging;
			assert.deepEqual(toolbar, {
				centreX: 640,
				bottom: 720 - SIZE - TOOLBAR_GAP,
			});
		});

		it("stands where it would over a piece when there is none", () => {
			const { toolbar } = new Bench({}).arranging;
			assert.equal(toolbar.bottom, 720 - SIZE - TOOLBAR_GAP);
		});

		it("goes where it was told, with whole numbers", () => {
			const strip = { x: 100, y: 500, w: 1000, h: 220 };
			const at = { centreX: 600, bottom: 650 };
			assert.deepEqual(toolbarPlace(at, { w: 401, h: 40 }, strip), {
				x: 400,
				y: 610,
			});
		});

		it("never leaves the strip, and so not the screen", () => {
			const strip = { x: 1280, y: 500, w: 400, h: 220 };
			const at = { centreX: 1480, bottom: 520 };
			assert.deepEqual(toolbarPlace(at, { w: 390, h: 60 }, strip), {
				x: 1285,
				y: 500,
			});
			assert.deepEqual(toolbarPlace(at, { w: 600, h: 60 }, strip), {
				x: 1280,
				y: 500,
			});
		});
	});

	it("outlines all the furniture there can be", () => {
		const { beds, scratchers, bowls } = INT_SETTINGS;
		const bench = new Bench({
			[beds.key]: beds.max,
			[scratchers.key]: scratchers.max,
			[bowls.key]: bowls.max,
		});
		assert.equal(
			bench.arranging.outlines.length,
			beds.max + scratchers.max + bowls.max,
		);
	});
});
