import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

import {
	ACTIVE_INTERVAL_MS,
	DROWSY_INTERVAL_MS,
} from "../../../src/core/colony.ts";
import type { App } from "../../../src/platform/kde/app.ts";
import type { DesktopFacts } from "../../../src/platform/kde/desktop.ts";
import { TickGuard } from "../../../src/platform/kde/guard.ts";
import { JOBS_PER_FRAME } from "../../../src/platform/kde/sprites.ts";
import { makeCats, makeSettings, seeded } from "../../support/core/harness.ts";
import {
	A,
	appWindow,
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

const fullscreen = appWindow(A, { fullScreen: true, frame: A.rect });

/** Apps with a button each, at these places along the panel. */
function withButtons(...at: number[]): DesktopFacts {
	const apps = at.map((x, i) =>
		appWindow(A, { id: `app-${i}`, icon: { x, y: 666, w: 46, h: 46 } }),
	);
	return desktop([A], [panel(A), ...apps]);
}

/** The same luck for every test, so that none fails by chance. */
beforeEach(() => {
	Math.random = seeded(1);
});

function places(host: FakeHost): number[] {
	return host.cats().map((cat) => cat.x);
}

describe("App", () => {
	it("draws three cats in a strip along the bottom of the panel's screen", () => {
		const host = fakeHost();
		const app = makeApp(host);
		const scene = run(app, host, PLAIN);
		assert.deepEqual(scene, {
			visible: true,
			interval: ACTIVE_INTERVAL_MS,
			strip: { x: 0, y: 720 - 238, w: 1280, h: 238 },
			arranging: null,
		});
		assert.equal(app.colony.cats.length, 3);
		assert.equal(host.cats().length, 3);
	});

	it("stands the cats on the bottom of the strip", () => {
		const host = fakeHost();
		run(makeApp(host), host, PLAIN, 10);
		for (const cat of host.cats()) assert.equal(cat.y + cat.height, 238);
	});

	it("keeps the strip to the cats when there is no panel", () => {
		const host = fakeHost();
		const { strip } = run(makeApp(host), host, desktop([A], []));
		assert.deepEqual(strip, { x: 0, y: 720 - 176, w: 1280, h: 176 });
	});

	it("draws in the strip's own space on a second screen", () => {
		const host = fakeHost();
		const app = makeApp(host);
		const facts = desktop([A, B], [panel(B)], {
			pointer: { x: 1280 + 1270, y: 700 },
		});
		for (let i = 0; i < 600; i++) {
			const { strip } = run(app, host, facts);
			assert.equal(strip.x, 1280);
			for (const cat of host.cats()) {
				assert.ok(cat.x >= 0, `drawn at ${cat.x}`);
				assert.ok(cat.x + cat.width <= 1280, `drawn at ${cat.x}`);
			}
		}
	});

	it("lets a cat claw a button on a second screen", () => {
		const host = fakeHost();
		const app = makeApp(host);
		const icon = { x: 1280 + 600, y: 666, w: 46, h: 46 };
		const facts = desktop([A, B], [panel(B), appWindow(B, { icon })]);
		let clawed = false;
		for (let i = 0; i < 20_000 && !clawed; i++) {
			run(app, host, facts);
			const target = app.colony.cats.find((cat) => cat.scratchTarget);
			if (!target) continue;
			clawed = true;
			assert.equal(target.scratchTarget?.handle, "app");
			assert.ok(target.x > 590 && target.x < 656, `clawing at ${target.x}`);
		}
		assert.ok(clawed);
	});

	it("makes the cats as high as the panel until there is a button", () => {
		const host = fakeHost();
		const app = makeApp(host);
		run(app, host, PLAIN);
		assert.deepEqual(
			host.cats().map((cat) => cat.height),
			[62, 62, 62],
		);
		const icon = { x: 600, y: 666, w: 54, h: 46 };
		run(app, host, desktop([A], [panel(A), appWindow(A, { icon })]));
		assert.deepEqual(
			host.cats().map((cat) => cat.height),
			[46, 46, 46],
		);
	});

	it("goes by how wide a panel down the side is", () => {
		const host = fakeHost();
		const side = panel(A, 62, { frame: { x: 0, y: 0, w: 50, h: 720 } });
		const { strip } = run(makeApp(host), host, desktop([A], [side]));
		assert.equal(strip.h, 176);
		assert.equal(host.cats()[0]?.height, 50);
	});

	it("says when the cats are asleep, and then wants fewer ticks", () => {
		const host = fakeHost();
		const app = makeApp(host, { cats: makeCats(2), "mouse-interval": 0 });
		let scene = run(app, host, PLAIN);
		for (let i = 0; i < 20_000 && !app.colony.allAsleep(); i++)
			scene = run(app, host, PLAIN);
		assert.equal(scene.interval, DROWSY_INTERVAL_MS);
		assert.equal(scene.visible, true);
	});

	describe("hiding", () => {
		const cases = {
			"the user hides them": (app: ReturnType<typeof makeApp>) => {
				app.hidden = true;
				return PLAIN;
			},
			"something is fullscreen": () => desktop([A], [panel(A), fullscreen]),
			"the panel is hidden": () =>
				desktop([A], [panel(A, 62, { hidden: true })]),
			"all screens are gone": () => desktop([], [panel(A)]),
		};
		for (const [what, hide] of Object.entries(cases))
			it(`waits where it is while ${what}`, () => {
				const host = fakeHost();
				const app = makeApp(host);
				run(app, host, PLAIN, 200);
				const cats = [...app.colony.cats];
				const before = places(host);

				const facts = hide(app);
				for (let i = 0; i < 10; i++) {
					const scene = run(app, host, facts);
					assert.equal(scene.visible, false);
					assert.equal(scene.interval, DROWSY_INTERVAL_MS);
				}
				assert.deepEqual(places(host), before);

				app.hidden = false;
				assert.equal(run(app, host, PLAIN).visible, true);
				assert.deepEqual([...app.colony.cats], cats);
				places(host).forEach((x, i) => {
					assert.ok(
						Math.abs(x - (before[i] as number)) <= 2,
						`from ${before[i]} to ${x}`,
					);
				});
			});

		it("starts without any screen", () => {
			const host = fakeHost();
			const app = makeApp(host);
			assert.equal(run(app, host, desktop([], []), 10).visible, false);
			assert.equal(run(app, host, PLAIN).visible, true);
			assert.equal(app.colony.cats.length, 3);
		});
	});

	describe("dressing", () => {
		it("shows no cat before its look is whole, and all of them after", async () => {
			const host = fakeHost();
			const app = makeApp(host);
			run(app, host, PLAIN);
			assert.equal(app.dressing, true);
			assert.equal(app.compose(), true);
			await turn();
			run(app, host, PLAIN);
			for (const cat of host.cats()) assert.deepEqual(cat.sources, []);

			await dress(app);
			assert.equal(app.dressing, false);
			run(app, host, PLAIN);
			for (const cat of host.cats())
				assert.match(String(cat.source), /^data:image\/svg\+xml,%3Csvg/);
		});

		it("never empties a picture while a cat changes its fur", async () => {
			const host = fakeHost();
			const app = makeApp(host);
			run(app, host, PLAIN);
			await dress(app);
			run(app, host, PLAIN);
			const [before] = host.cats().map((cat) => cat.source);

			const cats = makeCats(3, [{ fur: "white" }]);
			const bounds = { roam: { min: 0, max: 1280 }, floorY: 238 };
			app.colony.sync(makeSettings({ cats }), [], bounds);
			assert.equal(app.dressing, true);
			for (let i = 0; app.compose(); i++) {
				await turn();
				run(app, host, PLAIN);
				assert.ok(i < 10_000);
			}
			run(app, host, PLAIN);
			for (const cat of host.cats())
				for (const source of cat.sources)
					assert.match(String(source), /^data:image/);
			assert.notEqual(host.cats()[0]?.source, before);
		});

		it("dresses a cat plainly, and says so, when art is missing", async () => {
			const host = fakeHost();
			const { svgs, manifest } = host.art;
			host.art = { manifest, svgs: { ...svgs, "tails/long/walk_0.svg": "" } };
			const app = makeApp(host, { cats: makeCats(1, [{ tail: "long" }]) });
			run(app, host, PLAIN);
			await dress(app);
			run(app, host, PLAIN);
			assert.match(String(host.cats()[0]?.source), /^data:image/);
			assert.equal(host.logged.length, 1);
		});
	});

	it("composes only so many frames at a time, however many wait for one file", async () => {
		let composed = 0;
		const host = fakeHost({
			art: watchedArt(() => composed++),
			flags: { crowd: true, fault: null },
		});
		const app = makeApp(host);
		run(app, host, PLAIN);
		await turn();
		assert.equal(composed, 0, "composed outside compose()");
		const { animations } = host.art.manifest;
		const frames = Object.values(animations).reduce((sum, n) => sum + n, 0);
		for (let more = true; more; ) {
			const before: number = composed;
			more = app.compose();
			const inside: number = composed - before;
			await turn();
			assert.equal(composed - before, inside, "composed outside compose()");
			assert.ok(inside <= JOBS_PER_FRAME, `composed ${inside} at once`);
		}
		assert.equal(composed, 8 * frames);
	});

	it("composes fewer frames at a time when each takes long", async () => {
		let composed = 0;
		const host = fakeHost({
			art: watchedArt(() => {
				composed++;
				host.time += 3;
			}),
		});
		const app = makeApp(host);
		run(app, host, PLAIN);
		await turn();
		app.compose();
		assert.equal(composed, 3);
	});

	it("shares the same few frames with the popup's previews, cats first", async () => {
		const made: string[] = [];
		const host = fakeHost();
		host.art = watchedArt((path) => made.push(path));
		const app = makeApp(host, { cats: makeCats(1) });
		run(app, host, PLAIN);
		app.popup.opened();
		await turn();
		const { walk = 0, ...others } = host.art.manifest.animations;
		const frames = Object.values(others).reduce((sum, n) => sum + n, walk);
		for (let more = true; more; ) {
			const before = made.length;
			more = app.compose();
			assert.ok(made.length - before <= JOBS_PER_FRAME);
			await turn();
		}
		// The popup's are the last of them, and only of the one animation.
		assert.equal(made.length, frames + walk);
		for (const path of made.slice(frames)) assert.match(path, /walk_/);
	});

	it("composes fewer of the previews at a time when each takes long", async () => {
		let composed = 0;
		const host = fakeHost({
			art: watchedArt(() => {
				composed++;
				host.time += 3;
			}),
		});
		const app = makeApp(host);
		app.popup.opened();
		await turn();
		app.compose();
		assert.equal(composed, 3);
	});

	it("leaves when composing is slow, though every tick is quick", async () => {
		let composed = 0;
		const host = fakeHost({
			art: watchedArt(() => {
				composed++;
				host.time += 60;
			}),
		});
		const app = makeApp(host);
		const guard = new TickGuard(host.log, host.now);
		for (let i = 0; i < 1000 && !guard.stopped; i++) {
			guard.run(() => app.tick(PLAIN));
			guard.run(() => app.compose(), "dressing the cats");
			await turn();
		}
		assert.equal(guard.stopped, true);
		assert.match(host.logged.join(), /dressing the cats took over 50 ms/);
		assert.equal(composed, 10, "one for each slow call");
	});

	describe("settings", () => {
		it("uses the stored ones", () => {
			const host = fakeHost();
			const app = makeApp(host, { cats: makeCats(2) });
			run(app, host, PLAIN);
			assert.deepEqual(
				app.colony.cats.map((cat) => cat.name),
				["Cat 1", "Cat 2"],
			);
		});

		it("uses the defaults when they cannot be read", () => {
			const host = fakeHost();
			const app = makeApp(host, "{ not json");
			run(app, host, PLAIN);
			assert.equal(app.colony.cats.length, 3);
			assert.deepEqual(host.saved.settings, []);
		});

		it("has the same cats the next time", () => {
			const host = fakeHost();
			const cats = makeApp(host).store.settings.cats;
			assert.equal(host.saved.settings.length, 1);
			const next = makeApp(fakeHost(), host.saved.settings[0]);
			assert.deepEqual(next.store.settings.cats, cats);
		});

		it("gives the colony a change while it runs", () => {
			const host = fakeHost();
			const app = makeApp(host, { cats: makeCats(2) });
			run(app, host, PLAIN, 10);
			const [first] = app.colony.cats;

			app.store.update({ beds: 2, cats: makeCats(3, [{ name: "Bean" }]) });
			run(app, host, PLAIN);
			assert.equal(app.colony.beds.length, 2);
			assert.equal(app.colony.cats.length, 3);
			assert.equal(app.colony.cats[0], first, "the same cat");
			assert.equal(first?.name, "Bean");

			app.store.update({ beds: 0 });
			run(app, host, PLAIN);
			assert.equal(app.colony.beds.length, 0);
		});

		it("gives the colony a change made while it is hidden", () => {
			const host = fakeHost();
			const app = makeApp(host);
			run(app, host, PLAIN);
			app.hidden = true;
			app.store.update({ beds: 2 });
			run(app, host, PLAIN, 3);
			app.hidden = false;
			run(app, host, PLAIN);
			assert.equal(app.colony.beds.length, 2);
		});

		it("starts a crowd of eight different cats when built for it", () => {
			const host = fakeHost({ flags: { crowd: true, fault: null } });
			const app = makeApp(host, { cats: makeCats(1) });
			run(app, host, PLAIN);
			assert.equal(app.colony.cats.length, 8);
			assert.equal(new Set(app.colony.cats.map((cat) => cat.look)).size, 8);
		});

		it("saves nothing at all for a crowd", () => {
			const host = fakeHost({ flags: { crowd: true, fault: null } });
			const app = makeApp(host);
			run(app, host, withButtons(600), 300);
			app.store.update({ beds: 2 });
			run(app, host, withButtons(600), 300);
			assert.equal(app.colony.beds.length, 2);
			assert.deepEqual(host.saved, { settings: [], buttons: [] });
		});
	});

	describe("the last buttons", () => {
		const SETTINGS = { cats: makeCats(2), "bed-count": 3 };
		const sizes = (app: App) =>
			[...app.colony.cats, ...app.colony.props].map((it) => it.iconSize);
		const beds = (app: App) => app.colony.beds.map((bed) => bed.x);

		it("keep the cats' size and the beds' place, also after a restart", () => {
			const host = fakeHost();
			const app = makeApp(host, SETTINGS);
			run(app, host, withButtons(500, 550, 600), 200);
			const before = { sizes: sizes(app), beds: beds(app) };
			assert.deepEqual(before.sizes, Array(5).fill(46));
			for (const x of before.beds)
				assert.ok(x < 500 || x > 646, `a bed at ${x} is on the buttons`);

			run(app, host, PLAIN, 200);
			assert.deepEqual({ sizes: sizes(app), beds: beds(app) }, before);
			assert.equal(host.saved.buttons.length, 1);

			const next = fakeHost();
			const again = makeApp(next, SETTINGS, host.saved.buttons[0]);
			run(again, next, PLAIN, 200);
			assert.deepEqual({ sizes: sizes(again), beds: beds(again) }, before);
			assert.deepEqual(next.saved.buttons, []);
		});

		it("are stored from the left edge of their own screen", () => {
			const host = fakeHost();
			const app = makeApp(host, SETTINGS);
			const icon = { x: 1280 + 600, y: 666, w: 46, h: 46 };
			const facts = desktop([A, B], [panel(B), appWindow(B, { icon })]);
			run(app, host, facts, 200);
			assert.deepEqual(JSON.parse(host.saved.buttons[0] ?? ""), {
				size: 46,
				min: 600,
				max: 646,
				screenWidth: 1280,
			});
		});

		it("of a wider screen give the size, and beds that are on this one", () => {
			const host = fakeHost();
			const saved = { size: 46, min: 100, max: 3000, screenWidth: 3840 };
			const app = makeApp(host, SETTINGS, JSON.stringify(saved));
			run(app, host, PLAIN);
			assert.deepEqual(sizes(app), Array(5).fill(46));
			assert.equal(new Set(beds(app)).size, 3);
			for (const x of beds(app)) assert.ok(x > 0 && x < 1280, `a bed at ${x}`);
		});

		for (const [min, max] of [
			[2000, 3000],
			[1e300, 1e301],
		])
			it(`from ${min} to ${max} leave every bed on a screen of 1280`, () => {
				const host = fakeHost();
				const saved = { size: 46, min, max, screenWidth: 1280 };
				const app = makeApp(host, SETTINGS, JSON.stringify(saved));
				run(app, host, PLAIN);
				assert.equal(beds(app).length, 3);
				for (const x of beds(app))
					assert.ok(x >= 23 && x <= 1280 - 23, `a bed at ${x}`);
			});

		it("count as none when they cannot be read", () => {
			const host = fakeHost();
			const app = makeApp(host, SETTINGS, "{oops");
			run(app, host, PLAIN);
			assert.deepEqual(sizes(app), Array(5).fill(62), "the panel's height");
			assert.deepEqual(host.logged, []);
		});

		it("are not stored beside settings that cannot be read", () => {
			// Storing them would write the file that has to stay as it is.
			const host = fakeHost();
			const app = makeApp(host, "{oops");
			run(app, host, withButtons(600), 300);
			assert.deepEqual(host.saved, { settings: [], buttons: [] });
			app.store.update({ beds: 1 });
			run(app, host, withButtons(600), 300);
			assert.equal(host.saved.settings.length, 1);
			assert.equal(host.saved.buttons.length, 1);
		});
	});

	describe("a build that breaks on purpose", () => {
		it("throws on every tick", () => {
			const host = fakeHost({ flags: { crowd: false, fault: "throw" } });
			const app = makeApp(host);
			assert.throws(() => app.tick(PLAIN), /on purpose/);
			assert.throws(() => app.tick(PLAIN), /on purpose/);
		});

		it("takes longer than the guard allows", () => {
			const host = fakeHost({ flags: { crowd: false, fault: "slow" } });
			const start = host.time;
			host.now = () => host.time++;
			makeApp(host).tick(PLAIN);
			assert.ok(host.time - start > 50);
		});
	});

	describe("when an item cannot be made", () => {
		/** A host that fails at these calls of `make`, counted from 1. */
		function failing(at: (call: number, kind: string) => boolean): FakeHost {
			const host = fakeHost();
			const { make } = host;
			let calls = 0;
			host.make = (kind, layer) => {
				if (at(++calls, kind)) throw new Error("no item");
				return make(kind, layer);
			};
			return host;
		}

		it("stops after three ticks if that never ends", () => {
			// Only cats: without a name tag the tick would fail by itself.
			const host = failing((_, kind) => kind === "sprite");
			const app = makeApp(host);
			const guard = new TickGuard(host.log, host.now);
			let ticks = 0;
			for (let i = 0; i < 300; i++)
				guard.run(() => {
					ticks++;
					run(app, host, PLAIN);
				});
			assert.equal(guard.stopped, true);
			assert.equal(ticks, 3);
		});

		// Three cats, then a bed and a post, then the name tag.
		for (const call of [1, 2, 3, 4, 5, 6])
			it(`has everything once, after failing at item ${call}`, () => {
				const host = failing((n) => n === call);
				const app = makeApp(host, { "bed-count": 1, "scratcher-count": 1 });
				assert.throws(() => app.tick(PLAIN), /no item/);
				run(app, host, PLAIN, 3);
				assert.equal(app.colony.cats.length, 3);
				assert.equal(app.colony.props.length, 2);
				const left = host.items.filter((item) => !item.destroyed);
				assert.deepEqual(left.map((item) => item.kind).sort(), [
					"label",
					...Array(5).fill("sprite"),
				]);
			});
	});

	it("does not start without the plain art", () => {
		const host = fakeHost();
		const { "fur/walk_0.svg": _, ...svgs } = host.art.svgs;
		host.art = { manifest: host.art.manifest, svgs };
		assert.throws(() => makeApp(host), /fur\/walk_0\.svg/);
	});

	it("has nothing left to dress once destroyed", () => {
		const host = fakeHost();
		const app = makeApp(host);
		run(app, host, PLAIN);
		app.popup.opened();
		assert.equal(app.compose(), true);
		app.destroy();
		assert.equal(app.compose(), false);
	});

	it("destroys every item it had made", async () => {
		const host = fakeHost({ flags: { crowd: true, fault: null } });
		// Snow, name tag, furniture and a mouse as well.
		host.time = Date.UTC(2026, 11, 24, 12);
		const app = makeApp(host);
		const pointer = { x: 640, y: 700 };
		run(app, host, desktop([A], [panel(A)], { pointer }), 200);
		await dress(app);
		const kinds = new Set(host.items.map((item) => item.kind));
		assert.deepEqual([...kinds].sort(), ["flake", "label", "sprite"]);
		app.destroy();
		assert.deepEqual(
			host.items.filter((item) => !item.destroyed),
			[],
		);
	});
});

describe("the layers", () => {
	it("draws cats over furniture, and snow and name tags apart", () => {
		const host = fakeHost();
		host.time = Date.UTC(2026, 11, 24, 12);
		const app = makeApp(host, { cats: makeCats(3), "bed-count": 1 });
		run(app, host, PLAIN, 5);
		const layers = (kind: string) => [
			...new Set(
				host.items.filter((item) => item.kind === kind).map((i) => i.layer),
			),
		];
		assert.deepEqual(layers("sprite"), ["stage"]);
		assert.deepEqual(layers("flake"), ["snow"]);
		assert.deepEqual(layers("label"), ["tags"]);
		const sprites = host.cats();
		const bed = sprites.find((item) => item.source);
		const cats = sprites.filter((item) => item !== bed);
		assert.equal(cats.length, 3);
		for (const cat of cats) assert.ok(cat.z > (bed?.z ?? Infinity));
	});

	it("puts the name tag over the middle of the cat", () => {
		const host = fakeHost();
		const app = makeApp(host, { cats: makeCats(1) });
		run(app, host, PLAIN);
		const [cat] = app.colony.cats;
		const label = host.items.find((item) => item.kind === "label");
		assert.ok(cat && label);
		label.width = 40;
		label.height = 20;
		for (let i = 0; i < 60; i++)
			run(
				app,
				host,
				desktop([A], [panel(A)], { pointer: { x: cat.x, y: 700 } }),
			);
		assert.equal(label.visible, true);
		assert.equal(label.text, "Cat 1");
		assert.equal(label.x, Math.round(cat.x - 20));
		assert.equal(label.y, 238 - cat.size - 2 - 20);
	});
});
