#!/usr/bin/env node
/**
 * Build, package and install tasks for the KDE Plasma backend.
 *
 * Apart from tools/cli.ts and tools/win32.ts for the reason those two are apart
 * from each other. What comes out is a KWin script: a folder of QML and
 * JavaScript that KDE's window manager loads into itself, so no bundler and no
 * runtime of our own is involved.
 *
 *     build-kde/metadata.json
 *     build-kde/contents/ui/main.qml      what KWin loads, which loads Cats.qml
 *     build-kde/contents/ui/kde.mjs       what the QML imports, from kde.ts
 *     build-kde/contents/ui/core/*.mjs    the shared core
 *     build-kde/contents/ui/assets.mjs    the art, written here
 *     build-kde/contents/ui/build.mjs     the version and flags, written here
 */
import { spawnSync } from "node:child_process";
import {
	cpSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { writeZipFromDirectory } from "./zip.ts";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SRC = join(ROOT, "src");
const KDE = join(SRC, "platform", "kde");
const OUT = join(ROOT, "build-kde");
const UI = join(OUT, "contents", "ui");
/** Where tsc writes, as tsconfig.kde.json says. Gone again after the build. */
const COMPILED = join(OUT, "compiled");
const DIST = join(ROOT, "dist");

/** The module QML imports, and the one that has to run before all others. */
const ENTRY = "kde.mjs";
const POLYFILLS = "./polyfills.mjs";

/** What KDE knows the script by. Another id would be another script. */
const ID = "taskbar-cats";

function die(msg: string): never {
	console.error(`error: ${msg}`);
	process.exit(1);
}

function run(cmd: string, args: string[]): number {
	const r = spawnSync(cmd, args, {
		stdio: "inherit",
		cwd: ROOT,
		shell: process.platform === "win32",
	});
	if (r.error) die(`${cmd}: ${r.error.message}`);
	return r.status ?? 1;
}

/** Every file under `dir`, relative to it, with forward slashes on any system. */
function filesUnder(dir: string, extension: string): string[] {
	return readdirSync(dir, { recursive: true, encoding: "utf8" })
		.map((file) => file.replaceAll("\\", "/"))
		.filter((file) => file.endsWith(extension))
		.sort();
}

// -- imports ----------------------------------------------------------------

/**
 * An import or re-export, as tsc writes them: at the start of a line, with
 * nothing but names before the file. The groups are what comes before the
 * file's name, and the name.
 */
const IMPORT =
	/^(\s*(?:import|export)\b(?:[\w$\s{},*]*\bfrom)?\s*["'])([^"'\n]+)(?=["'])/gm;

/**
 * Point relative imports at `.mjs` files.
 *
 * Qt treats a file as a module by its extension, and tsc only names its output
 * `.mjs` when the source is `.mts`, which the shared core is not.
 */
export function rewriteImports(js: string): string {
	return js.replace(
		IMPORT,
		(_, before: string, file: string) =>
			before + file.replace(/^(\.{1,2}\/.*)\.js$/, "$1.mjs"),
	);
}

function importsOf(js: string): string[] {
	return [...js.matchAll(IMPORT)].map((match) => match[2]);
}

/** The module that runs before anything else this one imports. */
export function firstImport(js: string): string | undefined {
	return importsOf(js)[0];
}

/**
 * Where a compiled module goes under contents/ui/, and its text once there.
 *
 * The KDE modules move from platform/kde/ to the top, beside the QML files that
 * import kde.mjs and the modules written by this build. Two folders up from
 * there was the top of src/, which is now the folder they are in.
 */
export function placeModule(
	file: string,
	compiled: string,
): { path: string; js: string } {
	const path = file.replace(/\.js$/, ".mjs");
	const js = rewriteImports(compiled);
	const folder = "platform/kde/";
	if (!path.startsWith(folder)) return { path, js };
	return {
		path: path.slice(folder.length),
		js: js.replace(
			IMPORT,
			(_, before: string, target: string) =>
				before + target.replace(/^\.\.\/\.\.\//, "./"),
		),
	};
}

// -- what Qt lacks ----------------------------------------------------------

/**
 * Built-ins that Qt 6.12's JavaScript engine does not have, found by asking it.
 *
 * A leading dot is a method of any object, a trailing bracket a call. Methods
 * are told apart by name alone, which has two sides to it: a method of ours
 * must not have one of these names, and `at` passes for strings and typed
 * arrays too, though only arrays get it from polyfills.ts.
 */
const MISSING = [
	"Object.fromEntries",
	"Object.groupBy",
	"Map.groupBy",
	"Array.fromAsync",
	"Promise.allSettled",
	"Promise.any",
	"Promise.try",
	"Promise.withResolvers",
	"RegExp.escape",
	"Symbol.asyncIterator",
	".flat(",
	".findLast(",
	".findLastIndex(",
	".toSorted(",
	".toReversed(",
	".toSpliced(",
	".with(",
	".matchAll(",
	".replaceAll(",
	".trimStart(",
	".trimEnd(",
	".isWellFormed(",
	".toWellFormed(",
	".finally(",
	".union(",
	".intersection(",
	".difference(",
	".symmetricDifference(",
	".isSubsetOf(",
	".isSupersetOf(",
	".isDisjointFrom(",
	"structuredClone",
	"queueMicrotask",
	"setTimeout(",
	"setInterval(",
	"setImmediate(",
	"clearTimeout(",
	"clearInterval(",
	"requestAnimationFrame(",
	"fetch(",
	"atob(",
	"btoa(",
	"globalThis",
	"performance",
	"crypto",
	"Intl",
	"BigInt",
	"WeakRef",
	"FinalizationRegistry",
	"TextEncoder",
	"TextDecoder",
	"AbortController",
	"AggregateError",
];

/** The text to look for, as a pattern that does not match inside longer names. */
function usageOf(name: string): RegExp {
	const text = name.replace(/[.(]/g, "\\$&");
	// A name on its own is a global unless it follows a dot, as in `host.fetch(`.
	// Three dots are a spread, and then it is a global after all.
	const before = name.startsWith(".") ? "" : "(?<![\\w$]|(?<!\\.\\.)\\.)";
	const after = name.endsWith("(") ? "" : "(?![\\w$])";
	return new RegExp(before + text + after);
}

const USAGES = MISSING.map((name) => ({ name, usage: usageOf(name) }));

/**
 * Comments, and everything that may hold `//` or a quote without starting one:
 * strings, templates (with one more inside, at most) and regular expressions,
 * which are told from a division by what stands before them.
 */
const COMMENT_OR_TEXT = new RegExp(
	[
		/(?<comment>\/\*[\s\S]*?\*\/|\/\/[^\n]*)/,
		/"(?:\\[\s\S]|[^"\\\n])*"/,
		/'(?:\\[\s\S]|[^'\\\n])*'/,
		/`(?:\\[\s\S]|\$\{(?:[^{}`]|`(?:\\[\s\S]|[^`\\])*`|\{[^{}]*\})*\}|[^`\\])*`/,
		/(?<=(?:^|[(,=:[!&|?{};+\-*%~^<>]|\b(?:return|typeof|case))\s*)\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\//,
	]
		.map((part) => part.source)
		.join("|"),
	"g",
);

/**
 * Every built-in the script uses that Qt lacks and polyfills.ts does not add.
 *
 * TypeScript cannot say: its idea of what exists is a whole year of the
 * language at a time, and Qt has picked from several. Without this the script
 * would load and then fail on the user's desktop, at the first such call.
 */
export function missingBuiltins(js: string): string[] {
	const code = js.replace(COMMENT_OR_TEXT, (text, comment?: string) =>
		comment === undefined ? text : " ",
	);
	return USAGES.filter(({ usage }) => usage.test(code)).map(({ name }) => name);
}

// -- what Qt gets wrong -----------------------------------------------------

/** What a template has in a `${}`, as COMMENT_OR_TEXT reads one. */
const HOLE = /\\[\s\S]|\$\{((?:[^{}`]|`(?:\\[\s\S]|[^`\\])*`|\{[^{}]*\})*)\}/g;

/** Only the code, which includes what templates have in their `${}`. */
function withoutText(js: string): string {
	return js.replace(COMMENT_OR_TEXT, (text, comment?: string) => {
		if (comment !== undefined) return " ";
		if (!text.startsWith("`")) return '""';
		const code = [...text.matchAll(HOLE)].flatMap(([, hole]) =>
			hole === undefined ? [] : [`(${withoutText(hole)})`],
		);
		return `(${['""', ...code].join(", ")})`;
	});
}

