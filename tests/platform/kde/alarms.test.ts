import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { Alarms } from "../../../src/platform/kde/alarms.ts";
import { TickGuard } from "../../../src/platform/kde/guard.ts";

function setUp() {
	const logged: string[] = [];
	const guard = new TickGuard(
		(text) => logged.push(text),
		() => 0,
		() => alarms.clear(),
	);
	/** The timers that are running, as QML would have them. */
	const timers = new Map<number, () => void>();
	const alarms = new Alarms((ms, fn) => {
		timers.set(ms, fn);
		return () => {
			assert.ok(timers.delete(ms), "cancelled a timer that is gone");
		};
	}, guard);
	return {
		alarms,
		guard,
		logged,
		timers,
		ring(ms: number): void {
			const fn = timers.get(ms);
			timers.delete(ms);
			fn?.();
		},
	};
}

describe("Alarms", () => {
	it("rings once", () => {
		const { alarms, ring } = setUp();
		let rung = 0;
		alarms.after(100, () => rung++);
		ring(100);
		ring(100);
		assert.equal(rung, 1);
	});

	it("can be cancelled, any number of times and after it rang", () => {
		const { alarms, ring, timers } = setUp();
		const cancel = alarms.after(100, () => assert.fail("it rang"));
		cancel();
		cancel();
		assert.equal(timers.size, 0);
		const late = alarms.after(200, () => late());
		ring(200);
		late();
	});

	it("survives a callback that fails, and says so", () => {
		const { alarms, guard, logged, ring } = setUp();
		for (let i = 0; i < 5; i++) {
			alarms.after(100, () => {
				throw new Error("overslept");
			});
			ring(100);
		}
		assert.equal(guard.stopped, false);
		assert.equal(logged.length, 1);
		assert.match(logged[0] as string, /overslept/);
	});

	it("are all off once the cats have stopped, and stay so", () => {
		const { alarms, guard, timers } = setUp();
		const cancel = alarms.after(100, () => assert.fail("it rang"));
		alarms.after(200, () => assert.fail("it rang"));
		for (let i = 0; i < 3; i++)
			guard.run(() => {
				throw new Error("a");
			});
		assert.equal(timers.size, 0);
		cancel();
		alarms.after(300, () => assert.fail("it rang"))();
		assert.equal(timers.size, 0);
	});
});
