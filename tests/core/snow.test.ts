import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Snowfall } from "../../src/core/snow.ts";
import { FakeFlakeView, makeBounds } from "../support/core/harness.ts";

const DT = 1 / 30;

function harness() {
	const flakes: FakeFlakeView[] = [];
	const snow = new Snowfall(() => {
		const flake = new FakeFlakeView();
		flakes.push(flake);
		return flake;
	});
	const run = (seconds: number, on: boolean) => {
		for (let t = 0; t < seconds; t += DT) snow.update(DT, on, makeBounds(), 48);
	};
	return { snow, flakes, run };
}

describe("Snowfall", () => {
	it("draws nothing until it snows", () => {
		const { snow, flakes, run } = harness();
		run(1, false);
		assert.equal(flakes.length, 0);
		assert.equal(snow.falling, false);
	});

	it("keeps every flake in a strip just above the floor", () => {
		const { flakes, run } = harness();
		for (let i = 0; i < 40; i++) {
			run(0.5, true);
			for (const f of flakes) {
				if (f.opacity === 0) continue;
				assert.ok(f.y <= 900, `below the floor: ${f.y}`);
				assert.ok(f.y >= 900 - 48 * 4, `far above the dock: ${f.y}`);
				assert.ok(f.x >= -20 && f.x <= 1220, `off the side: ${f.x}`);
			}
		}
		assert.ok(flakes.some((f) => f.opacity > 0));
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
});
