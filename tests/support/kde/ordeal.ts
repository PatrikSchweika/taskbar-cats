/**
 * The App on every pair of awkward settings and awkward desktops, 2000 ticks
 * each. robust.test.ts runs this in a process it can kill.
 */
import assert from "node:assert/strict";

import type { CatRecord, CatSize } from "../../../src/core/cats.ts";
import {
	BOOL_SETTINGS,
	CHOICE_SETTINGS,
	HOTKEY_KEY,
	INT_SETTINGS,
	POSITION_SETTINGS,
} from "../../../src/core/config.ts";
import { TEMPERAMENTS } from "../../../src/core/temperament.ts";
import type { App } from "../../../src/platform/kde/app.ts";
import type { Arranging } from "../../../src/platform/kde/arranging.ts";
import type { DesktopFacts } from "../../../src/platform/kde/desktop.ts";
import { makeCats, seeded } from "../core/harness.ts";
import {
	appWindow,
	desktop,
	fakeHost,
	makeApp,
	panel,
	run,
	screen,
	turn,
} from "./harness.ts";

const TICKS = 2000;

/** One of each temperament, as each runs code of its own. */
function cats(count: number, size: CatSize = "normal"): CatRecord[] {
	return makeCats(count).map((cat, i) => ({
		...cat,
		size,
		temperament: TEMPERAMENTS[i % TEMPERAMENTS.length] ?? "easygoing",
	}));
}

function ints(pick: "min" | "max"): Record<string, unknown> {
	return Object.fromEntries(
		Object.values(INT_SETTINGS).map((spec) => [spec.key, spec[pick]]),
	);
}

const everyKey = [
	"cats",
	HOTKEY_KEY,
	...[INT_SETTINGS, BOOL_SETTINGS, CHOICE_SETTINGS, POSITION_SETTINGS].flatMap(
		(table) => Object.values(table).map((spec) => spec.key),
	),
];

const SETTINGS: Record<string, Record<string, unknown>> = {
	"every number at its minimum": {
		...ints("min"),
		cats: cats(8, 1),
	},
	"every number at its maximum": {
		...ints("max"),
		cats: cats(8, 1e9),
		"bed-positions": Array(50).fill(1e9),
	},
	"every key of the wrong type": Object.fromEntries(
		everyKey.map((key, i) => [key, [{ a: 1 }, "junk", null][i % 3]]),
	),
	"fifty cats": {
		cats: cats(50),
		"mouse-interval": 1,
		"bowl-count": 1,
		"bed-count": 2,
	},
};

function on(w: number, h: number, bar: number | null): DesktopFacts {
	const only = screen("A", { x: 0, y: 0, w, h });
	if (bar === null) return desktop([only], []);
	const icon = { x: w / 2, y: h - bar, w: 46, h: 46 };
	return desktop([only], [panel(only, bar), appWindow(only, { icon })]);
}

const DESKTOPS: Record<string, DesktopFacts> = {
	"a 1 by 1 screen": on(1, 1, 1),
	"a 60 px wide screen": on(60, 720, 62),
	"a huge screen": on(30_000, 2000, 62),
	"a panel taller than its screen": on(1280, 720, 5000),
	"no panel": on(1280, 720, null),
	"a screen without a size": on(Number.NaN, Number.NaN, 62),
	"an infinite screen": on(Number.POSITIVE_INFINITY, 720, 62),
	"a panel without a size": on(1280, 720, Number.NaN),
	"an infinite panel": on(1280, 720, Number.POSITIVE_INFINITY),
};

/**
 * Saved buttons, by turns: none, as on a new install, then two that are from
 * this very screen, so that they count, but hardly by us.
 */
function savedButtons(turn: number, { screens }: DesktopFacts): string {
	const screenWidth = screens[0]?.rect.w ?? 0;
	const spans = [
		null,
		{ min: -1e308, max: 1e308 },
		{ min: screenWidth + 700, max: screenWidth + 1700 },
	];
	const span = spans[turn % spans.length];
	return span ? JSON.stringify({ size: 1e300, ...span, screenWidth }) : "";
}

/** How far into it the furniture is dragged about, with clicks in between. */
const ARRANGE_FROM = 1500;

/** Arrange mode, with all a user does in it coming round again and again. */
function arrange(app: App, tick: number, x: number, y: number): void {
	app.setArranging(true);
	if (tick % 10 === 0) app.press(x, y);
	if (tick % 30 === 9) app.release();
	if (tick % 200 === 199) app.resetAll();
}

/** Whether something this wide can be seen at all, with its middle at x. */
function onScreen(x: number, width: number, screenWidth: number): boolean {
	return x + width / 2 >= 0 && x - width / 2 <= screenWidth;
}

Math.random = seeded(5);
for (const [i, [settingsName, settings]] of Object.entries(SETTINGS).entries())
	for (const [j, [desktopName, facts]] of Object.entries(DESKTOPS).entries()) {
		// Seen when it hangs: the last line says where.
		console.log(`${settingsName}, ${desktopName}`);
		const host = fakeHost();
		const app = makeApp(host, settings, savedButtons(i + j, facts));
		const drawn: Arranging[] = [];
		for (let tick = 0; tick < TICKS; tick++) {
			// Back and forth over the floor, with a rest now and then.
			const { w, h } = facts.screens[0]?.rect ?? { w: 0, h: 0 };
			const along = tick % 500 < 250 ? Math.abs(Math.sin(tick / 40)) : 0.5;
			const pointer = { x: w * along, y: h - 10 };
			if (tick >= ARRANGE_FROM) arrange(app, tick, pointer.x, pointer.y);
			const { arranging } = run(app, host, { ...facts, pointer });
			if (arranging) drawn.push(arranging);
			if (app.compose()) await turn();
		}
		for (const { kind, x, y } of host.items)
			assert.ok(
				Number.isFinite(x) && Number.isFinite(y),
				`${settingsName}, ${desktopName}: a ${kind} is at ${x},${y}`,
			);
		for (const { toolbar, handle, outlines } of drawn)
			for (const place of [
				toolbar,
				handle ?? {},
				...outlines.map(({ rect }) => rect),
			])
				for (const [side, at] of Object.entries(place))
					assert.ok(
						Number.isFinite(at),
						`${settingsName}, ${desktopName}: arranging has ${side} ${at}`,
					);
		// A screen of no real size shows nothing, and the colony is empty.
		const width = facts.screens[0]?.rect.w ?? 0;
		for (const { x, size } of [...app.colony.cats, ...app.colony.props])
			assert.ok(
				onScreen(x, size, width),
				`${settingsName}, ${desktopName}: something is at ${x}`,
			);
		app.destroy();
	}
