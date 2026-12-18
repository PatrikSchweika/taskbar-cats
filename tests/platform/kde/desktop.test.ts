import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { Rect } from "../../../src/core/types.ts";
import {
	type Choice,
	type DesktopFacts,
	mustHide,
	PanelPicker,
	type ScreenFacts,
	type WindowFacts,
} from "../../../src/platform/kde/desktop.ts";

// Two screens side by side. A is the primary one.
const A: ScreenFacts = { name: "A", rect: { x: 0, y: 0, w: 1280, h: 720 } };
const B: ScreenFacts = {
	name: "B",
	rect: { x: 1280, y: 0, w: 1920, h: 1080 },
};

function appWindow(id: string, more: Partial<WindowFacts> = {}): WindowFacts {
	return {
		id,
		screen: "A",
		dock: false,
		normal: true,
		hidden: false,
		minimized: false,
		fullScreen: false,
		here: true,
		frame: { x: 200, y: 100, w: 640, h: 400 },
		icon: null,
		...more,
	};
}

function dock(id: string, on: ScreenFacts, frame: Rect): WindowFacts {
	return appWindow(id, {
		screen: on.name,
		dock: true,
		normal: false,
		frame,
	});
}

/** A panel along the bottom, 62 px high as Plasma's own, centred when narrower. */
function bottom(id: string, on: ScreenFacts, w = on.rect.w): WindowFacts {
	const { rect } = on;
	const x = rect.x + (rect.w - w) / 2;
	return dock(id, on, { x, y: rect.y + rect.h - 62, w, h: 62 });
}

function top(id: string, on: ScreenFacts): WindowFacts {
	return dock(id, on, { x: on.rect.x, y: on.rect.y, w: on.rect.w, h: 40 });
}

function left(id: string, on: ScreenFacts): WindowFacts {
	return dock(id, on, { x: on.rect.x, y: on.rect.y, w: 62, h: on.rect.h });
}

function right(id: string, on: ScreenFacts): WindowFacts {
	const { x, y, w, h } = on.rect;
	return dock(id, on, { x: x + w - 62, y, w: 62, h });
}

/** Windows with a button each on the panel, side by side around its middle. */
function buttons(panel: WindowFacts, count: number): WindowFacts[] {
	const { x, y, w } = panel.frame;
	return Array.from({ length: count }, (_, i) =>
		appWindow(`${panel.id}-${i}`, {
			icon: { x: x + w / 2 + (i - count / 2) * 54, y: y + 8, w: 54, h: 46 },
		}),
	);
}

function facts(
	windows: WindowFacts[],
	more: Partial<DesktopFacts> = {},
): DesktopFacts {
	return {
		screens: [A, B],
		windows,
		pointer: { x: 0, y: 0 },
		popups: [],
		mirrored: false,
		...more,
	};
}

/** The choice, where there has to be one. */
function pick(picker: PanelPicker, desktop: DesktopFacts): Choice {
	const choice = picker.pick(desktop);
	assert.ok(choice);
	return choice;
}

function pickOnce(
	windows: WindowFacts[],
	more: Partial<DesktopFacts> = {},
): Choice {
	return pick(new PanelPicker(), facts(windows, more));
}

/** One button with this icon, on a full-width panel on A. */
function button(icon: Rect, mirrored = false) {
	const { icons } = pickOnce([bottom("a", A), appWindow("w", { icon })], {
		mirrored,
	});
	assert.equal(icons.length, 1);
	return icons[0];
}

