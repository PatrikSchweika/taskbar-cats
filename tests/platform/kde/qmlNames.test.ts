/**
 * Whether every name of ours that the QML uses is there in the TypeScript.
 *
 * Nothing else would say: QML is not type-checked, and a name that is gone only
 * shows on a desktop, as an error in the log or as no cats at all. So this reads
 * the QML, follows each `a.b.c` in it, and looks the names up on the real thing.
 *
 * What the QML calls each of our objects is listed in {@link FILES}. A name that
 * is neither there nor known to be Qt's fails the test: add it there.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import type { App, Host } from "../../../src/platform/kde/app.ts";
import type { KeyList, Row } from "../../../src/platform/kde/rows.ts";
import {
	assetsModule,
	buildModule,
	parseFlags,
	withoutText,
} from "../../../tools/kde.ts";
import { makeCats } from "../../support/core/harness.ts";
import {
	A,
	appWindow,
	desktop,
	fakeHost,
	panel,
	run,
} from "../../support/kde/harness.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const UI = join(ROOT, "src/platform/kde/ui");

// -- the real things --------------------------------------------------------

/** What the build writes beside kde.ts, so that kde.ts itself can be loaded. */
const GENERATED: Record<string, string> = {
	"./assets.js": assetsModule(join(ROOT, "src/assets/cats")),
	"./build.js": buildModule("1.2.3", parseFlags([])),
};
registerHooks({
	resolve(specifier, context, nextResolve) {
		const js = GENERATED[specifier];
		if (
			js === undefined ||
			!context.parentURL?.endsWith("/platform/kde/kde.ts")
		)
			return nextResolve(specifier, context);
		const url = `data:text/javascript,${encodeURIComponent(js)}`;
		return { url, shortCircuit: true };
	},
});
const Kde = await import("../../../src/platform/kde/kde.ts");

const fake = fakeHost();
const HOST: Omit<Host, "art" | "flags"> = {
	make: fake.make,
	log: fake.log,
	now: fake.now,
	after: fake.after,
	saveSettings: fake.saveSettings,
	saveButtons: fake.saveButtons,
};
const STORED: Parameters<typeof Kde.createApp>[1] = {
	settings: JSON.stringify({
		// With everything there can be on a cat's page.
		cats: makeCats(2, [
			{ fur: "custom", coat: "stripes #101010 #202020 #303030" },
		]),
		"bed-count": 1,
		season: "christmas",
	}),
	buttons: "",
};
const app: App = Kde.createApp(HOST, STORED);

/** Furniture that is being arranged, with the pointer on a piece of it. */
function arrange() {
	const facts = desktop([A], [panel(A)]);
	run(app, fake, facts);
	app.setArranging(true);
	const [bed] = app.colony.props;
	assert.ok(bed);
	const scene = run(app, fake, { ...facts, pointer: { x: bed.x, y: 700 } });
	assert.ok(scene.arranging?.handle);
	return { facts, scene };
}
const { facts: FACTS, scene: SCENE } = arrange();
app.popup.opened();
app.popup.open(app.popup.cats[0]?.id ?? "");
const { page } = app.popup;
assert.ok(page);

const guard = new Kde.TickGuard(HOST.log, HOST.now);
const ROWS = app.popup.sections.flatMap(({ rows }) => rows);

// -- what the QML calls them ------------------------------------------------

/** What a name in the QML stands for. */
type Thing =
	/** Ours. Several when they differ, as rows do: one of them has to have a name. */
	| { ours: readonly unknown[] }
	/** Qt's, or an item of ours with these properties that hold things of ours. */
	| { item: Record<string, Thing> };

const ours = (...things: unknown[]): Thing => ({ ours: things });
/** Nothing of ours is in it. */
const QT: Thing = { item: {} };

const GUARD = ours(guard);
const PAGE = ours(page);
const CHOICE = ours(...Kde.CHOICES.size);
const RECT = ours(SCENE.strip);

/** The properties of an item that others use as well. Filled in below. */
const CATS: Record<string, Thing> = {};
const POPUP: Record<string, Thing> = {
	model: ours(app.popup),
	guard: GUARD,
	sections: ours(app.popup.sections),
	cats: ours(app.popup.cats),
	page: PAGE,
};
const ARRANGING = ours(SCENE.arranging);
Object.assign(CATS, {
	app: ours(app),
	guard: GUARD,
	alarms: ours(new Kde.Alarms(HOST.after, guard)),
	meter: ours(new Kde.Meter(HOST.log, HOST.now)),
	popup: { item: POPUP },
	toolbar: {
		item: { cats: { item: CATS }, arranging: ARRANGING, strip: RECT },
	},
	handle: { item: { cats: { item: CATS } } },
	strip: { item: { outlines: QT } },
	types: QT,
	ahead: QT,
	key: ours(new Kde.ShortcutKey()),
	// Whether it is on. The tray asks for it.
	arranging: QT,
});

