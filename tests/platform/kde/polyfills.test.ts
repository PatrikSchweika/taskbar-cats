import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type Context, createContext, runInContext } from "node:vm";

import { addMissing } from "../../../src/platform/kde/polyfills.ts";

/** Those of a world of its own, so the tests' own stay as they are. */
function builtins(context: Context): {
	Object: ObjectConstructor;
	Array: ArrayConstructor;
	String: StringConstructor;
} {
	return runInContext("({ Object, Array, String })", context);
}

/** An engine without the four, as Qt's is, after addMissing has been at it. */
function patchedQt(): Context {
	const context = createContext();
	runInContext(
		"delete Object.hasOwn; delete Array.prototype.at; delete Array.prototype.flatMap; delete String.prototype.at;",
		context,
	);
	assert.equal(runInContext("typeof [].at", context), "undefined");
	assert.equal(runInContext("typeof ''.at", context), "undefined");
	addMissing(builtins(context));
	return context;
}

/** What `code` gives in there. Through JSON, as its arrays are not our arrays. */
function result(code: string, context = patchedQt()): unknown {
	const json = runInContext(`JSON.stringify(${code})`, context);
	return json === undefined ? undefined : JSON.parse(json);
}

describe("addMissing", () => {
	it("adds Array.prototype.at", () => {
		assert.equal(result("[1, 2].at(-1)"), 2);
		assert.equal(result("[1, 2].at(0)"), 1);
		assert.equal(result("[1, 2].at(5)"), undefined);
		assert.equal(result("[1, 2].at(-3)"), undefined);
	});

	it("rounds a fraction towards zero in at, as the real one does", () => {
		assert.equal(result("[1, 2].at(1.7)"), 2);
		assert.equal(result("[1, 2].at(-0.5)"), 1);
		assert.equal(result("[1, 2].at(NaN)"), 1);
	});

	it("adds String.prototype.at", () => {
		assert.equal(result('"cat".at(-1)'), "t");
		assert.equal(result('"cat".at(0)'), "c");
		assert.equal(result('"cat".at(1.7)'), "a");
		assert.equal(result('"cat".at(NaN)'), "c");
		assert.equal(result('"cat".at(3)'), undefined);
		assert.equal(result('"cat".at(-4)'), undefined);
		assert.equal(result('"".at(0)'), undefined);
	});

	it("adds Array.prototype.flatMap", () => {
		assert.deepEqual(result("[1, 2].flatMap((n) => [n, n])"), [1, 1, 2, 2]);
		assert.deepEqual(result("[1, 2].flatMap((n) => n)"), [1, 2]);
		assert.deepEqual(result("[1, 2].flatMap(() => [])"), []);
	});

	it("flattens one level and no more", () => {
		assert.deepEqual(result("[1].flatMap((n) => [[n]])"), [[1]]);
	});

	it("gives flatMap's callback the index and the array", () => {
		assert.deepEqual(
			result("[7, 8].flatMap((n, i, all) => [i, all.length])"),
			[0, 2, 1, 2],
		);
	});

	it("adds Object.hasOwn, which ignores what is inherited", () => {
		assert.equal(result('Object.hasOwn({ a: 1 }, "a")'), true);
		assert.equal(result('Object.hasOwn({ a: 1 }, "toString")'), false);
		assert.equal(result('Object.hasOwn(Object.create(null), "a")'), false);
	});

	it("adds nothing a for-in loop would trip over", () => {
		assert.deepEqual(
			result(
				"(() => { const seen = []; for (const key in [1]) seen.push(key); return seen; })()",
			),
			["0"],
		);
		assert.equal(
			result('Object.prototype.propertyIsEnumerable.call(Object, "hasOwn")'),
			false,
		);
	});

	it("leaves the engine's own alone where it has them", () => {
		const context = createContext();
		const all = builtins(context);
		const { Object: O, Array: A, String: S } = all;
		const now = () => [
			O.hasOwn,
			A.prototype.at,
			A.prototype.flatMap,
			S.prototype.at,
		];
		const own = now();
		addMissing(all);
		assert.deepEqual(now(), own);
	});
});
