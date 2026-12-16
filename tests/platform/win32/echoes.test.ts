import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Echoes } from "../../../src/platform/win32/renderer/echoes.ts";

describe("Echoes", () => {
	it("calls an answer old while a newer change is still on its way", () => {
		const echoes = new Echoes(["a"]);
		echoes.sent(["b"]);
		echoes.sent(["c"]);
		assert.equal(echoes.isOld(["b"]), true);
		assert.equal(echoes.isOld(["c"]), false);
	});

	it("calls the answer to another setting old while a change is on its way", () => {
		// Main answers everything with all the settings, so moving a slider just
		// before brings back the cats from before the change.
		const echoes = new Echoes(["a"]);
		echoes.sent(["b"]);
		assert.equal(echoes.isOld(["a"]), true);
		echoes.sent(["c"]);
		assert.equal(echoes.isOld(["b"]), true);
		assert.equal(echoes.isOld(["c"]), false);
	});

	it("takes a change made elsewhere when nothing is on its way", () => {
		const echoes = new Echoes(["a"]);
		assert.equal(echoes.isOld(["x"]), false);
		echoes.sent(["b"]);
		assert.equal(echoes.isOld(["b"]), false);
		assert.equal(echoes.isOld(["y"]), false);
	});

	it("does not wait for an answer to a change that changed nothing", () => {
		// Main only answers when something did.
		const echoes = new Echoes(["a"]);
		echoes.sent(["a"]);
		assert.equal(echoes.isOld(["x"]), false, "same as at the start");
		echoes.sent(["x"]);
		assert.equal(echoes.isOld(["y"]), false, "same as what came in");
		echoes.sent(["b"]);
		echoes.sent(["b"]);
		assert.equal(echoes.isOld(["b"]), false, "same as what was sent");
		assert.equal(echoes.isOld(["z"]), false);
	});
});
