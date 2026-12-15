import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CONFETTI, SNOW, Snowfall, snowArea } from "../../src/core/snow.ts";
import type { Rect } from "../../src/core/types.ts";
import { FakeFlakeView, makeBounds } from "../support/core/harness.ts";

const DT = 1 / 30;
/** A dock in the middle of the bottom edge, stopping short of it. */
const DOCK: Rect = { x: 300, y: 824, w: 600, h: 66 };
/** One down the left side, as Ubuntu has it by default. */
const SIDE_DOCK: Rect = { x: 0, y: 32, w: 66, h: 868 };

function harness(style = SNOW) {
	const flakes: FakeFlakeView[] = [];
	const snow = new Snowfall((look) => {
		const flake = new FakeFlakeView(look);
		flakes.push(flake);
		return flake;
	}, style);
	const run = (
		seconds: number,
		on: boolean,
		bar: Rect | null = DOCK,
		icon = 48,
	) => {
		for (let t = 0; t < seconds; t += DT) snow.update(DT, on, bar, icon);
	};
	return { snow, flakes, run };
}

describe("snowArea", () => {
	it("is the whole floor, no higher than the dock", () => {
		assert.deepEqual(snowArea(makeBounds(), DOCK), {
			x: 0,
			y: 824,
			w: 1200,
			h: 76,
		});
	});

	it("keeps to a dock that is not along the floor", () => {
		const top: Rect = { x: 300, y: 32, w: 600, h: 66 };
		assert.deepEqual(snowArea(makeBounds(), SIDE_DOCK), SIDE_DOCK);
		assert.deepEqual(snowArea(makeBounds(), top), top);
	});

	it("is nowhere without a dock", () => {
		assert.equal(snowArea(makeBounds(), null), null);
	});
});

describe("Snowfall", () => {
	it("draws nothing until it snows", () => {
		const { snow, flakes, run } = harness();
		run(1, false);
		assert.equal(flakes.length, 0);
		assert.equal(snow.falling, false);
	});

	for (const [where, bar, style, icon] of [
		["snow along the bottom", DOCK, SNOW, 48],
		["snow down the side", SIDE_DOCK, SNOW, 48],
		["snow under small icons", DOCK, SNOW, 24],
		["confetti along the bottom", DOCK, CONFETTI, 48],
		["confetti down the side", SIDE_DOCK, CONFETTI, 48],
		["confetti under small icons", DOCK, CONFETTI, 24],
	] as const)
		it(`keeps ${where} inside the area`, () => {
			const { flakes, run } = harness(style);
			let shown = 0;
			for (let i = 0; i < 1200; i++) {
				run(DT, true, bar, icon);
				for (const f of flakes) {
					if (f.opacity === 0) continue;
					shown++;
					// Placed by its top left corner.
					const { width, height } = f.look;
					assert.ok(f.y >= bar.y && f.y + height <= bar.y + bar.h, `y ${f.y}`);
					assert.ok(f.x >= bar.x && f.x + width <= bar.x + bar.w, `x ${f.x}`);
				}
			}
			assert.ok(shown > 0);
		});

	it("goes at once when there is nowhere to snow", () => {
		const { snow, flakes, run } = harness();
		run(5, true);
		run(DT, true, null);
		assert.ok(flakes.length > 0 && flakes.every((f) => f.destroyed));
		assert.equal(snow.falling, false);
		run(5, true);
		assert.equal(snow.falling, true, "and comes back with the dock");
	});

	it("is soon over even where flakes have far to fall", () => {
		const { snow, run } = harness();
		run(10, true, SIDE_DOCK);
		run(3.5, false, SIDE_DOCK);
		assert.equal(snow.falling, false);
	});

	it("reuses a steady number of flakes rather than piling them up", () => {
		const { flakes, run } = harness();
		run(60, true);
		assert.ok(flakes.length > 5 && flakes.length <= 40, `${flakes.length}`);
	});

	it("lets the flakes in the air land, then draws nothing", () => {
		const { snow, flakes, run } = harness();
		run(10, true);
		assert.equal(snow.falling, true);
		run(DT, false);
		assert.equal(snow.falling, true, "still some in the air");
		run(30, false);
		assert.equal(snow.falling, false);
		assert.ok(flakes.every((f) => f.destroyed));
	});

	it("takes its flakes with it", () => {
		const { snow, flakes, run } = harness();
		run(2, true);
		snow.destroy();
		assert.ok(flakes.every((f) => f.destroyed));
		assert.equal(snow.falling, false);
	});

	it("is white squares, and confetti is paper in several colours", () => {
		const looks = (style: typeof SNOW) => {
			const { flakes, run } = harness(style);
			run(1, true);
			return flakes.map((f) => f.look);
		};
		const snow = looks(SNOW);
		assert.ok(snow.every((l) => l.width === l.height));
		assert.equal(new Set(snow.map((l) => l.colour)).size, 1);
		const confetti = looks(CONFETTI);
		assert.ok(confetti.every((l) => l.width !== l.height));
		assert.ok(new Set(confetti.map((l) => l.colour)).size > 2);
	});

	it("throws confetti thicker than snow, but no more than 40 pieces", () => {
		const count = (style: typeof SNOW, bar: Rect) => {
			const { flakes, run } = harness(style);
			run(1, true, bar);
			return flakes.length;
		};
		assert.ok(count(CONFETTI, DOCK) > count(SNOW, DOCK));
		assert.equal(count(CONFETTI, { ...DOCK, w: 5000 }), 40);
	});

	it("fades confetti in and out, never blinking", () => {
		const { flakes, run } = harness(CONFETTI);
		const before = new Map<FakeFlakeView, number>();
		for (let i = 0; i < 1200; i++) {
			run(DT, true);
			for (const f of flakes) {
				const step = Math.abs(f.opacity - (before.get(f) ?? 0));
				assert.ok(step < 0.2, `${step} in one tick`);
				before.set(f, f.opacity);
			}
		}
	});
});
