# Adopt, Shape and Rehome Individual Cats: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the cat count with individual cats that are adopted, shaped on their own page, and rehomed, on GNOME and Windows.

**Architecture:** Each cat becomes one record with an `id`, kept in `Settings.cats`. All decisions (reading, converting, random cats, adopt, rehome, undo, name editing) live in `src/core` behind a `CatEditor`, so the two settings windows only draw and pass on clicks. The colony matches cats on screen to records by `id`.

**Tech Stack:** TypeScript, node:test, GJS with GTK4 and libadwaita, Electron, Biome.

**Spec:** `docs/superpowers/specs/2026-12-15-adopt-and-rehome-cats-design.md`

## Global Constraints

- An update never changes an existing cat's fur, name or size. Only unnamed cats gain a name.
- 1 to 8 cats. Names are typed up to 24 characters; a longer existing name stays until edited.
- Sizes: small 75%, normal 100%, large 130% of the dock icon size, kept within 16 to 128 px.
- Conversion and repairs contain no randomness.
- GNOME Shell 45 to 50: only libadwaita 1.4 features (`push_subpage`, `pop_subpage`, `add_toast`). No `Adw.EntryRow.max_length`, `Adw.ToggleGroup` or `Adw.PreferencesDialog`.
- Old GNOME keys stay in the schema, are read only for conversion, and are never written.
- Copy, exactly: `Your cats`, `Adopt`, `Surprise me`, `Rehome <name>`, `<name> found a new home.`, `Undo`, `Eight cats is a full house.`, `Your last cat can't be rehomed.`, `Own colours`, `Exact (<n> px)`, `Technical`.
- No personalities, entrances or new art. Do not change `version` in `package.json`.
- Every task ends with `npm run check` passing (740 tests pass before this work). Work on branch `feature/adopt-and-rehome-cats`; do not push.

## Review Focus

1. A name with markup, quotes or emoji (`Tom & "Jerry" <b>🐈`) is stored and shown as typed. (Task 1 test; plain-text widgets in Tasks 5 and 6)
2. Settings change elsewhere while a page or an Undo is open: a vanished cat is not edited, and Undo never makes a ninth cat. (Task 2)
3. Two quick edits before the first save comes back both survive. (Task 2)
4. A cat is rehomed in the middle of a game or a nap in a bed: its partner carries on and the bed is free again. (Task 4)
5. The `cats` key is reset while the extension runs: the old settings are converted again, and the dock is never left without cats. (Task 3)

## File Structure

| File | Responsibility |
|---|---|
| `src/core/cats.ts` (new) | The cat record: types, reading, repairing, converting, encoding, size in pixels |
| `src/core/catEditor.ts` (new) | Everything a settings window can do to the cats |
| `src/core/catText.ts` (new) | Labels and the one-line description |
| `src/platform/gnome/cats.ts` (new) | `cats` in GSettings |
| `src/platform/gnome/catList.ts`, `catPage.ts` (new) | The GNOME list and page |
| `src/platform/win32/renderer/dom.ts`, `groups.ts`, `catList.ts`, `catPage.ts` (new) | Shared DOM helpers, setting groups, the Windows list and page |

Import direction, to avoid cycles: `config.ts` → `cats.ts` → `looks.ts` → `coat.ts`. `looks.ts` may import only *types* from `config.ts`.

---

### Task 1: The cat record

**Files:**
- Create: `src/core/cats.ts`
- Modify: `src/core/coat.ts`, `src/core/config.ts`, `src/core/looks.ts`, and importers of the moved names
- Test: `tests/core/cats.test.ts`

**Interfaces:**
- Produces, in `coat.ts`: `CUSTOM_PALETTE = "custom"` (moved from `config.ts`) and `FURS: readonly string[]`, the keys of `PALETTES` sorted.
- Produces, in `cats.ts`:
  - `type CatSize = "small" | "normal" | "large" | number`
  - `interface CatRecord { id: string; name: string; fur: string; coat: string; tail: string; accessory: string; size: CatSize }`
  - `MAX_CATS = 8`, `NAME_MAX = 24`, `CATS_KEY = "cats"`, `CAT_SIZE_MIN = 16`, `CAT_SIZE_MAX = 128`
  - `LEGACY_CAT_KEYS = { count: "cat-count", names: "cat-names", palettes: "cat-palettes", coats: "cat-coats", accessories: "cat-accessories", tails: "cat-tails", sizes: "cat-sizes" } as const`
  - `CAT_NAMES: readonly string[]`: at least 40 distinct names of at most 24 characters. Append only.
  - `normalizeCats(raw: unknown): CatRecord[]`, empty when nothing is usable
  - `convertLegacyCats(src: Record<string, unknown>): CatRecord[]`
  - `readCats(src: Record<string, unknown>): { cats: CatRecord[]; converted: boolean }`
  - `encodeCats(cats: readonly CatRecord[]): string[]` and `decodeCats(stored: readonly string[]): unknown[]`, one JSON text per cat; text that does not parse becomes `null`
  - `sizeInPixels(size: CatSize, autoSize: number): number`
