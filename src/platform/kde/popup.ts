/**
 * What the settings popup shows, and what happens when something in it is used.
 *
 * SettingsPopup.qml draws this and passes clicks on. It reads everything again
 * whenever {@link PopupModel.revision} goes up. The rules about cats are those
 * of the Windows window, from src/core/.
 */
import { CatEditor } from "../../core/catEditor.js";
import { describeCat } from "../../core/catText.js";
import { type Look, resolveCatLook } from "../../core/looks.js";
import { Rehoming } from "../../core/rehoming.js";
import { currentSeason, type Season } from "../../core/season.js";
import { previewAnimation } from "../../core/sprites.js";
import type { Rect } from "../../core/types.js";
import type { App, Host } from "./app.js";
import type { Choice } from "./desktop.js";
import { popupPlace } from "./popupPlace.js";
import type { WorkQueue } from "./queue.js";
import {
	patchFor,
	type Row,
	type Section,
	sectionsOf,
	valueIn,
} from "./rows.js";
import { Sprites } from "./sprites.js";
import type { SettingsStore } from "./store.js";

/** A second click within this time belongs to the first. */
const DOUBLE_CLICK_MS = 500;

export interface CatRow {
	id: string;
	name: string;
	/** In a line, what it is like. */
	about: string;
	/** What {@link PopupModel.frame} wants to know. */
	look: string;
}

export class PopupModel {
	/** Called whenever {@link revision} has gone up. */
	onChange: () => void = () => {};

	private readonly _store: SettingsStore;
	private readonly _now: () => number;
	private readonly _queue: WorkQueue;
	private readonly _editor: CatEditor;
	private readonly _rehoming: Rehoming;
	/** Apart from the panel's, as these need one animation and not all. */
	private readonly _sprites: Sprites;
	private readonly _animation: string;
	private _revision = 0;
	private _sections: Section[] = [];
	private _openCat: string | null = null;
	/** When a cat was last rehomed. */
	private _rehomedAt = Number.NEGATIVE_INFINITY;
	private _isOpen = false;
	private _choice: Choice | null = null;
	/** The name of the screen it was opened on. */
	private _screen: string | null = null;

	/** @param queue the one the cats on the panel are dressed with. */
	constructor(app: Pick<App, "store">, host: Host, queue: WorkQueue) {
		this._store = app.store;
		this._now = host.now;
		this._queue = queue;
		const { name, count } = previewAnimation(host.art.manifest);
		this._animation = name;
		this._sprites = new Sprites(
			{
				manifest: {
					...host.art.manifest,
					animations: { [name]: count },
					props: {},
				},
				svgs: host.art.svgs,
			},
			(job) => queue.add(job, true),
			(error) => host.log(`cannot dress a cat in the settings: ${error}`),
		);
		this._editor = new CatEditor(this._store.settings.cats, (cats) => {
			this._store.update({ cats });
		});
		this._rehoming = new Rehoming(this._editor, host.after, () =>
			this._changed(),
		);
		this._store.onChange(({ cats }) => {
			this._editor.load(cats);
			if (this._openCat && !this._editor.get(this._openCat)) this._leavePage();
			this._dress();
			this._changed();
		});
	}

	/** Goes up with every change there is to show. */
	get revision(): number {
		return this._revision;
	}

	// -- the settings ---------------------------------------------------------

	/** The same array for as long as no row comes or goes. */
	get sections(): Section[] {
		const now = sectionsOf(this._store.settings, this._season());
		if (JSON.stringify(now) !== JSON.stringify(this._sections))
			this._sections = now;
		return this._sections;
	}

	/** A position is from 0 to 100, or -1 for Auto. */
	value(row: Row): number | boolean | string {
		return valueIn(this._store.settings, row);
	}

	set(row: Row, value: number | boolean | string): void {
		const patch = patchFor(this._store.settings, row, value);
		if (patch) this._store.update(patch);
	}

	/**
	 * A slider was taken hold of. What it changes until {@link release} counts at
	 * once but is only stored then, as storing takes KWin a while.
	 */
	hold(): void {
		this._store.hold();
	}

