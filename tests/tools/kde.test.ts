import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
	assetsModule,
	brokenParameters,
	buildModule,
	firstImport,
	kdeMetadata,
	missingBuiltins,
	packageName,
	packageProblems,
	parseFlags,
	placeModule,
	problems,
	rewriteImports,
	usesGenerators,
} from "../../tools/kde.ts";
import { zipArchive } from "../../tools/zip.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CATS = join(ROOT, "src", "assets", "cats");

/** What a template has in a `${}`, spelled so that this file has no such text. */
function hole(code: string): string {
	return `$\{${code}}`;
}

/**
 * A template with something in its `${}` that hides where that ends, and then
 * `code`: first behind the template, and then inside of it.
 */
function behind(code: string): string[] {
	return [
		"f({ a: { b: { c: 1 } } })",
		'f("}")',
		"f('{')",
		'f("`")',
		"f(/* } ` */ 1)",
		"f(1 // } ` '\n)",
		"f({ a: { b: `//` } })",
		"f(/[}`]/)",
		"f(/[{]/)",
		"f(/\\}/g, a / b)",
		`f(\`${hole(`g({ a: { b: \`${hole('"}"')}\` } })`)}\`)`,
	].flatMap((hiding) => [
		`const x = \`a ${hole(hiding)} b\`; ${code};`,
		`const x = \`a ${hole(`${hiding}, ${code}`)} b\`;`,
	]);
}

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
			["x.trimLeft()", ".trimLeft("],
			["new BigInt64Array(1)", "BigInt64Array"],
			["globalThis.x", "globalThis"],
		] as const)
			assert.deepEqual(missingBuiltins(js), [name], js);
	});

	it("names what it finds behind anything in a template", () => {
		for (const js of behind("a.toSorted()"))
			assert.deepEqual(missingBuiltins(js), [".toSorted("], js);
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

describe("brokenParameters", () => {
	it("names every function that takes two parameters apart", () => {
		for (const [js, found] of [
			["move({ a }, { b }) { return a + b; }", "({ a }, { b })"],
			["function f(x, [a], y, { b }) {}", "(x, [a], y, { b })"],
			["const f = ({ a }, { b } = {}) => a;", "({ a }, { b } = {})"],
			["f(({ a, b }, { c }) =>\n\ta);", "({ a, b }, { c })"],
			["const f = (\n\t{ a },\n\t[b],\n) => a;", "( { a }, [b], )"],
			["const f = ({ a = ({ b }, { c }) => 1 }) => a;", "({ b }, { c })"],
			["const f = ({ a }, ...[b]) => a;", "({ a }, ...[b])"],
			["const x = `($" + "{f(({ a }, { b }) => a)}`;", "({ a }, { b })"],
			[
				"const x = `$" + "{`)$" + "{(({ a }, [b]) => a)(c)}`}`;",
				"({ a }, [b])",
			],
		])
			assert.deepEqual(brokenParameters(js), [found], js);
	});

	it("names one behind anything in a template", () => {
		for (const js of behind("f(({ a }, [b]) => a)"))
			assert.deepEqual(brokenParameters(js), ["({ a }, [b])"], js);
	});

	it("accepts one, and calls that are given several objects", () => {
		for (const js of [
			"move(x, { a, b: [c, d] }, y) { return a; }",
			"const f = ({ p: { a }, q: [b] }) => a;",
			"f({ a }, { b }); { const c = 1; }",
			"if (f({ a }, { b })) { g([a], [b]); }",
			"for (const [a, { b }] of c) {}",
			"const f = (x, y) => { const { a } = x; const { b } = y; };",
		])
			assert.deepEqual(brokenParameters(js), [], js);
	});

	it("takes no notice of comments, strings and regular expressions", () => {
		for (const js of [
			"// ({ a }, { b }) => a\nconst x = 1;",
			'const x = "({ a }, { b }) => a";',
			"const x = `({ a }, { b }) => $" + "{a}`;",
			"f({ a: `$" + "{b})` }, { c }); { const d = 1; }",
			"f(/[(]/, { a }); g(')', { b }); if (a) {}",
		])
			assert.deepEqual(brokenParameters(js), [], js);
		assert.deepEqual(brokenParameters('f(")"); g(({ a }, { b }) => a)'), [
			"({ a }, { b })",
		]);
	});
});

describe("usesGenerators", () => {
	it("finds one in every form it can have", () => {
		for (const js of [
			"function* f() { yield 1; }",
			"export function *f() {}",
			"const o = { *f() { yield 1; } };",
			"class A { *f() { const x = yield; } }",
			"const x = `a $" + "{[...(function* () { yield 1; })()]} b`;",
			"const x = `$" + "{`$" + "{function* () {}}`}`;",
			// What is left of an async function.
			"return __awaiter(this, void 0, void 0, function* () { return 1; });",
		])
			assert.equal(usesGenerators(js), true, js);
	});

	it("finds one behind anything in a template", () => {
		for (const js of behind("f(function* () {})"))
			assert.equal(usesGenerators(js), true, js);
	});

	it("takes no notice of the word elsewhere", () => {
		for (const js of [
			"// cats yield to the one that sleeps\nconst a = 1;",
			'const a = "yield"; const b = `function* f`;',
			"field.yield(1); const yields = 2; const b = yields * 3;",
			"const a = `$" + "{b} yield $" + "{c}`;",
			"const a = { yield: 1 };",
			"function f() { return 1 * 2; }",
		])
			assert.equal(usesGenerators(js), false, js);
	});
});

describe("a script that cannot be read", () => {
	const checks = { missingBuiltins, brokenParameters, usesGenerators };

	it("stops each of the checks, and says where", () => {
		for (const [js, why] of [
			["const a = 1;\nconst b = `x", "line 2: this text does not end"],
			["const a = `x" + "$" + "{b`;", "line 1: this text does not end"],
			['const a = "x;\n', "line 1: this text does not end"],
			["a();\n\n/* b", "line 3: this comment does not end"],
			["const a = /x;\n", "line 1: this regular expression does not end"],
			["if (a) { b();", "line 1: this { is never closed"],
			["f(a];", "line 1: this ] closes nothing"],
			["f(a));", "line 1: this ) closes nothing"],
			// After a block it would be a regular expression, and after an object a
			// division. Taken for the wrong one, it may hide what comes after it.
			["if (a) {}\n/`/.test(b);", "line 2: is this / a division?"],
		] as const)
			for (const [name, check] of Object.entries(checks))
				assert.throws(() => check(js), { message: why }, `${name}: ${js}`);
	});

	it("is not one with a division or a regular expression in any usual place", () => {
		for (const js of [
			"const a = b / c; const d = '/';",
			"const a = (b) / c; const d = e[0] / f; // '",
			"const a = 4 / 2 / 1; const b = 1.5 / 2; // '",
			"a++ / 2; // '",
			"const a = b.return / 2; // '",
			"const a = `1` / `2`; const b = '1' / '2'; // '",
			"if (a) /'/.test(b);",
			"while (a(b)) /'/.test(b);",
			"return /'/.test(b);",
			"const a = b && /'/.test(c) ? /\"/ : [/`/, /[/'\\]]/gu];",
			"const a = (b) => /'/.test(b);",
			"const a = { b: /'/ };",
			"readonly property string a: /'/.test(b) ? '' : `c`",
		])
			for (const [name, check] of Object.entries(checks))
				assert.doesNotThrow(() => check(js), `${name}: ${js}`);
	});
});

describe("problems", () => {
	const folder = mkdtempSync(join(tmpdir(), "taskbar-cats-kde-"));
	after(() => rmSync(folder, { recursive: true, force: true }));

	/** A small script that runs, with some of its files changed. */
	function found(changes: Record<string, string> = {}): string[] {
		rmSync(folder, { recursive: true, force: true });
		const files = {
			"kde.mjs":
				'import "./polyfills.mjs";\nimport { a } from "./core/a.mjs";\n',
			"polyfills.mjs": "export {};\n",
			"core/a.mjs": 'export { b } from "./b.mjs";\n',
			"core/b.mjs": "export const b = [1].at(0);\n",
			"Cats.qml": 'import QtQuick\nimport "kde.mjs" as Kde\nItem {}\n',
			...changes,
		};
		for (const [file, text] of Object.entries(files)) {
			mkdirSync(dirname(join(folder, file)), { recursive: true });
			writeFileSync(join(folder, file), text);
		}
		return problems(folder);
	}

	it("finds none in a script that runs", () => {
		assert.deepEqual(found(), []);
	});

	it("names the file and what is wrong in it, in modules and in QML", () => {
		for (const file of ["core/b.mjs", "Cats.qml"]) {
			assert.deepEqual(found({ [file]: "const a = b.toSorted()" }), [
				`${file} uses .toSorted(, which Qt does not have`,
			]);
			assert.deepEqual(found({ [file]: "function* f() { yield 1 }" }), [
				`${file} has a generator or an async function, with which Qt 6.10 crashes`,
			]);
			assert.deepEqual(found({ [file]: "f(({ a }, { b }) => a)" }), [
				`${file} takes two parameters apart in ({ a }, { b }), which Qt 6.10 gets wrong`,
			]);
		}
	});

	it("does not pass a file it cannot read", () => {
		for (const file of ["core/b.mjs", "Cats.qml"])
			assert.deepEqual(found({ [file]: "f()\nconst a = `b" }), [
				`${file} cannot be checked, line 2: this text does not end`,
			]);
	});

	it("names an import that is not in the package", () => {
		assert.deepEqual(found({ "core/a.mjs": 'import "./c.mjs";' }), [
			"core/a.mjs imports ./c.mjs, which is not in the package",
		]);
	});

	it("wants the polyfills to run first", () => {
		assert.deepEqual(
			found({
				"kde.mjs": 'import "./core/a.mjs";\nimport "./polyfills.mjs";\n',
			}),
			["kde.mjs has to import ./polyfills.mjs first, not ./core/a.mjs"],
		);
	});

	it("names everything at once", () => {
		assert.equal(
			found({
				"core/b.mjs": "structuredClone(a); globalThis.b = 1;",
				"Cats.qml": "`",
			}).length,
			3,
		);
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
				Description: "Pixel-art cats that live on your panel",
				Icon: "preferences-system-windows-script",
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

/** The files a package has to have, with something in each. */
function wholePackage(): Map<string, string> {
	return new Map([
		["metadata.json", metadataText("taskbar-cats", "2.3.4")],
		["contents/ui/main.qml", "Loader {}"],
		["contents/ui/Cats.qml", "Item {}"],
		["contents/ui/kde.mjs", "export {};"],
		["contents/ui/tray.png", "a picture"],
	]);
}

function metadataText(Id: string, Version: string): string {
	return JSON.stringify({ KPlugin: { Id, Version } });
}

describe("packageProblems", () => {
	it("finds none in a whole package", () => {
		assert.deepEqual(packageProblems(wholePackage(), "2.3.4"), []);
	});

	it("names each file that is missing or empty", () => {
		for (const file of wholePackage().keys()) {
			const files = wholePackage();
			files.set(file, "");
			assert.deepEqual(packageProblems(files, "2.3.4"), [`${file} is empty`]);
			files.delete(file);
			assert.deepEqual(packageProblems(files, "2.3.4"), [`${file} is missing`]);
		}
	});

	it("does not take a file in the wrong folder for the right one", () => {
		// All but metadata.json, which lies beside contents/.
		const files = wholePackage().size;
		const moved = new Map(
			[...wholePackage()].map(([file, text]) => [
				file.replace("contents/ui/", "ui/"),
				text,
			]),
		);
		assert.equal(packageProblems(moved, "2.3.4").length, files - 1);
	});

	it("says which id or version is wrong", () => {
		const files = wholePackage();
		files.set("metadata.json", metadataText("cats", "2.3.3"));
		assert.deepEqual(packageProblems(files, "2.3.4"), [
			"metadata.json has the id cats, not taskbar-cats",
			"metadata.json has the version 2.3.3, not 2.3.4",
		]);
		for (const text of ["{}", '{ "KPlugin": null }', "[]"]) {
			files.set("metadata.json", text);
			assert.equal(packageProblems(files, "2.3.4").length, 2, text);
		}
	});

	it("says when metadata.json is no JSON, or no object", () => {
		const files = wholePackage();
		for (const text of ["{ not json", "null", "5", '"text"']) {
			files.set("metadata.json", text);
			assert.deepEqual(
				packageProblems(files, "2.3.4"),
				["metadata.json does not hold a JSON object"],
				text,
			);
		}
	});
});

describe("the check command", {
	skip:
		process.platform === "win32" &&
		"it needs unzip, and only the Ubuntu jobs run it",
}, () => {
	const folder = mkdtempSync(join(tmpdir(), "taskbar-cats-kde-"));
	const file = join(folder, "test.kwinscript");
	after(() => rmSync(folder, { recursive: true, force: true }));

	const { version } = JSON.parse(
		readFileSync(join(ROOT, "package.json"), "utf8"),
	) as { version: string };

	/** A whole package of this version, with some of its files changed. */
	function pack(changes: Record<string, string | null> = {}): void {
		const files = wholePackage();
		files.set("metadata.json", metadataText("taskbar-cats", version));
		for (const [name, text] of Object.entries(changes))
			if (text === null) files.delete(name);
			else files.set(name, text);
		const entries = [...files].map(([name, text]) => ({
			name,
			data: Buffer.from(text),
			mtime: new Date(2026, 0, 1),
		}));
		writeFileSync(file, zipArchive(entries));
	}

	function check(): { status: number | null; lines: string[] } {
		const tool = join(ROOT, "tools", "kde.ts");
		const r = spawnSync(process.execPath, [tool, "check", file], {
			encoding: "utf8",
		});
		assert.equal(r.stderr, "");
		return { status: r.status, lines: r.stdout.trimEnd().split("\n") };
	}

	it("passes a whole package", () => {
		pack();
		assert.deepEqual(check(), {
			status: 0,
			lines: [`check: ok, ${file} is taskbar-cats ${version}`],
		});
	});

	it("fails with a line for GitHub about everything that is wrong", () => {
		pack({ "contents/ui/tray.png": null, "contents/ui/main.qml": "" });
		assert.deepEqual(check(), {
			status: 1,
			lines: [
				`::error::${file}: contents/ui/main.qml is empty`,
				`::error::${file}: contents/ui/tray.png is missing`,
			],
		});
	});

	it("fails the same way when metadata.json cannot be used", () => {
		for (const text of ["null", "{ not json"]) {
			pack({ "metadata.json": text });
			assert.deepEqual(check(), {
				status: 1,
				lines: [`::error::${file}: metadata.json does not hold a JSON object`],
			});
		}
	});

	it("fails when the archive is damaged", () => {
		pack();
		writeFileSync(file, readFileSync(file).subarray(0, 100));
		const { status, lines } = check();
		assert.equal(status, 1);
		assert.ok(lines[0]?.startsWith(`::error::${file} cannot be read: `));
	});

	it("fails when there is no package", () => {
		rmSync(file, { force: true });
		assert.deepEqual(check(), {
			status: 1,
			lines: [`::error::${file} is missing`],
		});
	});
});
