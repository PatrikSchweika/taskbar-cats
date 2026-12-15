import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { CAT_NAMES, CATS_KEY, LEGACY_CAT_KEYS } from "../../src/core/cats.ts";
import {
	ARRANGE_KEY,
	AUTO_POSITION,
	BOOL_SETTINGS,
	CAT_SIZES_KEY,
	CHOICE_SETTINGS,
	DEFAULT_HOTKEY,
	defaultSettings,
	HOTKEY_KEY,
	INT_SETTINGS,
	normalizeCatSizes,
	normalizeHotkey,
	normalizePositions,
	normalizeSettings,
	normalizeStringList,
	POSITION_SETTINGS,
	STRING_LIST_SETTINGS,
	toStorage,
} from "../../src/core/config.ts";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "src");
const SCHEMA_PATH = join(
	SRC,
	"schemas",
	"org.gnome.shell.extensions.taskbar-cats.gschema.xml",
);

interface SchemaKey {
	type: string;
	default: string;
	min?: string;
	max?: string;
	choices: string[];
}

/**
 * The GSettings schema as a plain table.
 *
 * A regex is enough for a file this shape, and it keeps the test suite free of
 * an XML parser dependency; `npm run validate` already has glib-compile-schemas
 * check that the file is well-formed XML.
 */
function parseSchema(): Map<string, SchemaKey> {
	const xml = readFileSync(SCHEMA_PATH, "utf8");
	const out = new Map<string, SchemaKey>();
	const keyRe = /<key\s+name="([^"]+)"\s+type="([^"]+)"\s*>([\s\S]*?)<\/key>/g;
	for (const [, name, type, body] of xml.matchAll(keyRe)) {
		const def = /<default>([\s\S]*?)<\/default>/.exec(body);
		const range = /<range\s+min="([^"]+)"\s+max="([^"]+)"\s*\/>/.exec(body);
		out.set(name, {
			type,
			default: def ? def[1].trim() : "",
			min: range?.[1],
			max: range?.[2],
			choices: [...body.matchAll(/<choice\s+value="([^"]+)"\s*\/>/g)].map(
				(m) => m[1],
			),
		});
	}
	return out;
}

/**
 * One canonical description of every setting, checked against the other.
 *
 * GNOME's defaults and ranges live in XML because GSettings requires it, and
 * the Windows config store reads the same keys out of JSON. Nothing at runtime
 * forces the two to agree, so this test does: a setting whose range was
 * loosened on one platform and not the other is exactly the kind of drift that
 * shows up months later as "the cats are faster on Windows".
 */