- `normalizeStringList` and `normalizeCatSizes` move here from `config.ts`.

- [ ] **Step 1: Write the failing tests**

```ts
const COAT = "stripes #112233 #445566 #778899";
const whole = {
	id: "x1", name: "Miso", fur: "calico", coat: "", tail: "fluffy",
	accessory: "bell #c0392b", size: "large",
};

describe("normalizeCats", () => {
	it("keeps a whole record as it is", () =>
		assert.deepEqual(normalizeCats([whole]), [whole]));
	it("drops entries that are not objects and everything after the eighth", () => {
		assert.deepEqual(normalizeCats([null, "cat", 7, [], whole]), [whole]);
		const nine = Array.from({ length: 9 }, (_, i) => ({ ...whole, id: `x${i}` }));
		assert.equal(normalizeCats(nine).length, 8);
	});
	it("is empty for anything that holds no cat", () => {
		for (const raw of [undefined, null, "cats", {}, [], [null]])
			assert.deepEqual(normalizeCats(raw), []);
	});
	it("repairs each bad field on its own", () => {
		const [cat] = normalizeCats([
			{ id: 5, name: "  ", fur: "toString", coat: "junk", tail: "x", accessory: "crown #fff", size: "huge" },
		]);
		assert.deepEqual(cat, {
			id: "cat-1", name: CAT_NAMES[0], fur: "tabby-orange", coat: "", tail: "",
			accessory: "", size: "normal",
		});
	});
	it("gives custom fur without a readable coat the fallback fur", () => {
		assert.equal(normalizeCats([{ ...whole, fur: "custom" }])[0]?.fur, "tabby-orange");
		assert.equal(normalizeCats([{ ...whole, fur: "custom", coat: COAT }])[0]?.fur, "custom");
	});
	it("clamps an exact size", () =>
		assert.deepEqual(
			[4, 64.4, 999].map((size) => normalizeCats([{ ...whole, size }])[0]?.size),
			[16, 64, 128],
		));
	it("repairs ids and names the same way on every read, clashing with none", () => {
		const raw = [{ ...whole }, { ...whole }, { id: "cat-1", name: CAT_NAMES[0] }, {}];
		const cats = normalizeCats(raw);
		assert.deepEqual(cats, normalizeCats(raw));
		assert.equal(cats[0]?.id, "x1", "the first of two keeps the id");
		assert.equal(cats[2]?.id, "cat-1", "a good id is not taken by a repair");
		assert.equal(new Set(cats.map((c) => c.id)).size, 4);
		assert.equal(cats[3]?.name, CAT_NAMES[1]);
	});
});

describe("convertLegacyCats", () => {
	it("turns untouched settings into the three cats of today, with names", () => {
		const cats = convertLegacyCats({});
		assert.deepEqual(cats.map((c) => c.fur), ["black", "calico", "grey-tabby"]);
		assert.deepEqual(cats.map((c) => c.name), CAT_NAMES.slice(0, 3));
		assert.deepEqual(cats.map((c) => c.id), ["cat-1", "cat-2", "cat-3"]);
		assert.ok(cats.every((c) => c.size === "normal"));
	});
	it("freezes Auto fur at the cat's turn, also past the sixth", () => {
		const furs = convertLegacyCats({ "cat-count": 8 }).map((c) => c.fur);
		assert.deepEqual(furs, [...FURS, FURS[0], FURS[1]]);
	});
	it("keeps what each cat has and drops leftovers beyond the count", () => {
		const cats = convertLegacyCats({
			"cat-count": 2,
			"cat-names": [" Bean ", "", "Gone"],
			"cat-palettes": ["custom", "siamese"],
			"cat-coats": [COAT, COAT],
			"cat-tails": ["", "long"],
			"cat-accessories": ["bow #00ff00"],
			"cat-sizes": [0, 72],
		});
		assert.deepEqual(cats, [
			{ id: "cat-1", name: "Bean", fur: "custom", coat: COAT, tail: "", accessory: "bow #00ff00", size: "normal" },
			{ id: "cat-2", name: CAT_NAMES[0], fur: "siamese", coat: COAT, tail: "long", accessory: "", size: 72 },
		]);
	});
	it("gives an unreadable custom coat or unknown fur the cat's turn", () => {
		const cats = convertLegacyCats({ "cat-count": 2, "cat-palettes": ["custom", "gone"], "cat-coats": ["junk"] });
		assert.deepEqual(cats.map((c) => c.fur), [FURS[0], FURS[1]]);
	});
	it("never hands out a name a later cat already has", () => {
		const cats = convertLegacyCats({ "cat-count": 2, "cat-names": ["", CAT_NAMES[0]] });
		assert.deepEqual(cats.map((c) => c.name), [CAT_NAMES[1], CAT_NAMES[0]]);
	});
	it("keeps a name longer than 24 characters", () => {
		const name = "x".repeat(40);
		assert.equal(convertLegacyCats({ "cat-names": [name] })[0]?.name, name);
	});
});

describe("readCats", () => {
	it("converts only when there is no usable cat", () => {
		assert.deepEqual(readCats({ cats: [whole], "cat-count": 5 }), { cats: [whole], converted: false });
		const read = readCats({ cats: [null], "cat-count": 5 });
		assert.equal(read.converted, true);
		assert.equal(read.cats.length, 5);
		assert.deepEqual(readCats({ "cat-count": 5 }), read, "twice gives the same cats");
	});
});

it("stores any name as typed", () => {
	const cat = { ...whole, name: 'Tom & "Jerry" <b>🐈' };
	assert.deepEqual(normalizeCats(decodeCats(encodeCats([cat]))), [cat]);
	assert.deepEqual(decodeCats(["{oops"]), [null]);
});

it("works out sizes from the dock's icons", () => {
	assert.deepEqual(
		(["small", "normal", "large", 72] as const).map((s) => sizeInPixels(s, 40)),
		[30, 40, 52, 72],
	);
	assert.deepEqual([sizeInPixels("small", 20), sizeInPixels("large", 120)], [16, 128]);
});

it("has enough names", () => {
	assert.ok(new Set(CAT_NAMES).size >= 40);
	assert.ok(CAT_NAMES.every((n) => n.length <= NAME_MAX));
});
```