interface Names {
	/** Every `property var`: those can hold something of ours. */
	properties?: Record<string, Thing>;
	/** Parameters and variables with something of ours. */
	locals?: Record<string, Thing>;
	/** What a function takes apart in its parameters, by the function's name. */
	takenApart?: Record<string, Thing>;
	/** Parameters, variables and what items have, with something of Qt's. */
	qt?: string;
}

const FILES: Record<string, Names> = {
	"CatEntry.qml": {
		properties: { popup: { item: POPUP }, cat: ours(...app.popup.cats) },
	},
	"CatPage.qml": {
		properties: {
			popup: { item: POPUP },
			values: PAGE,
			model: ours(app.popup),
			fur: ours(...page.furs),
			size: CHOICE,
			// Its id.
			cat: QT,
		},
	},
	"Cats.qml": {
		properties: CATS,
		locals: { scene: ours(SCENE), now: ARRANGING, place: RECT },
		takenApart: { drawArranging: ours(SCENE) },
		qt:
			"g w icon desktops activities windows popups pointer o type old timer " +
			"window value",
	},
	"Choice.qml": {
		properties: { group: QT, popup: { item: POPUP } },
		qt: "colour event next key",
	},
	"ColourPicker.qml": {
		properties: {
			popup: { item: POPUP },
			hsv: ours(Kde.toHsv("#102030")),
		},
		qt: "text",
	},
	"ColourSlider.qml": { qt: "handle" },
	"DropDown.qml": {
		properties: { choices: ours(Kde.CHOICES.size) },
		locals: { choice: CHOICE },
	},
	"Handle.qml": {
		properties: { cats: { item: CATS } },
		locals: { place: RECT },
	},
	"Outline.qml": {
		properties: { outline: ours(...(SCENE.arranging?.outlines ?? [])) },
	},
	"PageWheel.qml": {
		properties: {
			popup: { item: POPUP },
			view: QT,
			page: QT,
			sums: ours(new Kde.PageScroll()),
		},
		qt: "item wheel",
	},
	"Preview.qml": { properties: { popup: { item: POPUP } }, qt: "size" },
	"SettingRow.qml": {
		properties: {
			popup: { item: POPUP },
			row: ours(...ROWS),
			value: QT,
		},
	},
	"SettingsPopup.qml": {
		properties: POPUP,
		locals: {
			open: PAGE,
			cat: ours(...app.popup.cats),
			place: ours(app.popup.place),
		},
		qt: "item left wheel key",
	},
	"SettingsSection.qml": {
		properties: {
			popup: { item: POPUP },
			section: ours(...app.popup.sections),
			byKey: QT,
		},
	},
	"Strip.qml": { properties: { outlines: QT }, qt: "kinds size" },
	"Toolbar.qml": {
		properties: {
			cats: { item: CATS },
			arranging: ARRANGING,
			strip: RECT,
			place: RECT,
		},
	},
	"Tray.qml": { properties: { cats: { item: CATS } } },
};

/** Qt's own, in every file: types, JavaScript's, and what any item has. */
const QTS = new Set(
	(
		"Accessible Application Component Easing Flickable Font Gradient Image " +
		"Keys Kirigami Layout Loader Platform QQC QW Qt Screen StandardPaths T " +
		"TapHandler Text Workspace " +
		"Date JSON Math Object String console " +
		"activeFocusItem anchors border contentItem easing font icon origin parent"
	).split(" "),
);
/** Before a bracket these are no names. */
const KEYWORDS = /^(?:case|const|else|for|if|in|let|of|return|switch|while)$/;
/** The types of a `property` that cannot hold a thing of ours. */
const PLAIN = /^(?:alias|bool|color|int|real|string)$/;

// -- reading the QML --------------------------------------------------------

const SOURCES = new Map(
	readdirSync(UI)
		.filter((file) => file.endsWith(".qml"))
		.map((file) => [file, readFileSync(join(UI, file), "utf8")]),
);

