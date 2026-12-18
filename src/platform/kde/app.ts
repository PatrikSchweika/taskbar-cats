/**
 * Runs the colony on a Plasma desktop: facts in, scene out.
 *
 * main.qml asks KWin what is on the desktop, calls {@link App.tick} with it and
 * puts the strip where the answer says. The cats themselves are items QML makes
 * on request and the views move. Nothing here knows Qt, so all of it is tested
 * on plain Node.
 */
import { MAX_CATS } from "../../core/cats.js";
import { FURS, TAILS } from "../../core/coat.js";
import {
	ACTIVE_INTERVAL_MS,
	boundsOfMonitor,
	Colony,
	DROWSY_INTERVAL_MS,
	PointerTracker,
	type World,
} from "../../core/colony.js";
import { normalizeSettings, toStorage } from "../../core/config.js";
import { ACCESSORIES } from "../../core/looks.js";
import type { After } from "../../core/rehoming.js";
import { stripHeight } from "../../core/strip.js";
import { TEMPERAMENTS } from "../../core/temperament.js";
import type { Rect } from "../../core/types.js";
import {
	type Choice,
	type DesktopFacts,
	mustHide,
	PanelPicker,
} from "./desktop.js";
import { PopupModel } from "./popup.js";
import { WorkQueue } from "./queue.js";
import { type Art, BUDGET_MS, JOBS_PER_FRAME, Sprites } from "./sprites.js";
import { ButtonStore, SettingsStore } from "./store.js";
import { type Item, SpeckView, SpriteView, Stack, TagView } from "./views.js";

const MAX_DT = 0.2; // seconds; a stalled KWin must not teleport every cat
const MIN_DT = 0.001;
/** More than the guard allows a tick. */
const FAULT_MS = 60;

export interface Host {
	/** An item on one of the strip's layers, which lie in this order. */
	make(
		kind: "sprite" | "label" | "flake",
		layer: "snow" | "stage" | "tags",
	): Item;
	log(text: string): void;
	/** The time, in milliseconds since 1970. */
	now(): number;
	after: After;
	saveSettings(text: string): void;
	saveButtons(text: string): void;
	art: Art;
	/** What this build does besides. See build.d.ts. */
	flags: { crowd: boolean; fault: "throw" | "slow" | null };
}

/** What main.qml has to do after a tick. */
export interface Scene {
	visible: boolean;
	/** Milliseconds until the next tick. */
	interval: number;
	/** Where the window the cats are drawn in has to be, across all screens. */
	strip: Rect;
}

export class App {
	readonly colony: Colony;
	readonly store: SettingsStore;
	readonly popup: PopupModel;
	/** By the user. */
	hidden = false;

	private readonly _host: Host;
	private readonly _buttons: ButtonStore;
	/** For all there is to dress, so that together it keeps to a frame's share. */
	private readonly _queue = new WorkQueue();
	private readonly _sprites: Sprites;
	private readonly _picker = new PanelPicker();
	private readonly _pointer = new PointerTracker();
	private _strip: Rect = { x: 0, y: 0, w: 0, h: 0 };
	/**
	 * The colony has the settings as they are now. Not before the first tick that
	 * shows it: new cats need a floor, to be spread along.
	 */
	private _synced = false;
	/** When the colony last moved; null while it is not shown. */
	private _movedAt: number | null = null;

	constructor(host: Host, stored: { settings: string; buttons: string }) {
		this._host = host;
		// A crowd is for measuring, and must not replace anybody's own cats.
		const { crowd } = host.flags;
		this.store = new SettingsStore(
			crowd ? crowdText() : stored.settings,
			(text) => {
				if (!crowd) host.saveSettings(text);
			},
			host.log,
		);
		this.store.onChange(() => {
			this._synced = false;
		});
		this._buttons = new ButtonStore(
			stored.buttons,
			(text) => host.saveButtons(text),
			host.log,
		);
		this._sprites = new Sprites(
			host.art,
			(job) => this._queue.add(job),
			(error) => host.log(`cannot dress a cat: ${error}`),
		);
		this.popup = new PopupModel(this, host, this._queue);
		const stack = new Stack();
		const sprite = () => new SpriteView(host.make("sprite", "stage"), stack);
		this.colony = new Colony({
			sprites: this._sprites,
			createView: () => {
				const view = sprite();
				view.raise();
				return view;
			},
			createPropView: sprite,
			createToyView: sprite,
			createLabelView: () => new TagView(host.make("label", "tags")),
			createFlakeView: (look) =>
				new SpeckView(host.make("flake", "snow"), look),
			now: () => new Date(host.now()),
		});
	}

