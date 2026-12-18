import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CatEditor } from "../../src/core/catEditor.ts";
import { type CatRecord, convertLegacyCats } from "../../src/core/cats.ts";
import { Rehoming, UNDO_MS } from "../../src/core/rehoming.ts";

/** A clock that moves only when told to. */
class Clock {
	private _now = 0;
	private _timers: { at: number; fn: () => void }[] = [];

	readonly after = (ms: number, fn: () => void): (() => void) => {
		const timer = { at: this._now + ms, fn };
		this._timers.push(timer);
		return () => {
			this._timers = this._timers.filter((other) => other !== timer);
		};
	};

	get waiting(): number {
		return this._timers.length;
	}

	pass(ms: number): void {
		this._now += ms;
		const due = this._timers.filter((timer) => timer.at <= this._now);
		this._timers = this._timers.filter((timer) => timer.at > this._now);
		for (const { fn } of due) fn();
	}
}

function setup(count: number) {
	const clock = new Clock();
	/** What happened, in order: each save, and each message shown. */
	const log: string[] = [];
	const cats = convertLegacyCats({ "cat-count": count });
	const save = (next: CatRecord[]) =>
		log.push(`saved ${next.map((cat) => cat.id).join(" ")}`);
	const editor = new CatEditor(cats, save);
	const rehoming: Rehoming = new Rehoming(editor, clock.after, () =>
		log.push(`message ${rehoming.message}`),
	);
	const ids = () => editor.cats.map((cat) => cat.id);
	const [a, b, c] = cats as [CatRecord, CatRecord, CatRecord];
	return { clock, log, editor, rehoming, ids, a, b, c };
}

describe("Rehoming", () => {
	it("says who left, and brings it back to its old place", () => {
		const { clock, editor, rehoming, ids, a, b, c } = setup(3);
		assert.equal(rehoming.message, null);
		assert.equal(rehoming.rehome(b.id), true);
		assert.equal(rehoming.message, `${b.name} found a new home.`);
		assert.deepEqual(ids(), [a.id, c.id]);

		clock.pass(UNDO_MS - 1);
		rehoming.undo();
		assert.deepEqual(editor.cats, [a, b, c]);
		assert.equal(rehoming.message, null);
		assert.equal(clock.waiting, 0);
	});

	it("is final after eight seconds", () => {
		const { clock, editor, rehoming, ids, b, c, a } = setup(3);
		assert.equal(UNDO_MS, 8000);
		rehoming.rehome(a.id);
		clock.pass(7999);
		assert.notEqual(rehoming.message, null);
		clock.pass(1);
		assert.equal(rehoming.message, null);
		assert.equal(editor.rehomed, null);
		rehoming.undo();
		assert.deepEqual(ids(), [b.id, c.id]);
	});

	it("gives the second cat its own eight seconds, and only it comes back", () => {
		const { clock, rehoming, ids, a, b, c } = setup(3);
		rehoming.rehome(a.id);
		clock.pass(5000);
		rehoming.rehome(b.id);
		assert.equal(clock.waiting, 1);
		clock.pass(5000);
		assert.equal(rehoming.message, `${b.name} found a new home.`);
		rehoming.undo();
		rehoming.undo();
		assert.deepEqual(ids(), [b.id, c.id]);
	});

	it("takes the message away when told to, and the undo with it", () => {
		const { clock, rehoming, ids, a, b, c } = setup(3);
		rehoming.rehome(a.id);
		rehoming.drop();
		assert.equal(rehoming.message, null);
		assert.equal(clock.waiting, 0);
		rehoming.undo();
		assert.deepEqual(ids(), [b.id, c.id]);
	});

	it("keeps the last cat", () => {
		const { clock, log, rehoming, ids, a } = setup(1);
		assert.equal(rehoming.rehome(a.id), false);
		assert.equal(rehoming.message, null);
		assert.equal(clock.waiting, 0);
		assert.deepEqual(ids(), [a.id]);
		assert.deepEqual(log, []);
	});

	it("says nothing about a cat that is gone already", () => {
		const { clock, log, rehoming } = setup(2);
		assert.equal(rehoming.rehome("nobody"), false);
		assert.equal(rehoming.message, null);
		assert.equal(clock.waiting, 0);
		assert.deepEqual(log, []);
	});

	it("takes the old message away before anything else happens", () => {
		const { clock, log, rehoming, a, b, c } = setup(3);
		rehoming.rehome(a.id);
		rehoming.rehome(b.id);
		rehoming.undo();
		rehoming.rehome(b.id);
		clock.pass(UNDO_MS);
		rehoming.drop();
		assert.deepEqual(log, [
			`saved ${b.id} ${c.id}`,
			`message ${a.name} found a new home.`,
			"message null",
			`saved ${c.id}`,
			`message ${b.name} found a new home.`,
			"message null",
			`saved ${b.id} ${c.id}`,
			`saved ${c.id}`,
			`message ${b.name} found a new home.`,
			"message null",
		]);
	});
});