/** A file without its comments, texts and imports. */
function codeOf(file: string): string {
	const source = SOURCES.get(file);
	assert.ok(source, `there is no ${file}`);
	return withoutText(source).replace(/^import .*$/gm, "");
}

/** The properties a file declares, as [type, name]. */
function propertiesOf(code: string): [string, string][] {
	const found = code.matchAll(/\bproperty\s+([\w<>.]+)\s+(\w+)/g);
	return [...found].map(([, type = "", name = ""]) => [type, name]);
}

/** Every name under which some file or other may have a thing of ours. */
const CARRIERS = new Set(
	[...SOURCES.keys()]
		.flatMap((file) => propertiesOf(codeOf(file)))
		.filter(([type]) => type === "var")
		.map(([, name]) => name),
);

/** The place after the bracket that closes the one at `start`. */
function closing(code: string, start: number): number {
	let depth = 0;
	for (let at = start; at < code.length; at++) {
		if ("([{".includes(code[at] ?? "")) depth++;
		if (")]}".includes(code[at] ?? "") && --depth === 0) return at + 1;
	}
	throw new Error("a bracket is never closed");
}

/** Reads one file, and keeps what is wrong and what it has looked up. */
class Reader {
	readonly problems: string[] = [];
	/** Things of ours on which it has found a name. */
	readonly found = new Set<unknown>();
	private readonly _file: string;
	private readonly _code: string;
	private readonly _roots: Map<string, Thing>;
	private readonly _qt: Set<string>;
	private readonly _names: Names;
	/** Where the names are that some chain has led to. */
	private readonly _seen = new Set<number>();

