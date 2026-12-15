import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { resolveCatLook } from "../../../src/core/looks.ts";
import { SpriteSet } from "../../../src/platform/gnome/sprites.ts";
import { makeSettings } from "../../support/core/harness.ts";
import { resetEnv, testEnv } from "../../support/gnome/env.ts";
import Gio, { __finishIO } from "../../support/gnome/stubs/Gio.ts";

const SRC = join(
	dirname(fileURLToPath(import.meta.url)),
	"..",
	"..",
	"..",
	"src",
);

type Cancellable = Parameters<typeof SpriteSet.load>[1];

/** Load to completion; null if the set never arrived. */
function load(
	path = SRC,
	cancellable = new Gio.Cancellable(),
): SpriteSet | null {
	let loaded: SpriteSet | null = null;
	SpriteSet.load(path, cancellable as unknown as Cancellable, (set) => {
		loaded = set;
	});
	assert.equal(loaded, null, "must not read synchronously");
	Gio.__finishReads();
	return loaded;
}

function loadOrFail(): SpriteSet {
	const set = load();
	assert.ok(set, "sprites did not load");
	return set;
}

/** A loaded set with a cat in `palette`, its frames made. */
async function wearing(palette: string): Promise<SpriteSet> {
	const set = loadOrFail();
	const settings = makeSettings({ catPalettes: [palette] });
	set.wear([resolveCatLook(settings, 0, set.palettes, null)]);
	await __finishIO();
	return set;
}

describe("SpriteSet", () => {
	beforeEach(() => resetEnv());

	it("loads the generated manifest", () => {
		const set = loadOrFail();
		assert.ok(set.palettes.length >= 1);
		assert.ok(set.palettes.includes("tabby-orange"));
		for (const animation of [
			"idle",
			"walk",
			"run",
			"sit",
			"scratch",
			"sleep",
			"pounce",
		])
			assert.ok(set.animations[animation] >= 1, `missing ${animation}`);
	});

	it("hands out one icon per frame, pointing at the right file", async () => {
		const set = await wearing("tabby-orange");
		const frames = set.frames("tabby-orange", "walk");
		assert.equal(frames.length, set.animations.walk);
		const paths = frames.map((f) => (f as unknown as { path: string }).path);
		assert.ok(paths[0].endsWith("tabby-orange/walk_0.svg"), paths[0]);
		assert.equal(new Set(paths).size, paths.length, "frames must be distinct");
	});

	it("hands out the prop frames too", () => {
		const set = loadOrFail();
		const bed = set.propFrames("bed");
		assert.equal(bed.length, 1);
		assert.ok(
			(bed[0] as unknown as { path: string }).path.endsWith("props/bed_0.svg"),
		);
		assert.equal(set.propFrames("mouse").length, 2);
		assert.equal(set.propFrames("scratcher").length, 2);
	});

	it("falls back to idle for an animation it does not have", async () => {
		const set = await wearing("tabby-orange");
		const fallback = set.frames("tabby-orange", "moonwalk");
		assert.ok(fallback.length > 0);
		assert.deepEqual(fallback, set.frames("tabby-orange", "idle"));
	});

	it("returns nothing for a look nobody wears", () => {
		assert.deepEqual(loadOrFail().frames("chartreuse", "walk"), []);
	});

	it("logs an error when the assets are missing", () => {
		assert.equal(load("/nonexistent/path"), null);
		assert.equal(testEnv().loggedErrors.length, 1);
		assert.match(testEnv().loggedErrors[0], /manifest\.json/);
	});

	it("stays silent when cancelled", () => {
		const cancellable = new Gio.Cancellable();
		cancellable.cancel();
		assert.equal(load(SRC, cancellable), null);
		assert.deepEqual(testEnv().loggedErrors, []);
	});
});