	release(): void {
		this._store.release();
	}

	// -- the cats -------------------------------------------------------------

	get cats(): CatRow[] {
		const looks = this._looks();
		return this._editor.cats.map((cat, i) => ({
			id: cat.id,
			name: cat.name,
			about: describeCat(cat),
			look: looks[i]?.key ?? "",
		}));
	}

	get canAdopt(): boolean {
		return this._editor.canAdopt;
	}

	get canRehome(): boolean {
		return this._editor.canRehome;
	}

	/** Who just left. As long as it says so, {@link undo} works. */
	get notice(): string | null {
		return this._rehoming.message;
	}

	/** The cat whose page is open, instead of the list and the settings. */
	get openCat(): string | null {
		return this._openCat;
	}

	/** Take in a new cat, and show who it is. */
	adopt(): void {
		this.back();
		this._rehoming.drop();
		const cat = this._editor.adopt();
		if (cat) this.open(cat.id);
	}

	open(id: string): void {
		if (id === this._openCat || !this._editor.get(id)) return;
		if (this._openCat) this._leavePage();
		this._openCat = id;
		this._changed();
	}

	back(): void {
		if (!this._openCat) return;
		this._leavePage();
		this._changed();
	}

	/**
	 * Let a cat go. The next one in the list then moves up under the pointer, so
	 * it must not go with the same double click: undo brings back only one.
	 */
	rehome(id: string): void {
		if (!this._editor.canRehome) return;
		const now = this._now();
		const since = now - this._rehomedAt;
		// Less than nothing when the clock was set back.
		if (since >= 0 && since < DOUBLE_CLICK_MS) return;
		this.back();
		if (this._rehoming.rehome(id)) this._rehomedAt = now;
	}

	undo(): void {
		this._rehoming.undo();
	}

	// -- the window -----------------------------------------------------------

	/**
	 * Where the window has to be, across all screens. Null when there is no place
	 * for it: then it must not open, and has to close if it is.
	 */
	get place(): Rect | null {
		const choice = this._choice;
		if (!choice) return null;
		if (this._isOpen && choice.screen.name !== this._screen) return null;
		return popupPlace(choice);
	}

	/** Told on every tick where the panel is. */
	see(choice: Choice | null): void {
		this._choice = choice;
	}

	/** It came up. */
	opened(): void {
		this._isOpen = true;
		this._screen = this._choice?.screen.name ?? null;
		this._dress();
		// Also for what changed by itself, like the season.
		this._changed();
	}

	/** It went away, however that came about. The page stays open behind it. */
	closed(): void {
		this.release();
		if (!this._isOpen) return;
		this._isOpen = false;
		if (this._openCat) this._editor.endName(this._openCat);
		// What is whole is kept for the next time.
		this._sprites.wear(
			this._looks().filter(({ key }) => this._sprites.isWhole(key)),
		);
		this._queue.dropLater();
	}

	/** A preview's picture, or "" while there is none: then keep the last one. */
	frame(look: string, index: number): string {
		const frames = this._sprites.frames(look, this._animation);
		return frames[index % frames.length] ?? "";
	}

	/** Whether any preview is still being made. */
	get dressing(): boolean {
		return this._sprites.dressing;
	}

	destroy(): void {
		this.closed();
		this._sprites.destroy();
	}

	// -- inside ---------------------------------------------------------------

	private _leavePage(): void {
		this._openCat = null;
		this._editor.leavePage();
	}

	private _season(): Season | null {
		return currentSeason(this._store.settings.season, new Date(this._now()));
	}

	/** What each cat in the list has on, hats included. */
	private _looks(): Look[] {
		const { settings } = this._store;
		const season = this._season();
		return this._editor.cats.map((cat) =>
			resolveCatLook(cat, settings, season),
		);
	}

	/** Make the previews, if there is anybody to see them. */
	private _dress(): void {
		if (this._isOpen) this._sprites.wear(this._looks());
	}

	private _changed(): void {
		this._revision++;
		this.onChange();
	}
}