	/** Whether {@link compose} has work to do. */
	get dressing(): boolean {
		return this._sprites.dressing || this.popup.dressing;
	}

	/** One frame's worth of dressing. @returns whether there is more. */
	compose(): boolean {
		// The queue can be empty with a look unfinished: what comes next is only
		// added once the promises of the last jobs have been told.
		return (
			this._queue.run(JOBS_PER_FRAME, BUDGET_MS, this._host.now) ||
			this.dressing
		);
	}

	tick(facts: DesktopFacts): Scene {
		this._breakOnPurpose();
		// Read even while hidden, so the picker sees every change there is.
		const choice = this._picker.pick(facts);
		this.popup.see(choice);
		if (choice) this._strip = stripOf(choice);
		const strip = this._strip;
		if (!choice || this.hidden || mustHide(choice, facts)) {
			this._movedAt = null;
			return { visible: false, interval: DROWSY_INTERVAL_MS, strip };
		}

		const now = this._host.now();
		// Coming back, the cats carry on from where they were.
		const elapsed = (now - (this._movedAt ?? now)) / 1000;
		const dt = Math.min(MAX_DT, Math.max(MIN_DT, elapsed));
		this._movedAt = now;
		this._move(now, dt, choice, facts.pointer);
		return {
			visible: true,
			interval: this.colony.allAsleep()
				? DROWSY_INTERVAL_MS
				: ACTIVE_INTERVAL_MS,
			strip,
		};
	}

	destroy(): void {
		// First, as it stores what a slider that is still held has changed.
		this.popup.destroy();
		this.colony.destroy();
		this._sprites.destroy();
		this._queue.clear();
	}

	private _move(
		now: number,
		dt: number,
		{ panel, bar, icons }: Choice,
		pointer: { x: number; y: number },
	): void {
		const { x, y, w, h } = this._strip;
		const inStrip = <T extends { x: number; y: number }>(at: T): T => ({
			...at,
			x: at.x - x,
			y: at.y - y,
		});
		const at = inStrip(pointer);
		this._pointer.update(dt, at.x, at.y);
		const world: World = {
			...boundsOfMonitor({ x: 0, y: 0, w, h }),
			bar: bar && inStrip(bar),
			icons: icons.map(inStrip),
			pointer: this._pointer.sample,
		};

		this._buttons.see(world.icons, this.colony.sizeFor(world.icons), w, now);
		// They go into the file the settings are in, which may have to stay as it
		// is for now.
		if (!this._host.flags.crowd && !this.store.unreadable)
			this._buttons.save(now);
		// Plasma's panel often has no buttons at all. Until one has been seen,
		// how thick it is says best how large they will be.
		const size = bar?.h ?? (panel && Math.min(panel.frame.w, panel.frame.h));
		this.colony.lastButtons =
			this._buttons.on(w) ?? (size ? { size, span: null } : null);

		const { settings } = this.store;
		if (!this._synced) {
			this.colony.sync(settings, world.icons, world);
			// Only now: when it fails, the next tick goes on from where it got to.
			this._synced = true;
		}
		this.colony.update(dt, world, settings);
	}

	private _breakOnPurpose(): void {
		const { fault } = this._host.flags;
		if (fault === "throw") throw new Error("broken on purpose");
		if (fault !== "slow") return;
		const end = this._host.now() + FAULT_MS;
		while (this._host.now() < end);
	}
}

/**
 * The window the cats are drawn in: as wide as the screen, and as high as a cat
 * on the panel can reach.
 */
function stripOf({ screen, bar }: Choice): Rect {
	const { x, y, w, h } = screen.rect;
	const overPanel = bar ? Math.max(0, y + h - bar.y) : 0;
	const height = stripHeight(overPanel, h);
	return { x, y: y + h - height, w, h: height };
}

/** As many cats as there can be, each in other clothes: the most work. */
function crowdText(): string {
	const turn = <T>(list: readonly T[], i: number) => list[i % list.length];
	const settings = normalizeSettings({
		cats: Array.from({ length: MAX_CATS }, (_, i) => ({
			fur: turn(FURS, i),
			tail: turn(TAILS, i),
			accessory: `${turn(ACCESSORIES, i)} #c0392b`,
			temperament: turn(TEMPERAMENTS, i),
		})),
	});
	return JSON.stringify(toStorage(settings));
}
