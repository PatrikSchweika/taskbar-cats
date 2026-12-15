import Gio from "gi://Gio";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { lookFiles } from "../../../src/platform/gnome/lookFiles.ts";

describe("lookFiles", () => {
	it("tries a directory again after it could not be made", async (t) => {
		const io = lookFiles("/sprites", new Gio.Cancellable());
		const finish = t.mock.method(
			Gio.File.prototype,
			"make_directory_finish",
			() => {
				throw new Error("disk full");
			},
		);
		await assert.rejects(io.make("red", "idle_0.svg", "<svg/>"), /disk full/);
		finish.mock.restore();
		await io.make("red", "idle_0.svg", "<svg/>");
	});

	it("makes a directory again in case it was cleared away since", async (t) => {
		const io = lookFiles("/sprites", new Gio.Cancellable());
		const made = t.mock.method(Gio.File.prototype, "make_directory_async");
		const makeFrames = () =>
			Promise.all(
				["idle_0.svg", "idle_1.svg"].map((f) => io.make("red", f, "<svg/>")),
			);
		await makeFrames();
		assert.equal(made.mock.callCount(), 2, "frames made together share it");
		await makeFrames();
		assert.equal(made.mock.callCount(), 4);
	});
});
