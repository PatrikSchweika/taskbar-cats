/**
 * Runs the colony on a Plasma desktop: facts in, scene out.
 *
 * Cats.qml asks KWin what is on the desktop, calls {@link App.tick} with it and
 * puts the strip where the answer says. The cats themselves are items QML makes
 * on request and the views move. Nothing here knows Qt, so all of it is tested
 * on plain Node.
 */
import { MAX_CATS } from "../../core/cats.js";
import { FURS, TAILS } from "../../core/coat.js";
import {
	ACTIVE_INTERVAL_MS,
	type Bounds,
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
	ARRANGING_INTERVAL_MS,
	ArrangeMode,
	type Arranging,
} from "./arranging.js";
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

/** What Cats.qml has to do after a tick. */
export interface Scene {
	visible: boolean;
	/** Milliseconds until the next tick. */
	interval: number;
	/** Where the window the cats are drawn in has to be, across all screens. */
	strip: Rect;
	/** Null while nobody is arranging the furniture. */
	arranging: Arranging | null;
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
	private readonly _arrange: ArrangeMode;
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
		this._arrange = new ArrangeMode(this.colony, this.store, host.now, () =>
			this.popup.arrangingChanged(),
		);
	}

	// -- arranging the furniture ----------------------------------------------

	get arranging(): boolean {
		return this._arrange.on;
	}

	/** Ends by itself as well. Does not start while the cats are not shown. */
	setArranging(on: boolean): void {
		if (!on) this._arrange.stop();
		else if (this._movedAt !== null && !this.hidden) this._arrange.start();
	}

	/** The mouse went down on the handle, at this of KWin's positions. */
	press(x: number, y: number): void {
		const at = { x: x - this._strip.x, y: y - this._strip.y };
		this._arrange.press(at, this._bounds);
	}

	release(): void {
		// The colony has yet to hear of a change. The piece may be gone with it.
		if (!this._synced) this._arrange.drop();
		this._arrange.release(this._bounds);
	}

	/** The mouse was taken away in the middle of it: the piece goes back. */
	cancelPress(): void {
		this._arrange.drop();
	}

	/** Give every piece of furniture back to automatic placement. */
	resetAll(): void {
		this._arrange.resetAll();
	}

	// -- the tick -------------------------------------------------------------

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
		if (choice) this._moveStrip(stripOf(choice));
		const strip = this._strip;
		if (!choice || this.hidden || mustHide(choice, facts)) {
			this._movedAt = null;
			this._arrange.stop();
			return {
				visible: false,
				interval: DROWSY_INTERVAL_MS,
				strip,
				arranging: null,
			};
		}

		const now = this._host.now();
		// Coming back, the cats carry on from where they were.
		const elapsed = (now - (this._movedAt ?? now)) / 1000;
		const dt = Math.min(MAX_DT, Math.max(MIN_DT, elapsed));
		this._movedAt = now;
		const arranging = this._move(now, dt, choice, facts);
		const interval = this.colony.allAsleep()
			? DROWSY_INTERVAL_MS
			: ACTIVE_INTERVAL_MS;
		return {
			visible: true,
			interval: arranging ? ARRANGING_INTERVAL_MS : interval,
			strip,
			arranging,
		};
	}

	destroy(): void {
		// First, as it stores what a slider that is still held has changed.
		this.popup.destroy();
		this._arrange.stop();
		this.colony.destroy();
		this._sprites.destroy();
		this._queue.clear();
	}

	private get _bounds(): Bounds {
		const { w, h } = this._strip;
		return boundsOfMonitor({ x: 0, y: 0, w, h });
	}

	private _moveStrip(strip: Rect): void {
		const { x, y, w, h } = this._strip;
		// Another floor. Where the pointer is now says nothing about a piece that
		// was picked up on the last one.
		if (strip.x !== x || strip.w !== w || strip.y + strip.h !== y + h)
			this._arrange.drop();
		this._strip = strip;
	}

	private _move(
		now: number,
		dt: number,
		choice: Choice,
		facts: DesktopFacts,
	): Arranging | null {
		// Not in the parameters: see brokenParameters() in tools/kde.ts.
		const { panel, bar, icons } = choice;
		const { pointer, popups } = facts;
		const { x, y, w } = this._strip;
		const inStrip = <T extends { x: number; y: number }>(at: T): T => ({
			...at,
			x: at.x - x,
			y: at.y - y,
		});
		const at = inStrip(pointer);
		this._pointer.update(dt, at.x, at.y);
		const world: World = {
			...this._bounds,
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
		this._arrange.tick(dt, at, world);
		this.colony.update(dt, world, settings);
		const furniture = this.colony.sizeFor(world.icons);
		// The handle lies on top of everything, and would take the popup's clicks.
		const free = popups.some((popup) => isIn(popup, pointer)) ? null : at;
		return this._arrange.scene(free, world, this._strip, furniture);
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

function isIn({ x, y, w, h }: Rect, point: { x: number; y: number }): boolean {
	return point.x >= x && point.x < x + w && point.y >= y && point.y < y + h;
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
