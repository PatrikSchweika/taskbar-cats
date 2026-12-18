import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { TickGuard } from "../../../src/platform/kde/guard.ts";

function setUp() {
	const logged: string[] = [];
	let time = 0;
	let ticks = 0;
	const guard = new TickGuard(
		(text) => logged.push(text),
		() => time,
	);
	return {
		guard,
		logged,
		/** How many ticks really ran. */
		ticks: () => ticks,
		/** Run `count` ticks that take this long. */
		takes(ms: number, count = 1): void {
			for (let i = 0; i < count; i++)
				guard.run(() => {
					ticks++;
					time += ms;
				});
		},
		throws(error: unknown, count = 1): void {
			for (let i = 0; i < count; i++)
				guard.run(() => {
					ticks++;
					throw error;
				});
		},
	};
}

describe("TickGuard", () => {
	it("carries on after two failures in a row", () => {
		const { guard, throws, takes, ticks } = setUp();
		throws(new Error("a"), 2);
		takes(1);
		throws(new Error("a"), 2);
		assert.equal(guard.stopped, false);
		assert.equal(ticks(), 5);
	});

	it("stops after three failures in a row, and ticks no more", () => {
		const { guard, throws, takes, ticks } = setUp();
		throws(new Error("a"), 3);
		assert.equal(guard.stopped, true);
		takes(1, 5);
		assert.equal(ticks(), 3);
	});

	it("carries on when only nine in a row are slow", () => {
		const { guard, takes } = setUp();
		takes(51, 9);
		takes(1);
		takes(51, 9);
		assert.equal(guard.stopped, false);
	});

	it("stops after ten slow ones in a row", () => {
		const { guard, takes } = setUp();
		takes(51, 9);
		assert.equal(guard.stopped, false);
		takes(51);
		assert.equal(guard.stopped, true);
	});

	it("does not call exactly 50 ms slow", () => {
		const { guard, takes } = setUp();
		takes(50, 10);
		assert.equal(guard.stopped, false);
	});

	it("logs an error once, with its stack, and why it stopped once", () => {
		const { logged, throws } = setUp();
		const error = new Error("a cat fell off");
		throws(error, 6);
		assert.equal(logged.length, 2);
		assert.match(logged[0] as string, /a cat fell off/);
		assert.ok(logged[0]?.includes(error.stack as string));
		assert.match(logged[1] as string, /stopped/);
	});

	it("says why it stopped for slowness", () => {
		const { logged, takes } = setUp();
		takes(51, 20);
		assert.equal(logged.length, 1);
		assert.match(logged[0] as string, /50 ms/);
	});

	it("logs a second, different error too", () => {
		const { logged, throws, takes } = setUp();
		throws(new Error("one"));
		takes(1);
		throws(new Error("two"));
		assert.equal(logged.length, 2);
	});

	it("does not fill the log when every error is another one", () => {
		const { logged, throws, takes } = setUp();
		for (let i = 0; i < 1000; i++) {
			throws(new Error(`at ${i}`));
			takes(1);
		}
		assert.ok(logged.length <= 20, `${logged.length} lines`);
	});

	it("copes with anything being thrown", () => {
		const { guard, throws } = setUp();
		throws(null);
		throws(undefined);
		throws(Object.create(null));
		assert.equal(guard.stopped, true);
	});

	it("counts dressing apart from ticks", () => {
		const { guard } = setUp();
		const fail = () => {
			throw new Error("torn");
		};
		guard.run(fail, "dressing");
		guard.run(() => {});
		guard.run(fail, "dressing");
		guard.run(() => {});
		assert.equal(guard.stopped, false);
		guard.run(fail, "dressing");
		assert.equal(guard.stopped, true);
	});

	it("does not add failures of two kinds together", () => {
		const { guard, throws } = setUp();
		throws(new Error("a"), 2);
		guard.run(() => {
			throw new Error("torn");
		}, "dressing");
		assert.equal(guard.stopped, false);
	});

	it("stops when dressing is slow again and again", () => {
		let time = 0;
		const guard = new TickGuard(
			() => {},
			() => time,
		);
		for (let i = 0; i < 10; i++) {
			guard.run(() => {
				time += 51;
			}, "dressing");
			guard.run(() => {});
		}
		assert.equal(guard.stopped, true);
	});

	it("gives back what ran, and nothing for what failed", () => {
		const { guard, throws } = setUp();
		assert.equal(
			guard.run(() => true),
			true,
		);
		assert.equal(
			guard.run(() => {
				throw new Error("a");
			}),
			undefined,
		);
		assert.equal(
			guard.once("a click", () => 7),
			7,
		);
		throws(new Error("a"), 2);
		assert.equal(
			guard.run(() => true),
			undefined,
		);
	});

	it("logs a failed click, but never stops for one", () => {
		const { guard, logged } = setUp();
		for (let i = 0; i < 20; i++)
			guard.once("a click", () => {
				throw new Error("missed");
			});
		assert.equal(guard.stopped, false);
		assert.equal(logged.length, 1);
		assert.match(logged[0] as string, /^a click failed: .*missed/);
	});

	it("takes no clicks once it has stopped", () => {
		const { guard, throws } = setUp();
		throws(new Error("a"), 3);
		guard.once("a click", () => assert.fail("it ran"));
	});

	it("says once that it stopped, whatever comes of that", () => {
		let told = 0;
		const guard = new TickGuard(
			() => {},
			() => 0,
			() => {
				told++;
				throw new Error("no window");
			},
		);
		for (let i = 0; i < 5; i++)
			guard.run(() => {
				throw new Error("a");
			});
		assert.equal(guard.stopped, true);
		assert.equal(told, 1);
	});

	it("still logs a failed tick after many different failed clicks", () => {
		const { guard, logged, throws } = setUp();
		for (let i = 0; i < 20; i++)
			guard.once("a click", () => {
				throw new Error(`missed ${i}`);
			});
		assert.equal(logged.length, 10);
		throws(new Error("torn"));
		assert.match(logged[10] as string, /^a tick failed: .*torn/);
	});

	it("gives back what it started, and goes on", () => {
		const { guard, logged } = setUp();
		assert.equal(
			guard.start(() => 7),
			7,
		);
		assert.equal(guard.stopped, false);
		assert.deepEqual(logged, []);
	});

	it("counts a failed start as stopped", () => {
		const logged: string[] = [];
		let told = 0;
		const guard = new TickGuard(
			(text) => logged.push(text),
			() => 0,
			() => told++,
		);
		const app = guard.start(() => {
			throw new Error("no art");
		});
		assert.equal(app, undefined);
		assert.equal(guard.stopped, true);
		assert.equal(told, 1);
		assert.equal(logged.length, 2);
		assert.match(logged[0] as string, /^starting failed: .*no art/);
		assert.match(logged[1] as string, /^stopped, because starting failed/);
		guard.once("a click", () => assert.fail("it ran"));
	});
});
