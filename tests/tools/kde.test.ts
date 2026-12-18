import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
	assetsModule,
	buildModule,
	firstImport,
	kdeMetadata,
	missingBuiltins,
	packageName,
	parseFlags,
	placeModule,
	rewriteImports,
} from "../../tools/kde.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CATS = join(ROOT, "src", "assets", "cats");

/** Load a generated module, which imports nothing, without writing it anywhere. */
function load(js: string): Promise<Record<string, unknown>> {
	return import(`data:text/javascript,${encodeURIComponent(js)}`);
}

describe("rewriteImports", () => {
	it("points relative imports at .mjs files", () => {
		assert.equal(
			rewriteImports('import { a } from "./a.js";'),
			'import { a } from "./a.mjs";',
		);
		assert.equal(
			rewriteImports('import * as a from "../core/a.js";'),
			'import * as a from "../core/a.mjs";',
		);
		assert.equal(rewriteImports('import "./a.js";'), 'import "./a.mjs";');
		assert.equal(
			rewriteImports('export { a } from "./a.js";'),
			'export { a } from "./a.mjs";',
		);
	});

	it("rewrites every import of a file, also one over several lines", () => {
		assert.equal(
			rewriteImports(
				'import { a } from "./a.js";\nimport {\n\tb,\n\tc,\n} from "./b.js";\n',
			),
			'import { a } from "./a.mjs";\nimport {\n\tb,\n\tc,\n} from "./b.mjs";\n',
		);
	});

	it("leaves file names in other strings alone", () => {
		for (const js of [
			'const name = "a.js";',
			'export const name = "./a.js";',
			'const note = "it came from ./a.js";',
			"const note = 'import \"./a.js\"';",
			'import a from "a.js";',
		])
			assert.equal(rewriteImports(js), js);
	});
});

describe("firstImport", () => {
	it("is the module that runs before all others", () => {
		assert.equal(
			firstImport('// import "./z.mjs"\nimport "./b.mjs";\nimport "./a.mjs";'),
			"./b.mjs",
		);
	});

	it("counts a re-export, which loads its module too", () => {
		assert.equal(
			firstImport('export { a } from "./a.mjs";\nimport "./b.mjs";'),
			"./a.mjs",
		);
	});

	it("counts a package, which would run first just the same", () => {
		assert.equal(firstImport('import "qt";\nimport "./b.mjs";'), "qt");
	});

	it("is undefined for a module that imports nothing", () => {
		assert.equal(firstImport("export const a = 1;"), undefined);
	});
});

describe("placeModule", () => {
	it("puts the KDE modules at the top, beside the QML, and core under them", () => {
		// QML imports "kde.mjs", and the generated modules are written beside it.
		assert.deepEqual(
			placeModule(
				"platform/kde/kde.js",
				'import "./polyfills.js";\nimport { Colony } from "../../core/colony.js";',
			),
			{
				path: "kde.mjs",
				js: 'import "./polyfills.mjs";\nimport { Colony } from "./core/colony.mjs";',
			},
		);
	});

	it("leaves core's own folder as it is", () => {
		assert.deepEqual(
			placeModule("core/colony.js", 'import { a } from "./cat.js";'),
			{ path: "core/colony.mjs", js: 'import { a } from "./cat.mjs";' },
		);
	});
});

