import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { Meter } from "../../../src/platform/kde/meter.ts";

describe("Meter", () => {
	it("says every five seconds what took how long", () => {
		const logged: string[] = [];
		let time = 0;
		const meter = new Meter(
			(text) => logged.push(text),
			() => time,
		);
		const tick = (ms: number) =>
			meter.time(() => {
				time += ms;
			});
		tick(1);
		tick(2);
		time = 5;
		meter.beat(false);
		time += 20;
		meter.beat(true);
		time += 7;
		meter.beat(true);
		assert.deepEqual(logged, []);

		time = 5000;
		meter.beat(false);
		assert.equal(logged.length, 1);
		assert.match(logged[0] as string, /^2 ticks, 1\.50 ms on average, 2 ms at/);
		assert.match(logged[0] as string, /dressing: 20 ms at most, 1 times/);

		// And starts again.
		time += 5000;
		meter.beat(false);
		assert.match(logged[1] as string, /^0 ticks, 0\.00 ms/);
	});
});
