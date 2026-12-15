import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Echoes } from "../../../src/platform/win32/renderer/echoes.ts";

describe("Echoes", () => {
	it("calls an answer old while a newer change is still on its way", () => {
		const echoes = new Echoes<string[]>();
		echoes.sent(["a"]);
		echoes.sent(["a", "b"]);
		assert.equal(echoes.isOld(["a"]), true);
		assert.equal(echoes.isOld(["a", "b"]), false);
	});

	it("takes a change made elsewhere at once", () => {
		const echoes = new Echoes<string[]>();
		assert.equal(echoes.isOld(["x"]), false);
		echoes.sent(["a"]);
		assert.equal(echoes.isOld(["x"]), false);
	});

	it("is not held up by a change that never gets an answer", () => {
		// Nothing comes back for a change that changed nothing.
		const echoes = new Echoes<string[]>();
		echoes.sent(["a"]);
		echoes.sent(["b"]);
		assert.equal(echoes.isOld(["b"]), false);
		echoes.sent(["c"]);
		assert.equal(echoes.isOld(["c"]), false);
	});
});
