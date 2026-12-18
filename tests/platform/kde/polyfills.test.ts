import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type Context, createContext, runInContext } from "node:vm";

import { addMissing } from "../../../src/platform/kde/polyfills.ts";

/** The Object and Array of a world of its own, so the tests' own stay as they are. */
function builtins(context: Context): {
	Object: ObjectConstructor;
	Array: ArrayConstructor;
} {
	return runInContext("({ Object, Array })", context);
}

/** An engine without the three, as Qt's is, after addMissing has been at it. */
function patchedQt(): Context {
	const context = createContext();
	runInContext(
		"delete Object.hasOwn; delete Array.prototype.at; delete Array.prototype.flatMap;",
		context,
	);
	assert.equal(runInContext("typeof [].at", context), "undefined");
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
		const { Object: O, Array: A } = builtins(context);
		const own = [O.hasOwn, A.prototype.at, A.prototype.flatMap];
		addMissing({ Object: O, Array: A });
		assert.deepEqual([O.hasOwn, A.prototype.at, A.prototype.flatMap], own);
	});
});
