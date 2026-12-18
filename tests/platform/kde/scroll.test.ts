import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { notchDelta, PageScroll } from "../../../src/platform/kde/scroll.ts";

/** Half a pixel, which is what one step of a touchpad comes to. */
const STEP = 0.5;

describe("notchDelta", () => {
	it("is an eighth of what Qt says before Plasma 6.7", () => {
		assert.equal(notchDelta("6.6.7"), 15);
		assert.equal(notchDelta("6.5.80"), 15);
	});

	it("is what Qt says from then on", () => {
		for (const version of ["6.7.0", "6.8.4", "6.10.1", "7.0.0"])
			assert.equal(notchDelta(version), 120, version);
	});

	it("is what Qt says when the version cannot be read", () => {
		for (const version of ["", "six"])
			assert.equal(notchDelta(version), 120, version);
	});
});

describe("PageScroll", () => {
	/** A page that gets to where it is sent before the next event, or does not. */
	const page = (at: number, { max = 1000, scale = 1, quick = false } = {}) => {
		const scroll = new PageScroll();
		const sent: number[] = [];
		return {
			scroll,
			sent,
			at,
			by(pixels: number) {
				sent.push(
					scroll.by(pixels, this.at, quick && sent.length > 0, max, scale),
				);
				if (!quick) this.at = sent.at(-1) ?? this.at;
			},
		};
	};

	for (const quick of [true, false])
		for (const [step, moved] of [
			[STEP, 30],
			[-STEP, -30],
			[3 * STEP, 90],
			[-3 * STEP, -90],
			[120 * STEP, 3600],
		] as const)
			it(`adds up 60 steps of ${step}, ${quick ? "quick" : "slow"} ones`, () => {
				const it = page(5000, { max: 10_000, quick });
				for (let i = 0; i < 60; i++) it.by(step);
				assert.equal(it.sent.at(-1), 5000 + moved);
			});

	it("only ever stops on whole pixels of the screen", () => {
		for (const scale of [1, 1.25, 1.5, 2]) {
			const it = page(0, { max: 333.3, scale });
			for (let i = 0; i < 800; i++) it.by(0.7);
			for (const at of it.sent) {
				const pixels = at * scale;
				assert.ok(Math.abs(pixels - Math.round(pixels)) < 1e-6, `${at}`);
				assert.ok(at >= 0 && at <= 333.3);
			}
			assert.equal(it.sent.at(-1), Math.floor(333.3 * scale) / scale);
		}
	});

	it("does not save up what goes past an end", () => {
		const it = page(0, { max: 100 });
		for (let i = 0; i < 10; i++) it.by(-60);
		it.by(60);
		assert.equal(it.at, 60);
		for (let i = 0; i < 10; i++) it.by(60);
		it.by(-60);
		assert.equal(it.at, 40);
	});

	it("goes on from where something else has put the page", () => {
		const it = page(0);
		it.by(60.4);
		it.at = 500;
		it.by(60);
		assert.equal(it.at, 560);
	});

	it("goes on from where it was sent", () => {
		const { scroll } = page(0);
		assert.equal(scroll.to(200.4, 1000, 1), 200);
		assert.equal(scroll.by(60.2, 30, true, 1000, 1), 261);
		assert.equal(scroll.to(-5, 1000, 1), 0);
		assert.equal(scroll.to(5000, 1000, 1), 1000);
	});

	it("stays at the top of a page that is all in sight", () => {
		const it = page(0, { max: -50 });
		it.by(60);
		assert.equal(it.at, 0);
	});
});