describe("settings", () => {
	const schema = parseSchema();

	describe("agrees with the GSettings schema", () => {
		for (const [name, spec] of Object.entries(INT_SETTINGS)) {
			it(`${spec.key} (${name})`, () => {
				const key = schema.get(spec.key);
				assert.ok(key, `${spec.key} is missing from the schema`);
				assert.equal(key.type, "i", "should be an integer key");
				assert.equal(Number(key.default), spec.default, "default differs");
				assert.equal(Number(key.min), spec.min, "range minimum differs");
				assert.equal(Number(key.max), spec.max, "range maximum differs");
			});
		}

		for (const [name, spec] of Object.entries(BOOL_SETTINGS)) {
			it(`${spec.key} (${name})`, () => {
				const key = schema.get(spec.key);
				assert.ok(key, `${spec.key} is missing from the schema`);
				assert.equal(key.type, "b", "should be a boolean key");
				assert.equal(key.default === "true", spec.default, "default differs");
			});
		}

		for (const [name, spec] of Object.entries(CHOICE_SETTINGS)) {
			it(`${spec.key} (${name}) offers the same choices`, () => {
				const key = schema.get(spec.key);
				assert.ok(key, `${spec.key} is missing from the schema`);
				assert.equal(key.type, "s");
				assert.equal(key.default, `'${spec.default}'`);
				assert.deepEqual(key.choices, [...spec.choices]);
			});
		}

		for (const [name, spec] of Object.entries(POSITION_SETTINGS)) {
			it(`${spec.key} (${name}) is an integer list defaulting to empty`, () => {
				const key = schema.get(spec.key);
				assert.ok(key, `${spec.key} is missing from the schema`);
				assert.equal(key.type, "ai");
				assert.equal(key.default, "[]");
			});
		}

		for (const [name, spec] of Object.entries(STRING_LIST_SETTINGS)) {
			it(`${spec.key} (${name}) is a string list defaulting to empty`, () => {
				const key = schema.get(spec.key);
				assert.ok(key, `${spec.key} is missing from the schema`);
				assert.equal(key.type, "as");
				assert.equal(key.default, "[]");
			});
		}

		it(`${CAT_SIZES_KEY} is an integer list defaulting to empty`, () => {
			const key = schema.get(CAT_SIZES_KEY);
			assert.ok(key, `${CAT_SIZES_KEY} is missing from the schema`);
			assert.equal(key.type, "ai");
			assert.equal(key.default, "[]");
		});

		it("cats is a string list defaulting to empty", () => {
			assert.equal(schema.get(CATS_KEY)?.type, "as");
			assert.equal(schema.get(CATS_KEY)?.default, "[]");
		});

		it("keeps every replaced per-cat key, to convert from", () => {
			for (const key of Object.values(LEGACY_CAT_KEYS))
				assert.ok(schema.has(key), key);
			assert.equal(schema.get(LEGACY_CAT_KEYS.count)?.default, "3");
		});

		it(`${HOTKEY_KEY} is a string list defaulting to ${DEFAULT_HOTKEY}`, () => {
			const key = schema.get(HOTKEY_KEY);
			assert.ok(key, `${HOTKEY_KEY} is missing from the schema`);
			assert.equal(key.type, "as");
			// The XML escapes the angle brackets; GVariant text uses single quotes.
			const decoded = key.default.replace(/&lt;/g, "<").replace(/&gt;/g, ">");
			assert.deepEqual(JSON.parse(decoded.replace(/'/g, '"')), [
				DEFAULT_HOTKEY,
			]);
		});

		it("declares arrange-mode as a switch that starts off", () => {
			// A shell restart must never come back up arranging.
			const key = schema.get(ARRANGE_KEY);
			assert.equal(key?.type, "b");
			assert.equal(key?.default, "false");
		});

		it("covers every key the schema declares", () => {
			// The other direction: a key added to the schema but not to the
			// shared table would be honoured on GNOME and silently ignored on
			// Windows.
			const known = new Set<string>([
				ARRANGE_KEY,
				CATS_KEY,
				...Object.values(LEGACY_CAT_KEYS),
				CAT_SIZES_KEY,
				HOTKEY_KEY,
				...Object.values(INT_SETTINGS).map((s) => s.key),
				...Object.values(BOOL_SETTINGS).map((s) => s.key),
				...Object.values(CHOICE_SETTINGS).map((s) => s.key),
				...Object.values(POSITION_SETTINGS).map((s) => s.key),
				...Object.values(STRING_LIST_SETTINGS).map((s) => s.key),
			]);
			const unknown = [...schema.keys()].filter((k) => !known.has(k));
			assert.deepEqual(unknown, [], "schema keys missing from core/config");
		});
	});

	describe("normalizeSettings", () => {
		it("returns the defaults for an empty config", () => {
			assert.deepEqual(normalizeSettings({}), defaultSettings());
		});

		it("returns the defaults for junk", () => {
			assert.deepEqual(normalizeSettings(null), defaultSettings());
			assert.deepEqual(normalizeSettings("nope"), defaultSettings());
		});

		it("clamps numbers into range instead of trusting the file", () => {
			// The Windows config is hand-editable, and a 10000px/s cat would
			// leave the screen entirely.
			const s = normalizeSettings({ "max-speed": 99999, "cat-count": 0 });
			assert.equal(s.maxSpeed, INT_SETTINGS.maxSpeed.max);
			assert.equal(s.count, INT_SETTINGS.count.min);
		});

		it("falls back on the wrong type rather than passing NaN through", () => {
			const s = normalizeSettings({
				"max-speed": "fast",
				"scratch-icons": "yes",
			});
			assert.equal(s.maxSpeed, INT_SETTINGS.maxSpeed.default);
			assert.equal(s.scratchIcons, BOOL_SETTINGS.scratchIcons.default);
		});

		it("rounds a fractional count", () => {
			assert.equal(normalizeSettings({ "cat-count": 3.7 }).count, 4);
		});

		it("reads the cats, or makes them from the old settings", () => {
			const s = normalizeSettings({ "cat-count": 2, "cat-names": ["Bean"] });
			assert.deepEqual(
				s.cats.map((c) => c.name),
				["Bean", CAT_NAMES[0]],
			);
			assert.deepEqual(normalizeSettings(toStorage(s)).cats, s.cats);
		});

		it("round-trips through storage", () => {
			const original = normalizeSettings({
				"cat-count": 5,
				"wiggle-icons": false,
				"cat-palettes": ["siamese"],
				"bed-positions": [10, -1, 90],
			});
			assert.deepEqual(normalizeSettings(toStorage(original)), original);
		});

		describe("positions", () => {
			it("keeps percentages and the auto marker, index for index", () => {
				// The index is the bed number, so a blank in the middle must stay
				// a blank rather than shifting the rest along.
				assert.deepEqual(normalizePositions([10, -1, 90]), [10, -1, 90]);
			});

			it("clamps to a percentage and rounds", () => {
				assert.deepEqual(normalizePositions([150, 33.6]), [100, 34]);
			});

			it("turns junk into automatic rather than dropping it", () => {
				assert.deepEqual(normalizePositions(["left", null, -7, NaN]), [
					AUTO_POSITION,
					AUTO_POSITION,
					AUTO_POSITION,
					AUTO_POSITION,
				]);
			});

			it("treats a non-list as empty", () => {
				assert.deepEqual(normalizePositions("10,20"), []);
				assert.deepEqual(
					normalizeSettings({ "bed-positions": 5 }).bedPositions,
					[],
				);
			});

			it("reads every list from a config", () => {
				const s = normalizeSettings({
					"bed-positions": [20],
					"scratcher-positions": [80, 90],
					"bowl-positions": [50],
				});
				assert.deepEqual(s.bedPositions, [20]);
				assert.deepEqual(s.scratcherPositions, [80, 90]);
				assert.deepEqual(s.bowlPositions, [50]);
			});
		});

		describe("per-cat lists", () => {
			it("default to empty, meaning every cat is on Auto", () => {
				const s = defaultSettings();
				assert.deepEqual(s.catPalettes, []);
				assert.deepEqual(s.catNames, []);
				assert.deepEqual(s.catSizes, []);
			});

			it("keeps a string list index for index, blanking junk", () => {
				// The index is the cat number, so junk must not shift the rest.
				assert.deepEqual(normalizeStringList(["a", 7, null, "b"]), [
					"a",
					"",
					"",
					"b",
				]);
				assert.deepEqual(normalizeStringList("a,b"), []);
			});

			it("clamps sizes into range and keeps 0 as Auto", () => {
				assert.deepEqual(
					normalizeCatSizes([0, 8, 64, 500, 33.4]),
					[0, 16, 64, 128, 33],
				);
				assert.deepEqual(normalizeCatSizes(["big", null, -5]), [0, 0, 0]);
				assert.deepEqual(normalizeCatSizes(42), []);
			});

			it("reads all three from a config", () => {
				const s = normalizeSettings({
					"cat-palettes": ["siamese", ""],
					"cat-names": ["Mochi"],
					"cat-sizes": [0, 72],
				});
				assert.deepEqual(s.catPalettes, ["siamese", ""]);
				assert.deepEqual(s.catNames, ["Mochi"]);
				assert.deepEqual(s.catSizes, [0, 72]);
			});

			it("round-trips through storage", () => {
				const original = normalizeSettings({
					"cat-palettes": ["siamese"],
					"cat-names": ["", "Bean"],
					"cat-sizes": [0, 72],
				});
				assert.deepEqual(normalizeSettings(toStorage(original)), original);
			});
		});

		describe("the hide hotkey", () => {
			it("defaults to Ctrl+Alt+C", () => {
				assert.deepEqual(defaultSettings().toggleHotkey, [DEFAULT_HOTKEY]);
				assert.deepEqual(normalizeSettings({}).toggleHotkey, [DEFAULT_HOTKEY]);
			});

			it("keeps an empty list, which means unbound", () => {
				assert.deepEqual(normalizeHotkey([]), []);
				assert.deepEqual(
					normalizeSettings({ "toggle-hotkey": [] }).toggleHotkey,
					[],
				);
			});

			it("keeps only the first accelerator that parses, in canonical form", () => {
				assert.deepEqual(
					normalizeHotkey(["nonsense", "<Alt><Control>x", "<Shift>y"]),
					["<Control><Alt>x"],
				);
			});

			it("falls back to the default when the key holds junk", () => {
				assert.deepEqual(normalizeHotkey("ctrl+alt+c"), [DEFAULT_HOTKEY]);
				assert.deepEqual(
					normalizeSettings({ "toggle-hotkey": 5 }).toggleHotkey,
					[DEFAULT_HOTKEY],
				);
			});

			it("round-trips through storage", () => {
				const original = normalizeSettings({ "toggle-hotkey": ["<Super>F2"] });
				assert.deepEqual(original.toggleHotkey, ["<Super>F2"]);
				assert.deepEqual(normalizeSettings(toStorage(original)), original);
			});
		});
	});
});

describe("season", () => {
	it("follows the date unless told otherwise", () => {
		assert.equal(defaultSettings().season, "auto");
	});
	it("keeps a known choice and drops anything else", () => {
		assert.equal(normalizeSettings({ season: "off" }).season, "off");
		for (const junk of ["easter", "toString", 3, null, ["off"]])
			assert.equal(normalizeSettings({ season: junk }).season, "auto");
	});
	it("has the hats and the confetti on at New Year until told otherwise", () => {
		const { newYearHats, newYearConfetti } = defaultSettings();
		assert.deepEqual([newYearHats, newYearConfetti], [true, true]);
	});
	it("keeps New Year and its switches through storage", () => {
		const original = normalizeSettings({
			season: "new-year",
			"new-year-hats": false,
			"new-year-confetti": false,
		});
		assert.equal(original.season, "new-year");
		assert.equal(original.newYearHats, false);
		assert.equal(original.newYearConfetti, false);
		assert.deepEqual(normalizeSettings(toStorage(original)), original);
	});
	it("round-trips through storage with the per-cat coats and accessories", () => {
		const original = normalizeSettings({
			season: "christmas",
			"christmas-snow": false,
			"christmas-hats": false,
			"cat-palettes": ["custom"],
			"cat-coats": ["stripes #e8913c #c26a1e #3f7a44"],
			"cat-accessories": ["", "bell #c0392b"],
			"cat-tails": ["", "long"],
		});
		assert.equal(original.christmasSnow, false);
		assert.equal(original.christmasHats, false);
		assert.deepEqual(original.catAccessories, ["", "bell #c0392b"]);
		assert.deepEqual(original.catTails, ["", "long"]);
		assert.deepEqual(normalizeSettings(toStorage(original)), original);
	});
});

describe("cats-play", () => {
	it("defaults to on", () => {
		assert.equal(defaultSettings().social, true);
	});
	it("keeps the default for a non-boolean in a hand-edited file", () => {
		assert.equal(normalizeSettings({ "cats-play": "yes" }).social, true);
		assert.equal(normalizeSettings({ "cats-play": false }).social, false);
	});
});

describe("play-frequency", () => {
	it("defaults to the middle of its range", () => {
		assert.equal(defaultSettings().playFrequency, 5);
		assert.deepEqual(
			[INT_SETTINGS.playFrequency.min, INT_SETTINGS.playFrequency.max],
			[1, 10],
		);
	});
	it("is clamped into range in a hand-edited file", () => {
		assert.equal(normalizeSettings({ "play-frequency": 0 }).playFrequency, 1);
		assert.equal(normalizeSettings({ "play-frequency": 99 }).playFrequency, 10);
	});
});

describe("bowl and hunger settings", () => {
	it("defaults to no bowls and 1800 s", () => {
		const s = defaultSettings();
		assert.equal(s.bowls, 0);
		assert.equal(s.hungerAfter, 1800);
	});
	it("clamps them from a hand-edited file", () => {
		const s = normalizeSettings({ "hunger-after": 5, "bowl-count": 99 });
		assert.equal(s.hungerAfter, 60);
		assert.equal(s.bowls, 8);
	});
});

describe("name-tags", () => {
	it("defaults to on", () => {
		assert.equal(defaultSettings().nameTags, true);
	});
	it("keeps the default for a non-boolean in a hand-edited file", () => {
		assert.equal(normalizeSettings({ "name-tags": "no" }).nameTags, true);
		assert.equal(normalizeSettings({ "name-tags": false }).nameTags, false);
	});
});