	constructor(file: string, code = codeOf(file)) {
		this._file = file;
		this._code = code;
		this._names = FILES[file] ?? {};
		const { properties = {}, locals = {}, qt = "" } = this._names;
		this._qt = new Set(qt.split(" "));
		const ids = [...code.matchAll(/\bid:\s*([a-z]\w*)\s*(?=[;}\n])/g)];
		this._roots = new Map<string, Thing>([
			["Kde", ours(Kde)],
			...ids.map(([, id = ""]): [string, Thing] => [id, { item: properties }]),
			...Object.entries({ ...properties, ...locals }),
		]);
		for (const [type, name] of propertiesOf(code)) {
			if (type === "var" ? !(name in properties) : !PLAIN.test(type))
				this._fail(`the property ${name} is not in this test's list`);
		}
		this._readChains();
		this._readPatterns();
	}

	private _fail(what: string): void {
		this.problems.push(`${this._file}: ${what}`);
	}

	/** Every `a.b`, with all that comes behind it. */
	private _readChains(): void {
		// Not behind a dot, unless that is one of three.
		for (const { 0: name, index } of this._code.matchAll(
			/(?<![\w$]|(?<!\.\.)\.)[a-zA-Z_$][\w$]*(?=\s*\??\.\s*[\w$]|[[(])/g,
		))
			if (!KEYWORDS.test(name)) this._follow(name, index + name.length);
		// As behind brackets, where nothing says what it is a name of.
		for (const { 0: text, 1: name = "", index } of this._code.matchAll(
			/(?<![\d.])\.\s*([a-zA-Z_$][\w$]*)/g,
		))
			if (!this._seen.has(index + text.length) && name !== "includes")
				this._fail(`it is not clear what .${name} is a name of`);
	}

	/** What is at the end of a chain that starts with this name. */
	private _follow(root: string, start: number): Thing {
		let at = start;
		let path = root;
		let thing = this._roots.get(root);
		if (!thing && (QTS.has(root) || this._qt.has(root))) thing = QT;
		for (;;) {
			const rest = this._code.slice(at);
			const step = /^\s*\??\.\s*(?!\.)([\w$]+)/.exec(rest);
			if (step) {
				const [text, name = ""] = step;
				if (!thing)
					this._fail(`${path} in ${path}.${name} is not in this test's list`);
				thing = thing ? this._step(thing, path, name) : QT;
				path += `.${name}`;
				at += text.length;
				this._seen.add(at);
			} else if (rest.startsWith("[") || rest.startsWith("(")) {
				// A function of the file itself gives nothing that is known here.
				if (rest.startsWith("("))
					thing = thing && "item" in thing ? QT : undefined;
				else if (thing && "ours" in thing)
					thing = ours(...thing.ours.flatMap((it) => Object.values(it ?? {})));
				at = closing(this._code, at);
				path += rest.startsWith("(") ? "()" : "[]";
			} else {
				return thing ?? QT;
			}
		}
	}

	private _step(thing: Thing, path: string, name: string): Thing {
		if ("item" in thing) {
			const known = thing.item[name];
			if (known) return known;
			if (CARRIERS.has(name) && !this._qt.has(name))
				this._fail(`${path}.${name} is not in this test's list`);
			return QT;
		}
		const having = thing.ours.filter((it) => it != null && name in Object(it));
		for (const it of having) this.found.add(it);
		if (!having.length) this._fail(`${path} has no ${name}`);
		return ours(...having.map((it) => (it as Record<string, unknown>)[name]));
	}

	/** Every `{ a, b: c }` that takes a thing apart. */
	private _readPatterns(): void {
		const names = (pattern: string) =>
			[...pattern.matchAll(/(?:^|,)\s*(\w+)/g)].map(([, name = ""]) => name);
		// Others are beyond this, such as those in a loop.
		const all = this._code.match(/\b(?:const|let|var)\s*\{/g) ?? [];
		const variables = /\b(?:const|let)\s*\{([^{}]*)\}\s*=\s*([\w$]+)/g;
		const readable = [...this._code.matchAll(variables)];
		if (readable.length < all.length)
			this._fail("a variable is taken apart in a way this test cannot read");
		for (const match of readable) {
			const [text, pattern = "", root = ""] = match;
			const thing = this._follow(root, match.index + text.length);
			for (const name of names(pattern)) this._step(thing, root, name);
		}
		const parameters = /(\w*)\s*\([^()]*\{([^{}]*)\}[^()]*\)\s*(?:\{|=>)/g;
		for (const [, fn = "", pattern = ""] of this._code.matchAll(parameters)) {
			const thing = this._names.takenApart?.[fn];
			if (thing) for (const name of names(pattern)) this._step(thing, fn, name);
			else this._fail(`what ${fn}() takes apart is not in this test's list`);
		}
	}
}

/** The names in each object that is written right behind `before`. */
function keysBehind(file: string, before: string): string[][] {
	const code = codeOf(file);
	const found: string[][] = [];
	for (let at = code.indexOf(before); at >= 0; at = code.indexOf(before, at)) {
		at += before.length;
		if (code[at] !== "{") continue;
		const inside = code.slice(at + 1, closing(code, at) - 1);
		const names: string[] = [];
		let from = 0;
		for (let i = 0; i <= inside.length; i++) {
			if (i === inside.length || inside[i] === ",") {
				names.push(/^\s*(\w*)/.exec(inside.slice(from, i))?.[1] ?? "");
				from = i + 1;
			} else if ("([{".includes(inside[i] ?? "")) {
				i = closing(inside, i) - 1;
			}
		}
		found.push(names);
	}
	assert.ok(found.length, `${file} has no object behind ${before}`);
	return found;
}

// -- the tests --------------------------------------------------------------

describe("the names in the QML", () => {
	const found = new Set<unknown>();
	for (const file of SOURCES.keys())
		it(`are all there in ${file}`, () => {
			const reader = new Reader(file);
			for (const thing of reader.found) found.add(thing);
			assert.deepEqual(reader.problems, []);
		});

	it("were looked up on everything that the QML uses", () => {
		const { popup } = app;
		for (const [what, thing] of Object.entries({
			Kde,
			app,
			popup,
			editor: popup.editor,
			page,
			scene: SCENE,
			arranging: SCENE.arranging,
			guard,
		}))
			assert.ok(found.has(thing), `no name was found on ${what}`);
		for (const type of [Kde.Alarms, Kde.Meter, Kde.PageScroll, Kde.ShortcutKey])
			assert.ok(
				[...found].some((thing) => thing instanceof type),
				`no name was found on any ${type.name}`,
			);
	});

	it("are in a list without files that are gone", () => {
		for (const file of Object.keys(FILES)) assert.ok(SOURCES.has(file), file);
	});

	it("are missed when they are not there", () => {
		const no = (what: string) => `${what} is not in this test's list`;
		for (const [code, problem] of [
			["x: Kde.nothing", "Kde has no nothing"],
			["x: model.nothing()", "model has no nothing"],
			[
				"x: page.popup.model.editor?.nothing",
				"page.popup.model.editor has no nothing",
			],
			["x: popup\n\t.model.nothing", "popup.model has no nothing"],
			[
				"x: page.values.furs[index + 1].nothing",
				"page.values.furs[] has no nothing",
			],
			["x: `$" + "{ model.nothing }`", "model has no nothing"],
			["const { page, nothing: a } = model", "model has no nothing"],
			["x: f(...model.nothing)", "model has no nothing"],
			["x: (model ?? page).cats", "it is not clear what .cats is a name of"],
			[
				"for (const { nothing } of cats) f()",
				"a variable is taken apart in a way this test cannot read",
			],
			["x: other.page", no("other in other.page")],
			[
				"x: model.editor.adopt().name",
				no("model.editor.adopt() in model.editor.adopt().name"),
			],
			["x: page.parent.guard", no("page.parent.guard")],
			["property var more", no("the property more")],
			["property Item more", no("the property more")],
			["function f({ page }) {}", no("what f() takes apart")],
		] as const) {
			const reader = new Reader(
				"CatPage.qml",
				withoutText(`id: page\n${code}\n`),
			);
			assert.deepEqual(reader.problems, [`CatPage.qml: ${problem}`], code);
		}
	});
});

describe("what the QML hands to the TypeScript", () => {
	// The types make these whole, so a name that is renamed is another one here too.
	const kinds: Record<Row["kind"], boolean> = {
		slider: true,
		switch: true,
		season: true,
		position: true,
		arrange: true,
		note: false,
		heading: false,
	};
	const items: Record<Parameters<Host["make"]>[0], true> = {
		sprite: true,
		label: true,
		flake: true,
	};
	const layers: Record<Parameters<Host["make"]>[1], true> = {
		snow: true,
		stage: true,
		tags: true,
	};
	const hsv = Kde.toHsv("#102030");
	const point = { x: 0, y: 0 };

	const whole: [file: string, before: string, like: object][] = [
		["Cats.qml", "const host = ", HOST],
		["Cats.qml", "=== file\n\t\treturn ", STORED],
		["Cats.qml", "Workspace.cursorPos\n\t\treturn ", FACTS],
		["Cats.qml", "screenOrder.map(o => (", A],
		["Cats.qml", "windows.push(", appWindow(A)],
		["Cats.qml", "pointer: ", point],
		["Cats.qml", "function rect(g) {\n\t\treturn ", A.rect],
		["Toolbar.qml", "toolbarPlace(arranging.toolbar, ", { w: 0, h: 0 }],
		["ColourPicker.qml", "property var hsv: (", hsv],
		["ColourPicker.qml", "Kde.toHex(", hsv],
		["Strip.qml", "const kinds = ", items],
		["Strip.qml", "const layers = ", layers],
	];
	for (const [file, before, like] of whole)
		it(`has the right names behind ${before.replace(/\s+/g, " ")} in ${file}`, () => {
			for (const names of keysBehind(file, before))
				assert.deepEqual(names.sort(), Object.keys(like).sort());
		});

	const parts: [file: string, before: string, like: object][] = [
		["CatPage.qml", "page.update(", page.cat],
		["CatPage.qml", "page.model.setCoat(", page.coat],
		["ColourPicker.qml", "picker.slide(", hsv],
	];
	for (const [file, before, like] of parts)
		it(`has no unknown name behind ${before} in ${file}`, () => {
			for (const name of keysBehind(file, before).flat())
				assert.ok(name in like, name);
		});

	it("has a control for every kind of row that has one", () => {
		const [names = []] = keysBehind("SettingRow.qml", "sourceComponent: (");
		const wanted = Object.entries(kinds).filter(([, has]) => has);
		assert.deepEqual(names.sort(), wanted.map(([kind]) => kind).sort());
	});

	it("finds the parts of a choice by their names", () => {
		const roles = SOURCES.get("DropDown.qml")?.matchAll(/Role: "(\w+)"/g);
		const names = [...(roles ?? [])].map(([, name = ""]) => name);
		assert.equal(names.length, 2);
		for (const name of names)
			for (const choice of Kde.CHOICES.size) assert.ok(name in choice, name);
	});

	it("finds the key of a row by its name", () => {
		const added: object[] = [];
		const list: KeyList = {
			count: 0,
			get: () => ({ key: "" }),
			insert: (_, item) => added.push(item),
			remove: () => {},
		};
		Kde.updateKeys(list, ["one"]);
		for (const file of ["SettingsPopup.qml", "SettingsSection.qml"])
			for (const name of Object.keys(added[0] ?? {}))
				assert.match(
					codeOf(file),
					new RegExp(`required property string ${name}\\b`),
				);
		assert.equal(added.length, 1);
	});
});