describe("PanelPicker", () => {
	describe("choosing a panel", () => {
		const a = bottom("a", A);
		const b = bottom("b", B);

		it("takes the bottom panel with the most buttons", () => {
			const choice = pickOnce([a, b, ...buttons(a, 1), ...buttons(b, 3)]);
			assert.equal(choice.panel, b);
			assert.equal(choice.screen, B);
			assert.equal(choice.bar, b.frame);
			assert.equal(choice.icons.length, 3);
		});

		it("counts a group of windows as one button when comparing", () => {
			const [icon] = buttons(a, 1);
			const group = ["1", "2", "3"].map((id) => ({ ...icon, id }));
			const choice = pickOnce([a, b, ...group, ...buttons(b, 2)]);
			assert.equal(choice.panel, b);
		});

		it("takes the first screen's when as many buttons are on each", () => {
			const choice = pickOnce([b, a, ...buttons(b, 2), ...buttons(a, 2)]);
			assert.equal(choice.panel, a);
		});

		it("takes the first screen's when there are no buttons", () => {
			const choice = pickOnce([b, a]);
			assert.equal(choice.panel, a);
			assert.deepEqual(choice.icons, []);
		});

		it("takes a bottom panel on another screen over none on the first", () => {
			const choice = pickOnce([left("l", A), b]);
			assert.equal(choice.panel, b);
			assert.equal(choice.bar, b.frame);
		});

		it("takes the screen of a panel on another edge, without buttons", () => {
			const side = left("l", B);
			const onSide = appWindow("w", { icon: { x: 1288, y: 60, w: 46, h: 46 } });
			const choice = pickOnce([side, onSide]);
			assert.equal(choice.screen, B);
			assert.equal(choice.panel, side);
			assert.equal(choice.bar, null);
			assert.deepEqual(choice.icons, []);
		});

		it("does not take a panel along the top for one along the bottom", () => {
			const choice = pickOnce([top("t", A)]);
			assert.equal(choice.screen, A);
			assert.equal(choice.panel?.id, "t");
			assert.equal(choice.bar, null);
		});

		for (const w of [62, 40])
			it(`knows a bottom panel that is only ${w} px wide`, () => {
				const short = bottom("a", A, w);
				const { x } = short.frame;
				const icon = { x: x + (w - 36) / 2, y: 666, w: 36, h: 46 };
				const choice = pickOnce([short, appWindow("w", { icon })]);
				assert.equal(choice.bar, short.frame);
				assert.deepEqual(choice.icons, [
					{ ...icon, handle: "w", logicalSize: 36 },
				]);
			});

		const sides: { what: string; frame: Rect }[] = [
			{ what: "a full-height one", frame: { x: 0, y: 0, w: 62, h: 720 } },
			{ what: "a floating one", frame: { x: 8, y: 8, w: 62, h: 704 } },
			{
				what: "one off the edge, down to the bottom,",
				frame: { x: 8, y: 40, w: 62, h: 680 },
			},
			{ what: "a short one", frame: { x: 0, y: 260, w: 62, h: 200 } },
			{
				what: "one wider than tall",
				frame: { x: 0, y: 400, w: 62, h: 54 },
			},
		];
		for (const { what, frame } of sides)
			it(`does not take ${what} on the left for one along the bottom`, () => {
				const choice = pickOnce([dock("l", A, frame)]);
				assert.equal(choice.panel?.id, "l");
				assert.equal(choice.bar, null);
			});

		it("goes by the shape of a short one in a corner, give or take a pixel", () => {
			// Up from the bottom by this much, and right at the left edge.
			const edge = (up: number, w: number, h: number) =>
				pickOnce([dock("c", A, { x: 0, y: 720 - h - up, w, h })]).edge;
			for (const up of [0, 0.4, 1]) {
				assert.equal(edge(up, 80, 62), "bottom", `${up} px up, lying`);
				assert.equal(edge(up, 62, 80), "left", `${up} px up, standing`);
			}
			assert.equal(edge(2, 80, 62), "left", "the left edge is nearer");
		});

		it("knows the bottom of a screen that is below another", () => {
			const below = { name: "C", rect: { x: 0, y: 720, w: 1280, h: 720 } };
			const screens = [A, below];
			assert.equal(pickOnce([top("t", below)], { screens }).bar, null);
			assert.ok(pickOnce([bottom("c", below)], { screens }).bar);
		});

		it("settles two alike on one screen by id, not by order", () => {
			const one = bottom("1", A, 400);
			const two = bottom("2", A, 600);
			assert.equal(pickOnce([one, two]).panel, one);
			assert.equal(pickOnce([two, one]).panel, one);
		});

		it("takes the first screen when there is no panel", () => {
			const choice = pickOnce([appWindow("w")]);
			assert.deepEqual(choice, {
				screen: A,
				panel: null,
				edge: null,
				bar: null,
				icons: [],
			});
		});
	});

	describe("keeping to it", () => {
		const a = bottom("a", A);
		const b = bottom("b", B);

		/** A picker that has settled on B, as B had a button first. */
		function settledOnB(panels = [a, b]): PanelPicker {
			const picker = new PanelPicker();
			const own = panels.find(({ id }) => id === "b") ?? b;
			const choice = pick(picker, facts([...panels, ...buttons(own, 1)]));
			assert.equal(choice.panel?.id, "b");
			assert.equal(choice.icons.length, 1);
			return picker;
		}

		it("chooses once more when the first button appears, and then stays", () => {
			const picker = new PanelPicker();
			const chosen = (windows: WindowFacts[]) =>
				pick(picker, facts([a, b, ...windows])).panel?.id;
			assert.equal(chosen([]), "a");
			assert.equal(chosen([]), "a");
			assert.equal(chosen(buttons(b, 1)), "b");
			assert.equal(chosen([...buttons(b, 1), ...buttons(a, 5)]), "b");
			assert.equal(chosen([]), "b");
			assert.equal(chosen(buttons(a, 5)), "b");
		});

		it("gives the panel and buttons as they are now", () => {
			const picker = settledOnB();
			const wider = { ...bottom("b", B, 900), hidden: true };
			const choice = pick(picker, facts([a, wider, ...buttons(wider, 2)]));
			assert.equal(choice.panel, wider);
			assert.equal(choice.bar, wider.frame);
			assert.equal(choice.icons.length, 2);
		});

		// Each would go to A, with its five buttons, if it were chosen again.
		const full = [...buttons(b, 1), ...buttons(a, 5)];
		const c = bottom("c", A, 400);
		const changes: {
			what: string;
			before?: WindowFacts[];
			after: WindowFacts[];
			screens?: ScreenFacts[];
		}[] = [
			{ what: "a panel is added", after: [a, b, top("t", B)] },
			{
				what: "a panel is removed",
				before: [a, b, top("t", B)],
				after: [a, b],
			},
			{ what: "plasmashell restarts", after: [a, { ...b, id: "b2" }] },
			{
				what: "a panel goes from the bottom to the top",
				before: [a, b, c],
				after: [a, b, top("c", A)],
			},
			{
				// Its distance to the bottom stays the same.
				what: "a panel goes from the bottom to the left",
				after: [a, left("b", B)],
			},
			{
				// As thick as before, whichever way it is measured.
				what: "a square panel goes from the bottom to the left",
				before: [a, b, bottom("s", B, 62)],
				after: [a, b, dock("s", B, { x: 1280, y: 509, w: 62, h: 62 })],
			},
			{
				what: "a panel goes from the left to the right",
				before: [a, b, left("s", B)],
				after: [a, b, right("s", B)],
			},
			{
				what: "a panel goes to another screen",
				before: [a, b, top("t", A)],
				after: [a, b, top("t", B)],
			},
			{
				what: "a screen comes",
				after: [a, b],
				screens: [A, B, { name: "C", rect: { x: 3200, y: 0, w: 800, h: 600 } }],
			},
			{
				what: "a screen changes size",
				after: [a, b],
				screens: [A, { name: "B", rect: { ...B.rect, w: 2560 } }],
			},
			{
				what: "another screen becomes the first",
				after: [a, b],
				screens: [B, A],
			},
		];
		for (const { what, before, after, screens } of changes)
			it(`chooses again when ${what}`, () => {
				const picker = settledOnB(before);
				const choice = pick(
					picker,
					facts([...after, ...full], screens && { screens }),
				);
				assert.equal(choice.panel?.id, "a");
			});

		it("chooses again when a screen goes", () => {
			const choice = pick(settledOnB(), facts([a], { screens: [A] }));
			assert.equal(choice.panel, a);
			assert.equal(choice.screen, A);
		});

		it("chooses again when all screens were gone for a moment", () => {
			const picker = settledOnB();
			assert.equal(picker.pick(facts([], { screens: [] })), null);
			assert.equal(pick(picker, facts([a, b, ...full])).panel, a);
		});

		it("is provisional again when chosen again without buttons", () => {
			const picker = settledOnB();
			const panels = [a, b, top("t", B)];
			assert.equal(pick(picker, facts(panels)).panel, a);
			assert.equal(pick(picker, facts([...panels, ...buttons(b, 1)])).panel, b);
		});

		it("does not choose again when a panel shrinks to a square and grows", () => {
			const others = [a, ...buttons(a, 5)];
			const picker = settledOnB([a, bottom("b", B, 300)]);
			for (const w of [62, 300]) {
				const now = bottom("b", B, w);
				assert.equal(pick(picker, facts([now, ...others])).panel, now);
			}
		});

		it("does not choose again when a panel along the top does so", () => {
			const short = (w: number) =>
				dock("t", B, { x: 1280 + (1920 - w) / 2, y: 0, w, h: 62 });
			const picker = settledOnB([a, b, short(300)]);
			const windows = [a, b, short(62), ...full];
			assert.equal(pick(picker, facts(windows)).panel, b);
		});

		/** A panel in the bottom left corner of B. */
		const corner = (w: number, more: Partial<Rect> = {}) =>
			dock("b", B, { x: 1280, y: 1018, w, h: 62, ...more });

		it("does not choose again when a panel in a corner gets short", () => {
			const picker = settledOnB([a, corner(116)]);
			const frames = [corner(62), corner(40), corner(62, { y: 1017.5 })];
			for (const now of [...frames, corner(116)]) {
				const choice = pick(picker, facts([a, now, ...buttons(a, 5)]));
				assert.equal(choice.panel, now);
				assert.equal(choice.bar, now.frame);
			}
		});

		it("does not choose again when a side panel gets short", () => {
			const side = (h: number) =>
				dock("s", A, { x: 0, y: (720 - h) / 2, w: 62, h });
			const picker = settledOnB([a, b, side(108)]);
			for (const h of [54, 20, 108]) {
				const choice = pick(picker, facts([a, b, side(h), ...full]));
				assert.equal(choice.panel, b);
			}
		});

		it("forgets the edge of a panel that is gone", () => {
			for (const gone of [facts([]), facts([corner(116)], { screens: [] })]) {
				const picker = settledOnB([corner(116)]);
				picker.pick(gone);
				// New to it, a square in the corner could be either.
				assert.equal(pick(picker, facts([corner(62)])).bar, null);
			}
		});

		const nothing: { what: string; after: WindowFacts[] }[] = [
			{ what: "a panel gets narrower", after: [a, bottom("b", B, 300)] },
			{ what: "another panel gets narrower", after: [bottom("a", A, 600), b] },
			{ what: "a panel hides", after: [a, { ...b, hidden: true }] },
			{ what: "the windows change order", after: [b, a] },
			{
				what: "our own strip appears",
				after: [
					a,
					b,
					appWindow("strip", {
						frame: { x: 0, y: 500, w: 1280, h: 220 },
						icon: { x: 0, y: 0, w: 0, h: 0 },
					}),
				],
			},
		];
		for (const { what, after } of nothing)
			it(`does not choose again when ${what}`, () => {
				const choice = pick(settledOnB(), facts([...after, ...full]));
				assert.equal(choice.panel?.id, "b");
			});
	});

	describe("reading the buttons", () => {
		const panel = bottom("a", A);
		const icon = { x: 300, y: 666, w: 54, h: 46 };

		function iconsOf(...windows: WindowFacts[]) {
			return pickOnce([panel, ...windows]).icons;
		}

		it("gives them from left to right, known by their window", () => {
			const icons = iconsOf(
				appWindow("late", { icon: { ...icon, x: 500 } }),
				appWindow("early", { icon }),
			);
			assert.deepEqual(icons, [
				{ ...icon, handle: "early", logicalSize: 46 },
				{ ...icon, x: 500, handle: "late", logicalSize: 46 },
			]);
		});

		it("counts a minimised window's", () => {
			assert.equal(
				iconsOf(appWindow("w", { icon, minimized: true })).length,
				1,
			);
		});

		it("counts windows with the same button once, whatever their order", () => {
			const group = ["3", "1", "5", "2", "4"].map((id) =>
				appWindow(id, { icon: { ...icon } }),
			);
			const one = [{ ...icon, handle: "1", logicalSize: 46 }];
			assert.deepEqual(iconsOf(...group), one);
			assert.deepEqual(iconsOf(...group.reverse()), one);
		});

		it("tells two buttons apart, and knows each again", () => {
			// Two windows of one app look like this when they are not grouped.
			const first = appWindow("1", { icon });
			const second = appWindow("2", { icon: { ...icon, x: 354 } });
			const handles = (...windows: WindowFacts[]) =>
				iconsOf(...windows).map(({ handle }) => handle);
			assert.deepEqual(handles(first, second), ["1", "2"]);
			assert.deepEqual(handles(second, first), ["1", "2"]);
			assert.deepEqual(handles(first), ["1"]);
			assert.deepEqual(handles(second), ["2"]);
		});

		it("leaves out a window on another desktop, which keeps its old place", () => {
			assert.deepEqual(iconsOf(appWindow("w", { icon, here: false })), []);
		});

		it("leaves out a window that is not a normal one", () => {
			assert.deepEqual(iconsOf(appWindow("w", { icon, normal: false })), []);
		});

		it("leaves out a window without a button", () => {
			assert.deepEqual(iconsOf(appWindow("w")), []);
		});

		it("leaves out a button under 4 px either way", () => {
			const sized = (w: number, h: number) =>
				iconsOf(appWindow("w", { icon: { ...icon, w, h } })).length;
			assert.equal(sized(0, 0), 0);
			assert.equal(sized(3.9, 46), 0);
			assert.equal(sized(54, 3.9), 0);
			assert.equal(sized(4, 4), 1);
		});

		it("leaves out a button whose centre is off the panel", () => {
			const at = (x: number, y: number) =>
				iconsOf(appWindow("w", { icon: { ...icon, x, y } })).length;
			assert.equal(at(300, 636), 1);
			assert.equal(at(300, 634), 0);
			assert.equal(at(-28, 666), 0);
			assert.equal(at(1254, 666), 0);
		});

		it("keeps a button that is about square whole", () => {
			assert.deepEqual(button(icon), {
				...icon,
				handle: "w",
				logicalSize: 46,
			});
			assert.equal(button({ x: 100, y: 670, w: 60, h: 40 }).w, 60);
		});

		it("rounds the logical size", () => {
			assert.equal(button({ ...icon, h: 45.6 }).logicalSize, 46);
			assert.equal(button({ ...icon, w: 40.4 }).logicalSize, 40);
		});

		it("takes only the icon's end of a button with a title", () => {
			const wide = { x: 100, y: 670, w: 200, h: 40 };
			const square = { y: 670, w: 40, h: 40, handle: "w", logicalSize: 40 };
			assert.deepEqual(button(wide), { x: 100, ...square });
			assert.deepEqual(button(wide, true), { x: 260, ...square });
		});
	});

	describe("given nonsense", () => {
		const a = bottom("a", A);

		it("gives null without a usable screen", () => {
			const zero = { name: "A", rect: { x: 0, y: 0, w: 0, h: 0 } };
			for (const screens of [[], [zero]])
				assert.equal(new PanelPicker().pick(facts([a], { screens })), null);
		});

		for (const bad of [Number.NaN, Number.POSITIVE_INFINITY])
			for (const side of ["x", "y", "w", "h"] as const)
				it(`leaves out a screen or window whose ${side} is ${bad}`, () => {
					const spoil = (rect: Rect) => ({ ...rect, [side]: bad });
					const screens = [{ name: "A", rect: spoil(A.rect) }, B];
					const b = bottom("b", B);
					assert.equal(pickOnce([a, b], { screens }).panel, b);
					assert.equal(pickOnce([a], { screens }).panel, null);

					assert.equal(pickOnce([{ ...a, frame: spoil(a.frame) }]).panel, null);
					const [good] = buttons(a, 1);
					const icon = spoil(good.icon as Rect);
					assert.deepEqual(pickOnce([a, { ...good, icon }]).icons, []);
				});

		it("leaves out what has no place at all", () => {
			// QML hands these over, and no compiler has checked it.
			const none = [null, undefined] as unknown as Rect[];
			for (const rect of none) {
				const screens = [{ name: "A", rect }, B];
				assert.equal(pickOnce([a], { screens }).screen, B);
				const windows = [a, appWindow("w", { frame: rect, fullScreen: true })];
				const choice = pickOnce(windows);
				assert.equal(choice.panel, a);
				assert.equal(mustHide(choice, facts(windows)), false);
			}
			const missing = none as unknown as (WindowFacts & ScreenFacts)[];
			const desktop = facts([...missing, a], { screens: [...missing, A] });
			const choice = pick(new PanelPicker(), desktop);
			assert.equal(choice.panel, a);
			assert.equal(mustHide(choice, desktop), false);
		});

		it("takes a missing icon for no button", () => {
			const icon = undefined as unknown as null;
			const choice = pickOnce([{ ...a, icon }, appWindow("w", { icon })]);
			assert.equal(choice.panel?.id, "a");
			assert.deepEqual(choice.icons, []);
		});

		it("leaves out a panel without a size", () => {
			for (const size of [{ w: 0 }, { h: 0 }, { w: -1280 }, { h: -62 }])
				assert.equal(
					pickOnce([{ ...a, frame: { ...a.frame, ...size } }]).panel,
					null,
				);
		});

		it("leaves out a panel on a screen nobody knows", () => {
			const choice = pickOnce([{ ...a, screen: "gone" }]);
			assert.equal(choice.panel, null);
			assert.equal(choice.screen, A);
		});
	});
});