- [ ] **Step 2:** Run `node --import ./tests/support/hooks.ts --test tests/core/cats.test.ts`. Expected: FAIL, `cats.ts` not found.
- [ ] **Step 3: Implement.** Collect all good ids and names in a first pass, so a repair never takes one a later cat holds. A repaired id is the first free `cat-<n>` counting from 1. A repaired or missing name is the first of `CAT_NAMES` nobody has. Names are trimmed, not cut. The legacy count defaults to 3, rounded and clamped to 1 to 8. Document at `CAT_NAMES` that it is append only, because conversion depends on its order. Neither `Miso` nor `Bean`, which the tests use, may be among the first eight.
- [ ] **Step 4:** Run `npm run check`. Expected: PASS.
- [ ] **Step 5:** Commit: `Describe each cat as one record`.

---

### Task 2: Everything the settings can do to a cat

**Files:**
- Create: `src/core/catEditor.ts`, `src/core/catText.ts`
- Test: `tests/core/catEditor.test.ts`, `tests/core/catText.test.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces, in `catEditor.ts`:

```ts
type CatPatch = Partial<Omit<CatRecord, "id" | "name">>;
class CatEditor {
	/** @param save is given the whole list after every change. */
	constructor(cats: readonly CatRecord[], save: (cats: CatRecord[]) => void, random?: () => number);
	readonly cats: readonly CatRecord[];
	get(id: string): CatRecord | null;
	load(cats: readonly CatRecord[]): void;   // changed elsewhere; never saves
	get canAdopt(): boolean;
	get canRehome(): boolean;
	adopt(): CatRecord | null;
	canSurprise(id: string): boolean;
	surprise(id: string): void;
	update(id: string, patch: CatPatch): void;
	beginName(id: string): void;              // the field got focus
	typeName(id: string, text: string): void; // saves unless blank
	endName(id: string): string;              // the field lost focus; what it should now show
	leavePage(): void;                        // ends any name edit and Surprise me
	rehome(id: string): CatRecord | null;
	get rehomed(): CatRecord | null;          // who Undo would bring back
	undo(): CatRecord | null;
	forgetRehomed(): void;                    // the message timed out
}
```

- Produces, in `catText.ts`: `FUR_LABELS`, `TAIL_LABELS` (with `"": "Regular"`), `ACCESSORY_LABELS` (with `"": "None"`), `PATTERN_LABELS`, `SIZE_LABELS`, each a `Record<string, string>`; `describeCat(cat: CatRecord): string`. Fur labels: Black, Calico, Grey tabby, Siamese, Orange tabby, White, Custom. The other labels keep today's wording.

- [ ] **Step 1: Write the failing tests.** Use a small seeded generator for `random`. `setup(n)` returns an editor over `convertLegacyCats({ "cat-count": n })` and the list of saves.

```ts
it("adopts valid, varied cats with names nobody has", () => {
	for (let seed = 1; seed <= 200; seed++) {
		const { editor } = setup(1, seed);
		while (editor.canAdopt) editor.adopt();
		assert.deepEqual(normalizeCats(editor.cats), editor.cats);
		assert.equal(new Set(editor.cats.map((c) => c.name)).size, 8);
		assert.equal(new Set(editor.cats.map((c) => c.id)).size, 8);
		assert.equal(new Set(editor.cats.slice(0, 6).map((c) => c.fur)).size, 6, "unworn furs first");
		assert.ok(editor.cats.every((c) => c.fur !== "custom" && c.size === "normal"));
		assert.equal(editor.adopt(), null, "a ninth");
	}
});
it("gives half a regular tail and a third an accessory", () => {
	const all = Array.from({ length: 2000 }, (_, i) => setup(1, i + 1).editor.adopt());
	const share = (f: (c: CatRecord) => boolean) => all.filter((c) => c && f(c)).length / all.length;
	assert.ok(Math.abs(share((c) => c.tail === "") - 1 / 2) < 0.05);
	assert.ok(Math.abs(share((c) => c.accessory !== "") - 1 / 3) < 0.05);
});
it("surprises only a new cat, until its page is left", () => {
	const { editor } = setup(1);
	assert.equal(editor.canSurprise("cat-1"), false);
	const { id } = editor.adopt()!;
	const before = editor.get(id);
	editor.surprise(id);
	assert.equal(editor.get(id)?.id, id);
	assert.notDeepEqual(editor.get(id), before);
	editor.leavePage();
	assert.equal(editor.canSurprise(id), false);
});
it("keeps a typed name through a surprise", () => {
	const { editor } = setup(1);
	const { id } = editor.adopt()!;
	editor.beginName(id);
	editor.typeName(id, "Bean");
	editor.surprise(id);
	assert.equal(editor.get(id)?.name, "Bean");
});
it("brings back the name the field was entered with when it is left empty", () => {
	const { editor } = setup(1);
	const old = editor.get("cat-1")!.name;
	editor.beginName("cat-1");
	editor.typeName("cat-1", "M");
	editor.typeName("cat-1", " ");
	assert.equal(editor.get("cat-1")?.name, "M", "blank is not saved");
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
	assert.deepEqual(editor.rehome(b!.id), b);
	assert.deepEqual(editor.cats, [a, c]);
	editor.rehome(a!.id);
	assert.equal(editor.canRehome, false);
	assert.equal(editor.rehome(c!.id), null);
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
	for (const act of [(e: CatEditor) => e.adopt(), (e: CatEditor) => e.forgetRehomed()]) {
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
	editor.load(convertLegacyCats({ "cat-count": 8 }).map((c) => ({ ...c, id: `z${c.id}` })));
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
	assert.deepEqual([saves.at(-1)?.[0]?.tail, saves.at(-1)?.[0]?.size], ["long", "small"]);
});
```

```ts
it("describes a cat in one line", () => {
	const d = (over: Partial<CatRecord>) => describeCat({ ...cat, ...over });
	assert.equal(d({ fur: "grey-tabby" }), "Grey tabby");
	assert.equal(d({ fur: "calico", tail: "fluffy", accessory: "bell #c0392b" }), "Calico, fluffy tail, bell");
	assert.equal(d({ fur: "grey-tabby", tail: "bobtail" }), "Grey tabby, bobtail");
	assert.equal(d({ fur: "custom", coat: COAT, accessory: "bow #c0392b" }), "Own colours, bow tie");
});
it("has a label for every fur, tail, accessory and pattern", () => {
	for (const fur of [...FURS, "custom"]) assert.ok(FUR_LABELS[fur]);
	for (const tail of ["", ...TAILS]) assert.ok(TAIL_LABELS[tail]);
	for (const name of ["", ...ACCESSORIES]) assert.ok(ACCESSORY_LABELS[name]);
	for (const pattern of PATTERNS) assert.ok(PATTERN_LABELS[pattern]);
});
```

- [ ] **Step 2:** Run both test files. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement.** `random` defaults to `Math.random`. New ids are `c` plus 8 base-36 characters from `random`, rolled again on a clash. `surprise` excludes the cat itself when it looks for unworn furs, and excludes its current name when it picks a new one. Accessory colours come from `#c0392b`, `#2e86ab`, `#3f7a44`, `#8e5ea2`, `#e2bd3f`.
- [ ] **Step 4:** Run `npm run check`. Expected: PASS.
- [ ] **Step 5:** Commit: `Adopt, surprise, rename and rehome cats in one place`.

---

### Task 3: Store and convert the cats on both platforms

The old fields stay in `Settings` until Task 4, so the app keeps working.

**Files:**
- Create: `src/platform/gnome/cats.ts`
- Modify: `src/core/config.ts`, `src/schemas/org.gnome.shell.extensions.taskbar-cats.gschema.xml`, `src/platform/gnome/extension.ts`, `src/platform/win32/config.ts`, `tests/support/gnome/stubs/Gio.ts`
- Test: `tests/core/config.test.ts`, `tests/platform/gnome/cats.test.ts`, `tests/platform/win32/config.test.ts`

**Interfaces:**
- Consumes: `readCats`, `encodeCats`, `decodeCats`, `CATS_KEY`, `LEGACY_CAT_KEYS`.
- Produces: `Settings.cats: CatRecord[]`; `toStorage` writes it as objects under `cats`; `defaultSettings().cats` equals `convertLegacyCats({})`. In `gnome/cats.ts`: `loadCats(settings: Gio.Settings): CatRecord[]`, which saves once if it converted, and `saveCats(settings: Gio.Settings, cats: readonly CatRecord[]): void`.

- [ ] **Step 1: Write the failing tests.** First make the stub's `set_strv` notify through `__change`, as GSettings does.

```ts
// config.test.ts: add CATS_KEY and LEGACY_CAT_KEYS to the "covers every key" set, and:
it("cats is a string list defaulting to empty", () => {
	assert.equal(schema.get("cats")?.type, "as");
	assert.equal(schema.get("cats")?.default, "[]");
});
it("keeps every replaced per-cat key, to convert from", () => {
	for (const key of Object.values(LEGACY_CAT_KEYS)) assert.ok(schema.has(key), key);
	assert.equal(schema.get("cat-count")?.default, "3");
});
it("reads cats, or makes them from the old settings", () => {
	const s = normalizeSettings({ "cat-count": 2, "cat-names": ["Bean"] });
	assert.deepEqual(s.cats.map((c) => c.name), ["Bean", CAT_NAMES[0]]);
	assert.deepEqual(normalizeSettings(toStorage(s)).cats, s.cats);
});

// gnome/cats.test.ts
it("converts once and saves, leaving the old keys alone", () => {
	const settings = new Settings({ cats: [], "cat-count": 2, "cat-names": ["Bean"] });
	const cats = loadCats(settings as never);
	assert.deepEqual(cats.map((c) => c.name), ["Bean", CAT_NAMES[0]]);
	assert.equal(settings.values["cat-count"], 2);
	const saved = settings.values.cats;
	assert.deepEqual(loadCats(settings as never), cats);
	assert.equal(settings.values.cats, saved, "not written again");
});
it("does not write back cats it only repaired", () => {
	const settings = new Settings({ cats: ['{"name":"Bean"}', "{oops"] });
	assert.deepEqual(loadCats(settings as never).map((c) => c.name), ["Bean"]);
	assert.equal((settings.values.cats as string[]).length, 2);
});

// win32/config.test.ts: replaces "does not create a file until something changes"
it("saves the converted cats at once and drops the old keys", () => {
	writeFileSync(join(dir, "settings.json"), JSON.stringify({ "cat-count": 2, "cat-names": ["Bean"], "max-speed": 99 }));
	new ConfigStore(dir);
	const raw = JSON.parse(readFileSync(join(dir, "settings.json"), "utf8"));
	assert.deepEqual(raw.cats.map((c: CatRecord) => c.name), ["Bean", CAT_NAMES[0]]);
	assert.equal(raw["max-speed"], 99);
});
it("saves the first cats of a new install", () => {
	new ConfigStore(dir);
	assert.equal(JSON.parse(readFileSync(join(dir, "settings.json"), "utf8")).cats.length, 3);
});
it("leaves a file it cannot read alone until the user changes something", () => {
	for (const text of ["{ not json", '"just a string"']) {
		writeFileSync(join(dir, "settings.json"), text);
		new ConfigStore(dir);
		assert.equal(readFileSync(join(dir, "settings.json"), "utf8"), text);
	}
});
it("sees a change inside a cat, and nothing in an equal copy", () => {
	const a = defaultSettings();
	const b = structuredClone(a);
	assert.deepEqual(changedKeys(a, b), []);
	b.cats[0]!.tail = "long";
	assert.deepEqual(changedKeys(a, b), ["cats"]);
});
```

- [ ] **Step 2:** Run the three files. Expected: FAIL.
- [ ] **Step 3: Implement.** `changedKeys` compares lists by `JSON.stringify`. The extension sets `cfg.cats = loadCats(settings)` in `_readConfig` and adds `cats` to the keys that resync. Mark each old key's schema summary as replaced by `cats`, and describe `cats` as one JSON object per cat.
- [ ] **Step 4: Cover a reset while running** in `tests/platform/gnome/extension.test.ts`, with `cats: []` added to `DEFAULTS`:

```ts
it("makes the cats again if they are reset while it runs", () => {
	const { settings } = enableExtension({ "cat-count": 2 });
	settings.__change("cats", []);
	assert.equal((settings.values.cats as string[]).length, 2);
	assert.equal(catActors().length, 2);
});
```

- [ ] **Step 5:** Run `npm run check`. Expected: PASS. The "drops the old keys" claim is asserted in Task 4, once `toStorage` stops writing them.
- [ ] **Step 6:** Commit: `Store cats as records and convert the old settings`.

---

### Task 4: Cats on screen follow their records

**Files:**
- Modify: `src/core/config.ts`, `looks.ts`, `colony.ts`, `cat.ts`, `nameTag.ts`, `types.ts`; `src/platform/gnome/catView.ts`, `extension.ts`, `prefs.ts`; `src/platform/win32/renderer/catView.ts`, `settings.ts`; `tests/support/core/harness.ts`
- Test: `tests/core/colony.test.ts`, `looks.test.ts`, `nameTag.test.ts`, `config.test.ts`, and the other tests that use the old fields

**Interfaces:**
- Produces:
  - `Settings` without `count`, `catNames`, `catPalettes`, `catCoats`, `catAccessories`, `catTails`, `catSizes`. `INT_SETTINGS.count`, `STRING_LIST_SETTINGS` and `CAT_SIZES_KEY` are removed.
  - `resolveCatLook(cat: Pick<CatRecord, "fur" | "coat" | "tail" | "accessory">, hats: Pick<Settings, HatSetting>, season: Season | null): Look`
  - `startingCoat(cat: Pick<CatRecord, "fur" | "coat">): Coat`
  - `Cat` gains `readonly id: string` and `name: string`, both in `CatOptions`.
  - `CatView.raise(): void`, which draws the sprite over everything else on its surface.
  - `NameTag.update(..., settings: Pick<Settings, "nameTags">)` reads `cat.name`.
  - Test helper `makeCats(count: number, over?: Partial<CatRecord>[]): CatRecord[]`, with ids `cat-1`…, names `Cat 1`… and fur `tabby-orange`.
- Removes: `resolveCatName`, `resolveCatSize`, `resolveCatPalette`.

- [ ] **Step 1: Write the failing tests**

```ts
/** Everything about a cat that losing another must not disturb. */
const snapshot = (c: Cat) => ({ cat: c, x: c.x, state: c.state, look: c.look, size: c.iconSize, name: c.name });

it("removes the cat whose record is gone and leaves the rest alone", () => {
	for (const gone of [0, 1, 2]) {
		const colony = new Colony(fakeHost());
		const cats = makeCats(3, [{ fur: "black" }, { fur: "siamese", size: 64 }, { fur: "white", tail: "long" }]);
		const settings = makeSettings({ cats });
		colony.sync(settings, [], makeBounds());
		for (let t = 0; t < 3; t += 1 / 30) colony.update(1 / 30, makeWorld(), settings);
		const leaving = colony.cats[gone];
		const before = colony.cats.filter((c) => c !== leaving).map(snapshot);
		const removed: Cat[] = [];
		colony.sync(makeSettings({ cats: cats.filter((_, i) => i !== gone) }), [], makeBounds(), (c) => {
			assert.equal(viewOf(c).destroyed, false, "told before it is destroyed");
			removed.push(c);
		});
		assert.deepEqual(removed, [leaving]);
		assert.equal(viewOf(leaving!).destroyed, true);
		assert.deepEqual(colony.cats.map(snapshot), before);
		assert.deepEqual(colony.cats.map((c) => c.index), [0, 1]);
	}
});
it("puts an undone cat back in its place and draws later cats over it", () => {
	const colony = new Colony(fakeHost());
	const cats = makeCats(3);
	const sync = (list: CatRecord[]) => colony.sync(makeSettings({ cats: list }), [], makeBounds());
	sync(cats);
	const [first, , last] = colony.cats;
	sync([cats[0]!, cats[2]!]);
	sync(cats);
	assert.deepEqual(colony.cats.map((c) => c.id), ["cat-1", "cat-2", "cat-3"]);
	assert.equal(colony.cats[0], first);
	assert.equal(colony.cats[2], last);
	const raised = colony.cats.map((c) => viewOf(c).raisedAt);
	assert.ok(raised[1]! < raised[2]!, "the last cat is drawn on top");
});
it("does not restack cats when the list only changes at the end", () => {
	const colony = new Colony(fakeHost());
	colony.sync(makeSettings({ cats: makeCats(2) }), [], makeBounds());
	colony.sync(makeSettings({ cats: makeCats(3) }), [], makeBounds());
	assert.ok(colony.cats.every((c) => viewOf(c).raisedAt === 0));
});
it("frees the bed of a cat that is rehomed asleep in it", () => {
	// Two cats, one bed, sleepAfter 1, pointer idle: run until one holds the bed,
	// drop that cat's record, run on, and expect the other to end up in the bed.
});
it("lets the partner of a rehomed cat carry on", () => {
	// Run with social on until two cats share a game, drop one's record, run 5 s:
	// no throw, and the partner is no longer in a game.
});
it("takes a new name at once", () => {
	const colony = new Colony(fakeHost());
	colony.sync(makeSettings({ cats: makeCats(1) }), [], makeBounds());
	colony.sync(makeSettings({ cats: makeCats(1, [{ name: "Miso" }]) }), [], makeBounds());
	assert.equal(colony.cats[0]?.name, "Miso");
});
```

Write the bodies of the bed and partner tests as their comments say, using the bed and play helpers already in `colony.test.ts` and `social.test.ts`. `FakeCatView.raisedAt` starts at 0 and is set from a counter shared by all fake views when `raise()` is called.

- [ ] **Step 2:** Run `tests/core/colony.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement the core.** In `sync`: remove cats whose id is gone (calling `onRemove` first), build the new order from the records while reusing cats by id, then set `index`, `name`, `look` and size. A new cat's x uses today's formula with its list position. Call `raise()` on every cat in order only if a cat was added before an existing one or the order changed. Sizes go through `sizeInPixels(settings.cats[i].size, autoSize)`. An unknown fur gives the `tabby-orange` look.
- [ ] **Step 4: Implement the platforms.** GNOME `raise()` uses `set_child_above_sibling(actor, null)` on the parent, if there is one. The DOM one appends the element to its parent again. Delete `_catsGroup` and the *Colony* group from `prefs.ts`, and `catRows` from the Windows `settings.ts`; Tasks 5 and 6 replace them.
- [ ] **Step 5: Move the old tests over.** `count: n` becomes `cats: makeCats(n)`, and per-cat lists become record fields. Extension tests pass `cats: encodeCats(makeCats(n))`. Delete tests for removed functions and for Auto taking turns, which Task 1 now covers. In the Windows conversion test add `assert.equal("cat-count" in raw, false)`.
- [ ] **Step 6:** Run `npm run check`, then `grep -rnE "catPalettes|catNames|catSizes|resolveCatName|STRING_LIST_SETTINGS" src tests`. Expected: PASS, and no matches.
- [ ] **Step 7:** Commit: `Match cats on screen to their records`.

---

### Task 5: The GNOME settings window

**Files:**
- Create: `src/platform/gnome/catList.ts`, `src/platform/gnome/catPage.ts`
- Modify: `src/platform/gnome/prefs.ts`, `preview.ts`, `coatRows.ts`

**Interfaces:**
- Consumes: `CatEditor`, `describeCat`, the labels, `loadCats`, `saveCats`, `resolveCatLook`, `startingCoat`.
- Produces: `class CatList { readonly group: Adw.PreferencesGroup; constructor(window: Adw.PreferencesWindow, settings: Gio.Settings, makePreview: (size: number, still?: boolean) => SpritePreview | null) }` and `class CatPage { readonly page: Adw.NavigationPage; constructor(options: { editor: CatEditor; id: string; makePreview: ...; hats: () => { settings: Pick<Settings, "christmasHats" | "newYearHats">; season: Season | null }; onRehome: () => void }); refresh(): void }`.

There are no GTK stubs, so the logic stays in `CatEditor` and this task is checked by types and by hand.

- [ ] **Step 1: The list.** Group title `Your cats`, with an *Adopt* button (`list-add-symbolic` and label) as `header_suffix`. One `Adw.ActionRow` per cat: 48 px preview prefix, name as title, `describeCat` as subtitle, a flat `user-trash-symbolic` button with tooltip `Rehome <name>`, and a `go-next-symbolic` arrow. Set `use_markup: false` on every row and toast that shows a name. Disabled buttons carry the two disabled messages as tooltips. Set these on a wrapping `Gtk.Box`, because insensitive widgets show no tooltip.
- [ ] **Step 2: The page**, opened with `push_subpage`: a 128 px preview; *Surprise me* while `canSurprise(id)`; a name `Adw.EntryRow` wired to `beginName`, `typeName` and `endName` by a focus controller; the fur picker; tail and accessory `ComboRow`s with the accessory colour; size; `Rehome <name>` with the `destructive-action` style. The fur picker is a `Gtk.FlowBox` of grouped `Gtk.ToggleButton`s, each with a 48 px still preview and its label, plus `CoatRows` shown for Custom. Size is linked grouped `Gtk.ToggleButton`s, with the `Exact (<n> px)` one only when the size is a number. Call `editor.leavePage()` when the page is hidden.
- [ ] **Step 3: Undo.** `Adw.Toast({ title, button_label: "Undo", timeout: 8, use_markup: false })`. Dismiss the previous toast on every adopt or rehome. On `dismissed` call `forgetRehomed()` only if that toast is still the current one. Rehoming from the page pops it first.
- [ ] **Step 4: Follow outside changes.** On `changed::cats`, `load` the cats. Rebuild the rows only if the ids changed, otherwise refresh them. If the open page's cat is gone, pop the page. Season and hat changes refresh the previews, as today.
- [ ] **Step 5: Order the window:** Your cats, Seasons, Behaviour, Mischief, Furniture and toys, and Rendering renamed `Technical`.
- [ ] **Step 6:** Run `npm run check`. Expected: PASS.
- [ ] **Step 7: Look at it.** Ask the user first, because this installs the build over their own copy of the extension: `npm run test:shell`, then `npm run ext:prefs`. Walk through: adopt to eight; Surprise me; clear a name and leave the field; a cat named `Tom & <b>Jerry`; rehome from the list and from the page; Undo; every fur; Custom; a cat with an exact size. Expected: no errors in `journalctl --user -b | grep taskbar-cats`.
- [ ] **Step 8:** Commit: `Adopt, shape and rehome cats in the GNOME settings`.

---

### Task 6: The Windows settings window

**Files:**
- Create: `src/platform/win32/renderer/dom.ts`, `groups.ts`, `catList.ts`, `catPage.ts`
- Modify: `src/platform/win32/renderer/settings.ts`, `settings.html`, `preview.ts`
- Test: `tests/platform/win32/groups.test.ts`

**Interfaces:**
- Consumes: as Task 5, with `cats.apply({ cats })` as the editor's `save`.
- Produces: `dom.ts` exports `element`, `dropDown`, `colourInput` and `row`, moved from `settings.ts`. `groups.ts` exports `GROUPS = ["Behaviour", "Mischief", "Furniture and toys", "Technical"] as const` and `groupOf(setting: string): (typeof GROUPS)[number]`.

- [ ] **Step 1: Write the failing test**

```ts
it("puts each setting where GNOME has it", () => {
	const inGroup = (g: string) =>
		[...Object.keys(INT_SETTINGS), ...Object.keys(BOOL_SETTINGS)].filter((s) => !seasonal.has(s) && groupOf(s) === g);
	assert.deepEqual(inGroup("Behaviour").sort(), ["attractRadius", "attraction", "maxSpeed", "nameTags", "playFrequency", "sleepAfter", "social"]);
	assert.deepEqual(inGroup("Mischief").sort(), ["scratchIcons", "wiggleIcons"]);
	assert.deepEqual(inGroup("Furniture and toys").sort(), ["beds", "bowls", "hungerAfter", "mouseInterval", "scratchers"]);
	assert.deepEqual(inGroup("Technical"), ["fps"]);
});
it("shows a setting nobody has placed under Technical", () =>
	assert.equal(groupOf("somethingNew"), "Technical"));
```

`seasonal` is the set of season settings, as `settings.ts` builds it.

- [ ] **Step 2:** Run it. Expected: FAIL. Implement `groups.ts`, move the helpers to `dom.ts`, and give each group a heading in `settings.ts`: Your cats, Seasons, then `GROUPS`. The hide hotkey goes in Behaviour; arranging and positions go in Furniture and toys. Run again. Expected: PASS.
- [ ] **Step 3: The list and page**, with the same content, copy and order as Task 5. The list row is a `<button>` beside a separate remove `<button>`, not nested. The page replaces the form in the same window, with a Back button, and Back restores the scroll position. Sizes are radio buttons and furs are radio buttons with pictures. Put names in with `textContent` or `value`, never `innerHTML`. Do not rewrite the name field while it has focus. Colours save on `change`, as today. `preview.ts` gains a size that its CSS class no longer overrides, and a `still` option.
- [ ] **Step 4: Undo** is a bar fixed to the bottom of the window with `role="status"`, shown for 8 seconds, following the rules of Task 5 step 3.
- [ ] **Step 5: Dress every picture.** `sprites.wear` drops looks it is not given, so always pass the cats' looks together with the open page's fur pictures.
- [ ] **Step 6:** Run `npm run check`. Expected: PASS.
- [ ] **Step 7: Look at it in a browser.** Electron cannot run here, so build with `npm run win:build`. In the scratchpad, not the repository, serve the built bundle with a page that defines a fake `window.cats` (`describe`, `manifest`, `apply` calling back `onSettings`). Walk through the list from Task 5 step 7, in light and dark. Report plainly that this is not the real app.
- [ ] **Step 8:** Commit: `Adopt, shape and rehome cats in the Windows settings`.

---

### Task 7: Documentation

**Files:**
- Modify: `docs/settings.md`, `README.md`, `docs/development.md`

- [ ] **Step 1:** In `docs/settings.md`, replace the *Cats* and *Each cat* rows with a "Your cats" section covering adopting, Surprise me, the page, sizes, rehoming and Undo. Rewrite "Your own fur colours" without Auto. Remove the *Number of cats* wording note. Order the table as the windows are.
- [ ] **Step 2:** In the README's "Dress them up", say that you adopt up to eight cats, each with a name, fur, tail and size, and can rehome them. Keep its playful tone. In `docs/development.md`, mention `CatEditor` as the place for what the settings do to cats.
- [ ] **Step 3:** Run `grep -rniE "number of cats|cat count|\bAuto\b" README.md docs/*.md`. Expected: only furniture positions mention Auto.
- [ ] **Step 4:** Run `npm run check`. Expected: PASS. Commit: `Describe adopting and rehoming cats`.
