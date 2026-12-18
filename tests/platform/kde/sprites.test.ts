import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { drawnSize } from "../../../src/platform/kde/sprites.ts";
import { ART } from "../../support/kde/harness.ts";

describe("drawnSize", () => {
	it("gives every pixel of the art whole pixels on the screen", () => {
		assert.equal(drawnSize(1), 32);
		assert.equal(drawnSize(2), 32);
		assert.equal(drawnSize(1.5), 64);
		assert.equal(drawnSize(1.25), 128);
		assert.equal(drawnSize(1.75), 128);
	});

	it("comes close on scales where that takes too large a picture", () => {
		assert.equal(drawnSize(1.05), 128);
	});

	it("fits the art, all of which is on one grid", () => {
		for (const [path, svg] of Object.entries(ART.svgs))
			assert.match(svg, /^<svg [^>]*viewBox="0 0 32 32"/, path);
	});
});
