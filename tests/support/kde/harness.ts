/**
 * What main.qml gives the App, without Qt: items that remember what was done
 * to them, a clock that only moves when told, and the desktop as plain data.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { parseManifest } from "../../../src/core/sprites.ts";
import type { Rect } from "../../../src/core/types.ts";
import { App, type Host, type Scene } from "../../../src/platform/kde/app.ts";
import type {
	DesktopFacts,
	ScreenFacts,
	WindowFacts,
} from "../../../src/platform/kde/desktop.ts";
import type { Art } from "../../../src/platform/kde/sprites.ts";
import type { Item } from "../../../src/platform/kde/views.ts";

const CATS = join(
	dirname(fileURLToPath(import.meta.url)),
	"../../../src/assets/cats",
);

/** The real art, as the generated assets.mjs holds it. */
export const ART: Art = {
	manifest: parseManifest(
		readFileSync(join(CATS, "manifest.json"), "utf8"),
		"manifest.json",
	),
	svgs: Object.fromEntries(
		readdirSync(CATS, { recursive: true, encoding: "utf8" })
			.filter((file) => file.endsWith(".svg"))
			.map((file) => [
				file.replaceAll("\\", "/"),
				readFileSync(join(CATS, file), "utf8"),
			]),
	),
};

/** The same art, which says so whenever a frame is composed from it. */
export function watchedArt(onFrame: (path: string) => void): Art {
	const watched = (path: string, svg: string): string =>
		// Composing looks for the end of a frame's fur exactly once.
		Object.assign(Object(svg), {
			lastIndexOf(text: string): number {
				onFrame(path);
				return svg.lastIndexOf(text);
			},
		});
	return {
		manifest: ART.manifest,
		svgs: Object.fromEntries(
			Object.entries(ART.svgs).map(([path, svg]) => [
				path,
				// With a tail of its own, the fur is in another folder.
				/^(fur|tails)\//.test(path) ? watched(path, svg) : svg,
			]),
		),
	};
}

export class FakeItem implements Item {
	[property: string]: unknown;
	x = 0;
	y = 0;
	z = 0;
	width = 0;
	height = 0;
	visible = true;
	opacity = 1;
	destroyed = false;
	readonly kind: string;
	readonly layer: string;
	/** Every source it was ever given, the one it shows last. */
	readonly sources: unknown[] = [];

	constructor(kind: string, layer: string) {
		this.kind = kind;
		this.layer = layer;
	}

	get source(): unknown {
		return this.sources.at(-1);
	}

	set source(source: unknown) {
		this.sources.push(source);
	}

	destroy(): void {
		this.destroyed = true;
	}
}

export interface FakeHost extends Host {
	items: FakeItem[];
	logged: string[];
	/** Every text it was given to store, the last one last. */
	saved: { settings: string[]; buttons: string[] };
	/** What `now` says, in milliseconds. */
	time: number;
	/** The cats' own pictures, without furniture. */
	cats(): FakeItem[];
	/** Let time go by, and what `after` was asked for come due. */
	pass(ms: number): void;
}

export function fakeHost(over: Partial<Host> = {}): FakeHost {
	let alarms: { at: number; fn: () => void }[] = [];
	const host: FakeHost = {
		art: ART,
		flags: { crowd: false, fault: null },
		items: [],
		logged: [],
		saved: { settings: [], buttons: [] },
		// Midsummer, so that no season adds hats or snow.
		time: Date.UTC(2026, 6, 1, 12),
		make(kind, layer) {
			const item = new FakeItem(kind, layer);
			host.items.push(item);
			return item;
		},
		log: (text) => {
			host.logged.push(text);
		},
		now: () => host.time,
		after(ms, fn) {
			const alarm = { at: host.time + ms, fn };
			alarms.push(alarm);
			return () => {
				alarms = alarms.filter((other) => other !== alarm);
			};
		},
		pass(ms) {
			host.time += ms;
			const due = alarms.filter(({ at }) => at <= host.time);
			alarms = alarms.filter(({ at }) => at > host.time);
			for (const { fn } of due) fn();
		},
		saveSettings: (text) => {
			host.saved.settings.push(text);
		},
		saveButtons: (text) => {
			host.saved.buttons.push(text);
		},
		cats: () =>
			host.items.filter((item) => item.kind === "sprite" && !item.destroyed),
		...over,
	};
	return host;
}

export function makeApp(
	host: Host,
	settings: Record<string, unknown> | string = "",
	buttons = "",
): App {
	const text =
		typeof settings === "string" ? settings : JSON.stringify(settings);
	return new App(host, { settings: text, buttons });
}

/** Tick as often as main.qml's timer would, the clock going along. */
export function run(
	app: App,
	host: FakeHost,
	facts: DesktopFacts,
	ticks = 1,
): Scene {
	let scene = app.tick(facts);
	for (let i = 1; i < ticks; i++) {
		host.time += scene.interval;
		scene = app.tick(facts);
	}
	host.time += scene.interval;
	return scene;
}

/** Let everything run that a promise has waiting. */
export function turn(): Promise<void> {
	return new Promise((resolve) => setImmediate(resolve));
}

/** Compose as main.qml's other timer would, until there is nothing left. */
export async function dress(app: App): Promise<void> {
	for (let frame = 0; app.compose(); frame++) {
		if (frame > 10_000) throw new Error("dressing never ends");
		await turn();
	}
}

// -- the desktop ------------------------------------------------------------

export function screen(name: string, rect: Rect): ScreenFacts {
	return { name, rect };
}

export const A = screen("A", { x: 0, y: 0, w: 1280, h: 720 });
export const B = screen("B", { x: 1280, y: 0, w: 1280, h: 720 });

export function appWindow(
	on: ScreenFacts,
	more: Partial<WindowFacts> = {},
): WindowFacts {
	return {
		id: "app",
		screen: on.name,
		dock: false,
		normal: true,
		hidden: false,
		minimized: false,
		fullScreen: false,
		here: true,
		frame: { x: on.rect.x + 200, y: on.rect.y + 100, w: 640, h: 400 },
		icon: null,
		...more,
	};
}

/** A panel along the bottom, as high as Plasma's own unless told otherwise. */
export function panel(
	on: ScreenFacts,
	h = 62,
	more: Partial<WindowFacts> = {},
): WindowFacts {
	const { rect } = on;
	return appWindow(on, {
		id: `panel-${on.name}`,
		dock: true,
		normal: false,
		frame: { x: rect.x, y: rect.y + rect.h - h, w: rect.w, h },
		...more,
	});
}

export function desktop(
	screens: ScreenFacts[],
	windows: WindowFacts[],
	more: Partial<DesktopFacts> = {},
): DesktopFacts {
	return {
		screens,
		windows,
		pointer: { x: -5000, y: -5000 },
		popups: [],
		mirrored: false,
		...more,
	};
}
