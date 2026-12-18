import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { Rect } from "../../../src/core/types.ts";
import {
	type DesktopFacts,
	PanelPicker,
	type ScreenFacts,
} from "../../../src/platform/kde/desktop.ts";
import { popupPlace } from "../../../src/platform/kde/popupPlace.ts";
import { A, B, desktop, panel, screen } from "../../support/kde/harness.ts";

function place(facts: DesktopFacts): Rect | null {
	const choice = new PanelPicker().pick(facts);
	return choice && popupPlace(choice);
}

/** A panel with another frame than one along the bottom. */
function panelAt(on: ScreenFacts, frame: Rect) {
	return panel(on, 62, { frame });
}

describe("popupPlace", () => {
	it("is above the panel, near the right edge of its screen", () => {
		const { w, h } = { w: 480, h: 720 - 62 - 8 - 16 };
		assert.deepEqual(place(desktop([A], [panel(A)])), {
			x: 1280 - 16 - w,
			y: 16,
			w,
			h,
		});
		const large = screen("L", { x: 1280, y: 100, w: 2560, h: 1440 });
		assert.deepEqual(place(desktop([A, large], [panel(large)])), {
			x: 1280 + 2560 - 16 - 480,
			y: 100 + 1440 - 62 - 8 - 640,
			w: 480,
			h: 640,
		});
	});

	it("is the same while the panel is hidden", () => {
		const hidden = panel(A, 62, { hidden: true });
		assert.deepEqual(
			place(desktop([A], [hidden])),
			place(desktop([A], [panel(A)])),
		);
	});

	it("keeps 16 px from the bottom when there is no panel there", () => {
		const bottom = (facts: DesktopFacts) => {
			const { y = 0, h = 0 } = place(facts) ?? {};
			return y + h;
		};
		assert.equal(bottom(desktop([A], [])), 720 - 16);
		const side = panelAt(B, { x: 1280, y: 0, w: 62, h: 720 });
		assert.equal(bottom(desktop([B], [side])), 720 - 16);
	});

	it("stands beside a panel down the right side", () => {
		const side = panelAt(A, { x: 1280 - 62, y: 0, w: 62, h: 720 });
		const { x = 0, w = 0 } = place(desktop([A], [side])) ?? {};
		assert.equal(x + w, 1280 - 62 - 8);
	});

	it("comes down from a panel along the top, where its icon is", () => {
		const high = screen("H", { x: 1280, y: 50, w: 1920, h: 1080 });
		const top = panelAt(high, { x: 1280, y: 50, w: 1920, h: 62 });
		assert.deepEqual(place(desktop([A, high], [top])), {
			x: 1280 + 1920 - 16 - 480,
			y: 50 + 62 + 8,
			w: 480,
			h: 640,
		});
		// With less room it gets smaller, and still starts at the panel.
		const low = panelAt(A, { x: 0, y: 0, w: 1280, h: 100 });
		const { y, h } = place(desktop([A], [low])) ?? {};
		assert.deepEqual({ y, h }, { y: 108, h: 720 - 108 - 16 });
	});

	it("gets smaller on a small screen, and stays on it", () => {
		const small = screen("S", { x: 0, y: 0, w: 400, h: 600 });
		assert.deepEqual(place(desktop([small], [panel(small)])), {
			x: 16,
			y: 16,
			w: 400 - 32,
			h: 600 - 62 - 8 - 16,
		});
	});

	it("ignores a panel that leaves no room beside it", () => {
		assert.deepEqual(
			place(desktop([A], [panel(A, 5000)])),
			place(desktop([A], [])),
		);
	});

	it("is nowhere without a screen, or on one too small for it", () => {
		assert.equal(place(desktop([], [])), null);
		const tiny = screen("T", { x: 0, y: 0, w: 60, h: 60 });
		assert.equal(place(desktop([tiny], [])), null);
	});

	it("is in whole pixels, whatever the screen's scale makes of it", () => {
		const odd = screen("O", { x: 0.4, y: 0, w: 853.3333, h: 480.6667 });
		const at = place(desktop([odd], [panel(odd, 61.3333)]));
		assert.ok(at);
		for (const n of Object.values(at)) assert.ok(Number.isInteger(n), `${n}`);
	});
});