describe("mustHide", () => {
	const a = bottom("a", A);
	const b = bottom("b", B);
	const video = appWindow("video", { fullScreen: true, frame: A.rect });

	function hides(...windows: WindowFacts[]): boolean {
		const desktop = facts(windows);
		return mustHide(pick(new PanelPicker(), desktop), desktop);
	}

	it("is false with nothing in the way", () => {
		assert.equal(hides(a, b, appWindow("w")), false);
	});

	it("is true when the chosen panel hides, and only that one", () => {
		assert.equal(hides({ ...a, hidden: true }, b), true);
		assert.equal(hides(a, { ...b, hidden: true }), false);
	});

	it("is true for a fullscreen window on the same screen", () => {
		assert.equal(hides(a, video), true);
	});

	it("is true for one when there is no panel", () => {
		assert.equal(hides(video), true);
	});

	it("is false for one on another screen, on another desktop or minimised", () => {
		assert.equal(hides(a, { ...video, screen: "B" }), false);
		assert.equal(hides(a, { ...video, here: false }), false);
		assert.equal(hides(a, { ...video, minimized: true }), false);
	});

	it("leaves out a window with nonsense for a place", () => {
		const frame = { ...A.rect, x: Number.NaN };
		assert.equal(hides(a, { ...video, frame }), false);
	});
});
