import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { WorkQueue } from "../../../src/platform/kde/queue.ts";
import { turn } from "../../support/kde/harness.ts";

describe("WorkQueue", () => {
	it("does so many jobs at a time, in order", () => {
		const queue = new WorkQueue();
		const done: number[] = [];
		for (let i = 0; i < 10; i++) void queue.add(() => done.push(i));
		assert.deepEqual(done, []);
		assert.equal(queue.run(4), true);
		assert.deepEqual(done, [0, 1, 2, 3]);
		assert.equal(queue.run(4), true);
		assert.deepEqual(done, [0, 1, 2, 3, 4, 5, 6, 7]);
		assert.equal(queue.run(4), false);
		assert.deepEqual(done, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
	});

	for (const [each, jobs] of [
		[0, 4],
		[3, 3],
		[60, 1],
	] as const)
		it(`does ${jobs} of at most 4 in 8 ms when each takes ${each} ms`, () => {
			let time = 1000;
			let done = 0;
			const queue = new WorkQueue();
			for (let i = 0; i < 10; i++)
				void queue.add(() => {
					time += each;
					done++;
				});
			assert.equal(
				queue.run(4, 8, () => time),
				true,
			);
			assert.equal(done, jobs);
			// The rest is not lost.
			while (queue.run(4, 8, () => time));
			assert.equal(done, 10);
		});

	it("has nothing to do when empty", () => {
		assert.equal(new WorkQueue().run(4), false);
	});

	it("gives back what a job returns", async () => {
		const queue = new WorkQueue();
		const answer = queue.add(() => 42);
		queue.run(1);
		assert.equal(await answer, 42);
	});

	it("rejects only the promise of a job that throws", async () => {
		const queue = new WorkQueue();
		const bad = queue.add(() => {
			throw new Error("torn");
		});
		const good = queue.add(() => "whole");
		assert.equal(queue.run(4), false);
		await assert.rejects(bad, /torn/);
		assert.equal(await good, "whole");
	});

	it("does not count those that come to nothing", async () => {
		// As with fur that was changed again before it was made.
		const queue = new WorkQueue();
		const bad = Array.from({ length: 10 }, () =>
			queue.add(() => {
				throw new Error("nobody wears it");
			}),
		);
		let done = 0;
		for (let i = 0; i < 5; i++) void queue.add(() => done++);
		assert.equal(queue.run(4), true);
		assert.equal(done, 4);
		for (const job of bad) await assert.rejects(job, /nobody/);
	});

	it("takes no longer over those either", async () => {
		let time = 0;
		const queue = new WorkQueue();
		const bad = Array.from({ length: 10 }, () =>
			queue.add(() => {
				time += 3;
				throw new Error("slow and torn");
			}),
		);
		queue.run(4, 8, () => time);
		assert.equal(time, 9);
		while (queue.run(4, 8, () => time));
		for (const job of bad) await assert.rejects(job, /torn/);
	});

	it("leaves a job that follows from another to a later run", async () => {
		const queue = new WorkQueue();
		let second = false;
		void queue
			.add(() => {})
			.then(() =>
				queue.add(() => {
					second = true;
				}),
			);
		assert.equal(queue.run(4), false);
		await turn();
		assert.equal(second, false);
		assert.equal(queue.run(4), false);
		assert.equal(second, true);
	});

	it("does what can wait only once nothing else is left", () => {
		const queue = new WorkQueue();
		const done: string[] = [];
		void queue.add(() => done.push("later 1"), true);
		void queue.add(() => done.push("later 2"), true);
		for (const job of ["a", "b", "c"]) void queue.add(() => done.push(job));
		assert.equal(queue.run(2), true);
		assert.deepEqual(done, ["a", "b"]);
		assert.equal(queue.run(2), true);
		assert.deepEqual(done, ["a", "b", "c", "later 1"]);
		assert.equal(queue.run(2), false);
		assert.equal(done.at(-1), "later 2");
	});

	it("drops only what could wait, and says so", async () => {
		const queue = new WorkQueue();
		const later = queue.add(() => assert.fail("it ran"), true);
		const job = queue.add(() => "done");
		queue.dropLater();
		assert.equal(queue.run(4), false);
		await assert.rejects(later, /dropped/);
		assert.equal(await job, "done");
	});

	it("forgets what it had to do", () => {
		const queue = new WorkQueue();
		void queue.add(() => assert.fail("it ran"));
		void queue.add(() => assert.fail("it ran"), true);
		queue.clear();
		assert.equal(queue.run(4), false);
	});
});