describe("missingBuiltins", () => {
	it("accepts what polyfills.ts adds", () => {
		for (const js of ["x.at(0)", "x.flatMap(f)", "Object.hasOwn(a, b)"])
			assert.deepEqual(missingBuiltins(js), [], js);
	});

	it("names what Qt lacks", () => {
		for (const [js, name] of [
			["Object.fromEntries(x)", "Object.fromEntries"],
			["structuredClone(x)", "structuredClone"],
			["xs.map(structuredClone)", "structuredClone"],
			["[...structuredClone(x)]", "structuredClone"],
			["Object.groupBy(x, f)", "Object.groupBy"],
			["x.findLast(f)", ".findLast("],
			["x?.findLast(f)", ".findLast("],
			['x.replaceAll("a", "b")', ".replaceAll("],
			["x.toSorted()", ".toSorted("],
			["x.toReversed()", ".toReversed("],
			["x.with(0, 1)", ".with("],
			["setTimeout(f, 1)", "setTimeout("],
			["x.flat()", ".flat("],
			["globalThis.x", "globalThis"],
		] as const)
			assert.deepEqual(missingBuiltins(js), [name], js);
	});

	it("names each one once, however often it is used", () => {
		assert.deepEqual(
			missingBuiltins("x.toSorted(); y.toSorted(); structuredClone(x)"),
			[".toSorted(", "structuredClone"],
		);
	});

	it("takes no notice of longer names, or of our own methods", () => {
		for (const js of [
			"mySetTimeout(f)",
			"host.setTimeout(f)",
			"structuredCloneOf(x)",
			"MyObject.fromEntries(x)",
			"x.findLastCat(f)",
		])
			assert.deepEqual(missingBuiltins(js), [], js);
	});

	it("does not count words in a comment", () => {
		for (const js of [
			"// structuredClone(x) and setTimeout(f)\nconst a = 1;",
			"/*\n * x.toSorted() and Object.fromEntries(x)\n */",
			"const a = 4 / 2; // x.with(0, 1)",
		])
			assert.deepEqual(missingBuiltins(js), [], js);
	});

	it("is not fooled by something that only looks like a comment", () => {
		// Each would otherwise swallow the call after it, and the build would
		// pass a script that stops on the user's desktop.
		for (const js of [
			'const url = "http://x"; a.toSorted();',
			"const url = 'http://x'; a.toSorted();",
			"const url = `http://x`; a.toSorted();",
			"const url = `$" + "{b ? `//` : 1}`; a.toSorted();",
			'const quote = "\\"//"; a.toSorted();',
			"const slashes = /[/]\\/\\//; a.toSorted();",
			"const open = /\\/*/; a.toSorted(); /* */",
			'const quote = /"/; a.toSorted(); // "',
			"`$" + "{a.toSorted()}`",
		])
			assert.deepEqual(missingBuiltins(js), [".toSorted("], js);
	});
});

describe("assetsModule", () => {
	it("holds the manifest and every picture of the cats", async () => {
		const { manifest, svgs } = await load(assetsModule(CATS));
		assert.deepEqual(
			manifest,
			JSON.parse(readFileSync(join(CATS, "manifest.json"), "utf8")),
		);

		const files = readdirSync(CATS, { recursive: true, encoding: "utf8" })
			.filter((file) => file.endsWith(".svg"))
			.map((file) => file.replaceAll("\\", "/"));
		assert.ok(files.length > 0);
		assert.deepEqual(Object.keys(svgs as object).sort(), files.sort());
		assert.equal(
			(svgs as Record<string, string>)["fur/walk_0.svg"],
			readFileSync(join(CATS, "fur", "walk_0.svg"), "utf8"),
		);
	});
});

describe("buildModule", () => {
	it("says which version this is, and that nothing is switched on", async () => {
		assert.deepEqual(
			{ ...(await load(buildModule("2.3.4", parseFlags([])))) },
			{ VERSION: "2.3.4", DEBUG: false, CROWD: false, FAULT: null },
		);
	});

	it("carries the flags", async () => {
		const flags = parseFlags(["--debug", "--crowd", "--fault=slow"]);
		assert.deepEqual(
			{ ...(await load(buildModule("2.3.4", flags))) },
			{ VERSION: "2.3.4", DEBUG: true, CROWD: true, FAULT: "slow" },
		);
	});
});

describe("parseFlags", () => {
	it("knows both faults", () => {
		assert.equal(parseFlags(["--fault=throw"]).fault, "throw");
		assert.equal(parseFlags(["--fault=slow"]).fault, "slow");
	});

	it("refuses a flag it does not know, rather than build without it", () => {
		for (const flag of ["--fault", "--fault=fast", "--debgu", "crowd"])
			assert.throws(() => parseFlags([flag]), new RegExp(flag), flag);
	});
});

describe("kdeMetadata", () => {
	const source = JSON.parse(
		readFileSync(join(ROOT, "src", "platform", "kde", "metadata.json"), "utf8"),
	) as object;

	it("takes the version from the repository and keeps the rest", () => {
		// The id is what KDE recognises an update by: another one would install a
		// second copy beside the first.
		assert.deepEqual(kdeMetadata(source, "2.3.4"), {
			KPackageStructure: "KWin/Script",
			"X-Plasma-API": "declarativescript",
			"X-Plasma-MainScript": "ui/main.qml",
			KPlugin: {
				Id: "taskbar-cats",
				Name: "Taskbar Cats",
				License: "MIT",
				Version: "2.3.4",
			},
		});
	});

	it("has no version of its own in the repository to drift", () => {
		assert.doesNotMatch(JSON.stringify(source), /Version/);
	});
});

describe("packageName", () => {
	it("names the version and the desktop", () => {
		assert.equal(
			packageName("2.3.4"),
			"Taskbar-Cats-2.3.4-kde-plasma.kwinscript",
		);
	});
});