/**
 * Whether there is a generator in it. An async function is one too, as tsc makes
 * a generator of it for Qt.
 *
 * In Qt 6.10 that takes KWin down. What a generator holds while it waits is not
 * marked as used when Qt clears up its memory, so Qt frees it and then follows
 * a pointer to nothing. Fixed in Qt 6.11. Use promises and `then`, and arrays.
 */
export function usesGenerators(js: string): boolean {
	return /\bfunction\s*\*|(?<![\w$.])yield\b(?!\s*:)/.test(withoutText(js));
}

/**
 * The parameters of every function that takes more than one of them apart, as
 * in `({ a }, { b }) => a`.
 *
 * Qt 6.10, which the current Kubuntu LTS has, then reads all of them from the
 * last one: `a` is undefined, or worse, another object's. Nothing fails before
 * the function is called. Qt 6.12 gets it right. Take them apart in the body.
 */
export function brokenParameters(js: string): string[] {
	// Brackets in a text open and close nothing.
	const code = withoutText(js);
	const found: string[] = [];
	/** The brackets that are open, and how many things in each start with one. */
	const open: { at: number; patterns: number; fresh: boolean }[] = [];
	for (let i = 0; i < code.length; i++) {
		const char = code[i];
		const around = open.at(-1);
		// The dots are those of a `...[a]`.
		if (around?.fresh && /[^\s.]/.test(char)) {
			if (char === "{" || char === "[") around.patterns++;
			around.fresh = false;
		}
		if ("([{".includes(char)) {
			open.push({ at: i, patterns: 0, fresh: true });
		} else if (")]}".includes(char)) {
			open.pop();
			// A call's arguments look the same, but no body follows them.
			if (char === ")" && around && around.patterns > 1)
				if (/^\s*(?:=>|\{)/.test(code.slice(i + 1)))
					found.push(code.slice(around.at, i + 1).replace(/\s+/g, " "));
		} else if (char === "," && around) {
			around.fresh = true;
		}
	}
	return found;
}

// -- generated files --------------------------------------------------------

/**
 * The manifest and every SVG under `root`, the assets/cats folder, as a module.
 * src/platform/kde/assets.d.ts describes it.
 */
export function assetsModule(root: string): string {
	const manifest: unknown = JSON.parse(
		readFileSync(join(root, "manifest.json"), "utf8"),
	);
	const svgs = Object.fromEntries(
		filesUnder(root, ".svg").map((file) => [
			file,
			readFileSync(join(root, file), "utf8"),
		]),
	);
	return (
		`export const manifest = ${JSON.stringify(manifest)};\n` +
		`export const svgs = ${JSON.stringify(svgs, null, "\t")};\n`
	);
}

export interface Flags {
	debug: boolean;
	crowd: boolean;
	fault: "throw" | "slow" | null;
}

const NO_FLAGS: Flags = { debug: false, crowd: false, fault: null };

/** Throws at anything unknown: a typo would otherwise build without the flag. */
export function parseFlags(args: readonly string[]): Flags {
	const flags = { ...NO_FLAGS };
	for (const arg of args) {
		if (arg === "--debug") flags.debug = true;
		else if (arg === "--crowd") flags.crowd = true;
		else if (arg === "--fault=throw") flags.fault = "throw";
		else if (arg === "--fault=slow") flags.fault = "slow";
		else throw new Error(`unknown option ${arg}`);
	}
	return flags;
}

/** The module src/platform/kde/build.d.ts describes. */
export function buildModule(version: string, flags: Flags): string {
	return [
		["VERSION", version],
		["DEBUG", flags.debug],
		["CROWD", flags.crowd],
		["FAULT", flags.fault],
	]
		.map(
			([name, value]) => `export const ${name} = ${JSON.stringify(value)};\n`,
		)
		.join("");
}

/**
 * The metadata.json that goes into the package: the committed one plus the
 * version, which only the repository's package.json states.
 */
export function kdeMetadata(source: object, version: string): object {
	const { KPlugin } = source as { KPlugin?: object };
	return { ...source, KPlugin: { ...KPlugin, Version: version } };
}

export function packageName(version: string): string {
	return `Taskbar-Cats-${version}-kde-plasma.kwinscript`;
}

function packageVersion(): string {
	const manifest = JSON.parse(
		readFileSync(join(ROOT, "package.json"), "utf8"),
	) as { version: string };
	return manifest.version;
}

// -- build ------------------------------------------------------------------

/** Everything that would only show once KWin loads the script, as messages. */
function problems(): string[] {
	const found: string[] = [];
	const modules = filesUnder(UI, ".mjs");
	for (const file of [...modules, ...filesUnder(UI, ".qml")]) {
		const js = readFileSync(join(UI, file), "utf8");
		for (const name of missingBuiltins(js))
			found.push(`${file} uses ${name}, which Qt does not have`);
		if (usesGenerators(js))
			found.push(
				`${file} has a generator or an async function, with which Qt 6.10 crashes`,
			);
		for (const parameters of brokenParameters(js))
			found.push(
				`${file} takes two parameters apart in ${parameters}, which Qt 6.10 gets wrong`,
			);
	}

	for (const file of modules)
		for (const target of importsOf(readFileSync(join(UI, file), "utf8")))
			if (!existsSync(join(UI, dirname(file), target)))
				found.push(`${file} imports ${target}, which is not in the package`);

	const first = firstImport(readFileSync(join(UI, ENTRY), "utf8"));
	if (first !== POLYFILLS)
		found.push(`${ENTRY} has to import ${POLYFILLS} first, not ${first}`);
	return found;
}

function build(flags: Flags): void {
	rmSync(OUT, { recursive: true, force: true });
	if (run("npx", ["tsc", "-p", "tsconfig.kde.json"]) !== 0)
		die("compiling the script failed");

	mkdirSync(UI, { recursive: true });
	for (const file of filesUnder(COMPILED, ".js")) {
		const { path, js } = placeModule(
			file,
			readFileSync(join(COMPILED, file), "utf8"),
		);
		mkdirSync(dirname(join(UI, path)), { recursive: true });
		writeFileSync(join(UI, path), js);
	}
	rmSync(COMPILED, { recursive: true });
	if (!existsSync(join(UI, ENTRY))) die(`tsc did not emit ${ENTRY}`);

	const version = packageVersion();
	writeFileSync(
		join(UI, "assets.mjs"),
		assetsModule(join(SRC, "assets", "cats")),
	);
	writeFileSync(join(UI, "build.mjs"), buildModule(version, flags));
	cpSync(join(KDE, "ui"), UI, { recursive: true });
	cpSync(join(SRC, "assets", "icons", "tray.png"), join(UI, "tray.png"));

	const metadata = JSON.parse(
		readFileSync(join(KDE, "metadata.json"), "utf8"),
	) as object;
	writeFileSync(
		join(OUT, "metadata.json"),
		`${JSON.stringify(kdeMetadata(metadata, version), null, 2)}\n`,
	);

	const found = problems();
	if (found.length) die(`the script would not run:\n  ${found.join("\n  ")}`);
	console.log("build: ok -> build-kde/");
}

// -- packaging --------------------------------------------------------------

/** The one file to install, in dist/. Never with a flag: it is for users. */
function pack(): void {
	build(NO_FLAGS);
	mkdirSync(DIST, { recursive: true });
	const name = packageName(packageVersion());
	const files = writeZipFromDirectory(OUT, join(DIST, name));
	console.log(`packed ${files} files -> dist/${name}`);
}

/** Without one of these KWin loads nothing, or the tray has no icon. */
const REQUIRED = [
	"metadata.json",
	"contents/ui/main.qml",
	"contents/ui/Cats.qml",
	`contents/ui/${ENTRY}`,
	"contents/ui/tray.png",
];

/** The object this text holds, or null when it holds anything else. */
function jsonObject(text: string): object | null {
	try {
		const value: unknown = JSON.parse(text);
		return typeof value === "object" ? value : null;
	} catch {
		return null;
	}
}

/** What is wrong with a package that has these files, by name, with this text. */
export function packageProblems(
	files: ReadonlyMap<string, string>,
	version: string,
): string[] {
	const found: string[] = [];
	for (const file of REQUIRED)
		if (!files.get(file))
			found.push(`${file} is ${files.has(file) ? "empty" : "missing"}`);

	const text = files.get("metadata.json");
	if (!text) return found;
	const metadata = jsonObject(text) as {
		KPlugin?: { Id?: unknown; Version?: unknown };
	} | null;
	if (!metadata) return [...found, "metadata.json does not hold a JSON object"];
	const { KPlugin } = metadata;
	if (KPlugin?.Id !== ID)
		found.push(`metadata.json has the id ${KPlugin?.Id}, not ${ID}`);
	if (KPlugin?.Version !== version)
		found.push(
			`metadata.json has the version ${KPlugin?.Version}, not ${version}`,
		);
	return found;
}

/** An error as GitHub shows it on the page of the run. */
function fail(msg: string): never {
	console.log(`::error::${msg}`);
	process.exit(1);
}

/**
 * Check a package, the one in dist/ unless told otherwise, for CI and releases.
 * What it lacks would otherwise only show on a user's desktop.
 *
 * It is read with `unzip`, so that tools/zip.ts is not its own judge.
 */
function check(file?: string): void {
	const version = packageVersion();
	const name = file ?? `dist/${packageName(version)}`;
	if (!existsSync(resolve(ROOT, name))) fail(`${name} is missing`);
	const unzip = (...args: string[]): string => {
		const r = spawnSync("unzip", args, { cwd: ROOT, encoding: "utf8" });
		if (r.error) fail(`unzip: ${r.error.message}`);
		if (r.status !== 0)
			fail(`${name} cannot be read: ${(r.stderr || r.stdout).trim()}`);
		return r.stdout;
	};

	unzip("-tqq", name);
	const inside = unzip("-Z1", name).split("\n");
	const files = new Map(
		REQUIRED.filter((path) => inside.includes(path)).map((path) => [
			path,
			unzip("-p", name, path),
		]),
	);
	const found = packageProblems(files, version);
	for (const problem of found) console.log(`::error::${name}: ${problem}`);
	if (found.length) process.exit(1);
	console.log(`check: ok, ${name} is ${ID} ${version}`);
}

/** build-kde/ and the packages of every version. The rest of dist/ is others'. */
function clean(): void {
	rmSync(OUT, { recursive: true, force: true });
	const ours = /^Taskbar-Cats-.+-kde-plasma\.kwinscript$/;
	const packages = existsSync(DIST)
		? readdirSync(DIST).filter((file) => ours.test(file))
		: [];
	for (const file of packages) rmSync(join(DIST, file));
	console.log(
		`removed ${["build-kde/", ...packages.map((file) => `dist/${file}`)].join(", ")}`,
	);
}

/** Into the running user's own Plasma, as System Settings would do it. */
function install(): void {
	const tool = "kpackagetool6";
	const type = ["-t", "KWin/Script"];
	// -u fails when the script is not there yet and -i when it is, so ask first:
	// -s shows it, or fails.
	const shown = spawnSync(tool, [...type, "-s", ID]);
	if (shown.error)
		die(`${tool}: ${shown.error.message}\n       It comes with KDE Plasma 6.`);
	const installed = shown.status === 0;

	build(NO_FLAGS);
	if (run(tool, [...type, installed ? "-u" : "-i", OUT]) !== 0)
		die(`${tool} failed`);
	console.log("");
	console.log("Switch the cats on in System Settings > Window Management >");
	console.log("KWin Scripts: tick Taskbar Cats and apply.");
	if (installed)
		console.log("If they were on already, log out and in to get this version.");
}

// -- dispatch ---------------------------------------------------------------

function usage(): never {
	console.log(
		"usage: node tools/kde.ts <build|pack|check|install|clean>\n" +
			"       build takes [--debug] [--crowd] [--fault=throw|slow]\n" +
			"       check takes the package to check, instead of the one in dist/",
	);
	process.exit(1);
}

function main(argv: string[]): void {
	const [command, ...args] = argv.slice(2);
	if (command === "build") {
		let flags: Flags;
		try {
			flags = parseFlags(args);
		} catch (e) {
			die((e as Error).message);
		}
		build(flags);
		return;
	}
	if (command === "check" && args.length <= 1) {
		check(args[0]);
		return;
	}
	// The others take no options. Ignoring one would hide that it did nothing.
	if (args.length) usage();
	if (command === "pack") pack();
	else if (command === "install") install();
	else if (command === "clean") clean();
	else usage();
}

// Only when run directly, so tests can import the helpers above.
const invoked = process.argv[1];
if (invoked && fileURLToPath(import.meta.url) === resolve(invoked))
	main(process.argv);
