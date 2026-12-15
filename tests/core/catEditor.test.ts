import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CatEditor } from "../../src/core/catEditor.ts";
import {
	type CatRecord,
	convertLegacyCats,
	normalizeCats,
} from "../../src/core/cats.ts";

/** A small repeatable stand-in for Math.random. */
function seeded(seed: number): () => number {
	let a = seed * 0x9e3779b1;
	return () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function setup(
	count: number,
	seed = 1,
): { editor: CatEditor; saves: CatRecord[][] } {
	const saves: CatRecord[][] = [];
	const cats = convertLegacyCats({ "cat-count": count });
	const save = (next: CatRecord[]) => saves.push(next);
	return { editor: new CatEditor(cats, save, seeded(seed)), saves };
}

/** Adopt a cat where there is room for one. */
function adopted(editor: CatEditor): CatRecord {
	const cat = editor.adopt();
	assert.ok(cat);
	return cat;
}

describe("CatEditor", () => {
	it("adopts valid, varied cats with names nobody has", () => {
		for (let seed = 1; seed <= 200; seed++) {
			const { editor } = setup(1, seed);
			while (editor.canAdopt) editor.adopt();
			assert.deepEqual(normalizeCats(editor.cats), editor.cats);
			assert.equal(new Set(editor.cats.map((c) => c.name)).size, 8);
			assert.equal(new Set(editor.cats.map((c) => c.id)).size, 8);
			assert.equal(
				new Set(editor.cats.slice(0, 6).map((c) => c.fur)).size,
				6,
				"unworn furs first",
			);
			assert.ok(
				editor.cats.every((c) => c.fur !== "custom" && c.size === "normal"),
			);
			assert.equal(editor.adopt(), null, "a ninth");
		}
	});
	it("gives half a regular tail and a third an accessory", () => {
		const all = Array.from({ length: 2000 }, (_, i) =>
			adopted(setup(1, i + 1).editor),
		);
		const share = (f: (c: CatRecord) => boolean) =>
			all.filter((c) => f(c)).length / all.length;
		assert.ok(Math.abs(share((c) => c.tail === "") - 1 / 2) < 0.05);
		assert.ok(Math.abs(share((c) => c.accessory !== "") - 1 / 3) < 0.05);
	});
	it("surprises only a new cat, until its page is left", () => {
		const { editor } = setup(1);
		assert.equal(editor.canSurprise("cat-1"), false);
		const { id } = adopted(editor);
		const before = editor.get(id);
		editor.surprise(id);
		assert.equal(editor.get(id)?.id, id);
		assert.notDeepEqual(editor.get(id), before);
		editor.leavePage();
		assert.equal(editor.canSurprise(id), false);
	});
	it("keeps a typed name through a surprise", () => {
		const { editor } = setup(1);
		const { id } = adopted(editor);
		editor.beginName(id);
		editor.typeName(id, "Bean");
		editor.surprise(id);
		assert.equal(editor.get(id)?.name, "Bean");
	});
	it("counts an emptied name as not typed", () => {
		const { editor } = setup(1);
		const { id, name } = adopted(editor);
		editor.beginName(id);
		editor.typeName(id, "M");
		editor.typeName(id, "");
		editor.endName(id);
		editor.surprise(id);
		assert.notEqual(editor.get(id)?.name, name);
	});
	it("brings back the name the field was entered with when it is emptied", () => {
		const { editor, saves } = setup(1);
		const old = editor.get("cat-1")?.name;
		editor.beginName("cat-1");
		editor.typeName("cat-1", "M");
		editor.typeName("cat-1", " ");
		// At once: the window may be closed before the field is ever left.
		assert.equal(editor.get("cat-1")?.name, old);
		assert.equal(saves.at(-1)?.[0]?.name, old, "and that is what is saved");
		assert.equal(editor.endName("cat-1"), old);
		assert.equal(editor.get("cat-1")?.name, old);
	});
	it("trims a typed name and cuts it at 24 characters", () => {
		const { editor } = setup(1);
		editor.beginName("cat-1");
		editor.typeName("cat-1", ` ${"🐈".repeat(30)} `);
		assert.equal(editor.endName("cat-1"), "🐈".repeat(24));
	});
	it("rehomes any cat but the last, leaving the others alone", () => {
		const { editor } = setup(3);
		const [a, b, c] = editor.cats;
		assert.deepEqual(editor.rehome("cat-2"), b);
		assert.deepEqual(editor.cats, [a, c]);
		editor.rehome("cat-1");
		assert.equal(editor.canRehome, false);
		assert.equal(editor.rehome("cat-3"), null);
	});
	it("undoes the latest rehoming, in place", () => {
		const { editor } = setup(3);
		const all = [...editor.cats];
		editor.rehome("cat-2");
		assert.equal(editor.rehomed?.id, "cat-2");
		editor.undo();
		assert.deepEqual(editor.cats, all);
		assert.equal(editor.undo(), null, "only once");
	});
	it("forgets the rehomed cat when another is adopted or rehomed, or time is up", () => {
		for (const act of [
			(e: CatEditor) => e.adopt(),
			(e: CatEditor) => e.forgetRehomed(),
		]) {
			const { editor } = setup(3);
			editor.rehome("cat-2");
			act(editor);
			assert.equal(editor.undo(), null);
		}
		const { editor } = setup(3);
		editor.rehome("cat-2");
		editor.rehome("cat-1");
		assert.equal(editor.undo()?.id, "cat-1");
	});
	it("survives the cats changing elsewhere", () => {
		const { editor, saves } = setup(2);
		editor.beginName("cat-1");
		editor.rehome("cat-1");
		assert.doesNotThrow(() => editor.endName("cat-1"));
		editor.load(
			convertLegacyCats({ "cat-count": 8 }).map((c) => ({
				...c,
				id: `z${c.id}`,
			})),
		);
		const before = saves.length;
		assert.equal(editor.undo(), null, "a ninth cat");
		editor.update("cat-1", { tail: "long" });
		editor.surprise("cat-1");
		assert.equal(saves.length, before, "a cat that is gone is not edited");
	});
	it("keeps two edits made before the first is loaded back", () => {
		const { editor, saves } = setup(1);
		editor.update("cat-1", { tail: "long" });
		editor.update("cat-1", { size: "small" });
		assert.deepEqual(
			[saves.at(-1)?.[0]?.tail, saves.at(-1)?.[0]?.size],
			["long", "small"],
		);
	});
});
