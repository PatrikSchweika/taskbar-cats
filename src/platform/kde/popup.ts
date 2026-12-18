/**
 * What the settings popup shows, and what happens when something in it is used.
 *
 * SettingsPopup.qml draws this and passes clicks on. It reads everything again
 * whenever {@link PopupModel.revision} goes up. The rules about cats are those
 * of the Windows window, from src/core/.
 */
import { CatEditor } from "../../core/catEditor.js";
import { describeCat } from "../../core/catText.js";
import type { Coat } from "../../core/coat.js";
import { type Look, resolveCatLook } from "../../core/looks.js";
import { Rehoming } from "../../core/rehoming.js";
import { currentSeason, type Season } from "../../core/season.js";
import { previewAnimation } from "../../core/sprites.js";
import type { Rect } from "../../core/types.js";
import type { App, Host } from "./app.js";
import { CatEdits } from "./catEdits.js";
import type { Choice } from "./desktop.js";
import {
	type CatPageValues,
	type ColourPart,
	furLooks,
	pageOf,
	type SizeChoice,
} from "./page.js";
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

type Arranges = Pick<App, "arranging" | "setArranging">;

export class PopupModel {
	/** Called whenever {@link revision} has gone up. */
	onChange: () => void = () => {};
	/** For what needs no more than it has. The rest is below. */
	readonly editor: CatEditor;

	private readonly _app: Arranges;
	private readonly _store: SettingsStore;
	private readonly _now: () => number;
	private readonly _queue: WorkQueue;
	private readonly _edits: CatEdits;
	private readonly _rehoming: Rehoming;
	/** Apart from the panel's, as these need one animation and not all. */
	private readonly _sprites: Sprites;
	/** The furs to pick from. One picture of each is enough, as they sit still. */
	private readonly _stills: Sprites;
	private readonly _animation: string;
	/** The furs on the page that was open last. */
	private _furs: Look[] = [];
	private _revision = 0;
	private _sections: Section[] = [];
	/** When a cat was last rehomed. */
	private _rehomedAt = Number.NEGATIVE_INFINITY;
	private _isOpen = false;
	private _choice: Choice | null = null;
	/** The name of the screen it was opened on. */
	private _screen: string | null = null;

	/** @param queue the one the cats on the panel are dressed with. */
	constructor(
		app: Pick<App, "store"> & Arranges,
		host: Host,
		queue: WorkQueue,
	) {
		this._app = app;
		this._store = app.store;
		this._now = host.now;
		this._queue = queue;
		const { name, count } = previewAnimation(host.art.manifest);
		this._animation = name;
		const previews = (frames: number) =>
			new Sprites(
				{
					manifest: {
						...host.art.manifest,
						animations: { [name]: frames },
						props: {},
					},
					svgs: host.art.svgs,
				},
				(job) => queue.add(job, true),
				(error) => host.log(`cannot dress a cat in the settings: ${error}`),
			);
		this._sprites = previews(count);
		this._stills = previews(Math.min(1, count));
		this.editor = new CatEditor(this._store.settings.cats, (cats) => {
			this._store.update({ cats });
		});
		this._edits = new CatEdits(this.editor, this._store);
		this._rehoming = new Rehoming(this.editor, host.after, () =>
			this._changed(),
		);
		this._store.onChange(({ cats }) => {
			this.editor.load(cats);
			if (this.openCat && !this._edits.cat) this._edits.leave();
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

	// -- arranging ------------------------------------------------------------

	get arranging(): boolean {
		return this._app.arranging;
	}

	/**
	 * Start dragging the furniture about on the panel. The popup is in the way of
	 * that and has to close. @returns false when there is nothing to drag it on.
	 */
	arrange(): boolean {
		this._app.setArranging(true);
		return this.arranging;
	}

	/** Told when it starts or ends, however that came about. */
	arrangingChanged(): void {
		this._changed();
	}

	// -- the cats -------------------------------------------------------------

	get cats(): CatRow[] {
		const looks = this._looks();
		return this.editor.cats.map((cat, i) => ({
			id: cat.id,
			name: cat.name,
			about: describeCat(cat),
			look: looks[i]?.key ?? "",
		}));
	}

	get canAdopt(): boolean {
		return this.editor.canAdopt;
	}

	get canRehome(): boolean {
		return this.editor.canRehome;
	}

	/** Who just left. As long as it says so, {@link undo} works. */
	get notice(): string | null {
		return this._rehoming.message;
	}

	/** The cat whose page is open, instead of the list and the settings. */
	get openCat(): string | null {
		return this._edits.openCat;
	}

	/** Take in a new cat, and show who it is. */
	adopt(): void {
		this.back();
		this._rehoming.drop();
		const cat = this.editor.adopt();
		if (cat) this.open(cat.id);
	}

	open(id: string): void {
		if (id === this.openCat || !this.editor.get(id)) return;
		if (this.openCat) this._edits.leave();
		this._edits.open(id);
		this._changed();
	}

	back(): void {
		if (!this.openCat) return;
		this._edits.leave();
		this._changed();
	}

	/**
	 * Let a cat go. The next one in the list then moves up under the pointer, so
	 * it must not go with the same double click: undo brings back only one.
	 */
	rehome(id: string): void {
		if (!this.editor.canRehome) return;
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

	// -- a cat's own page -----------------------------------------------------

	/** The page of {@link openCat}. Null while the list is there instead. */
	get page(): CatPageValues | null {
		const { cat } = this._edits;
		if (!cat) return null;
		return pageOf(
			cat,
			this._store.settings,
			this._season(),
			this._edits.accessoryColour,
			this.editor.canUndoRoll(cat.id),
		);
	}

	pickFur(fur: string): void {
		this._edits.pickFur(fur);
	}

	setCoat(patch: Partial<Coat>): void {
		this._edits.setCoat(patch);
	}

	/**
	 * @param name "" to take it off.
	 * @param colour the one it had last, unless another is picked.
	 */
	setAccessory(name: string, colour?: string): void {
		this._edits.setAccessory(name, colour);
	}

	/** @param size in pixels, or one of the names. */
	setSize(size: SizeChoice | number): void {
		this._edits.setSize(size);
	}

	/**
	 * A colour the slider passes over, or what is in the field so far. Nobody
	 * wears it until {@link takeColour}, as each one would have to be composed.
	 */
	pickColour(part: ColourPart, colour: string): void {
		this._edits.pickColour(part, colour);
	}

	/** The slider was let go or the field left. What is no colour is forgotten. */
	takeColour(): void {
		this._edits.takeColour();
	}

	/** The field with the name got the focus. */
	beginName(): void {
		this._edits.beginName();
	}

	/** It changed. As with a slider, this counts at once and is stored later. */
	typeName(text: string): void {
		this._edits.typeName(text);
	}

	/** It lost the focus. What the cat is called now is what it should show. */
	endName(): void {
		this._edits.endName();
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

	/**
	 * It comes up, for which `show` does what only QML can. If that fails it counts
	 * as closed, or it could never open again once the panel is on another screen.
	 */
	opened(show: () => void = () => {}): void {
		let shown = false;
		try {
			this._isOpen = true;
			this._screen = this._choice?.screen.name ?? null;
			// Also for what changed by itself, like the season.
			this._changed();
			show();
			shown = true;
		} finally {
			if (!shown) this.closed();
		}
	}

	/** It went away, however that came about. The page stays open behind it. */
	closed(): void {
		const wasOpen = this._isOpen;
		// First, so that nothing is dressed for it any more.
		this._isOpen = false;
		this._edits.end();
		if (!wasOpen) return;
		// What is whole is kept for the next time.
		this._sprites.wear(this._whole());
		this._stills.wear(this._wholeFurs());
		this._queue.dropLater();
	}

	/** A preview's picture, or "" while there is none: then keep the last one. */
	frame(look: string, index: number): string {
		const frames = this._sprites.frames(look, this._animation);
		return frames[index % frames.length] ?? "";
	}

	/** A fur's picture, or "" while there is none. */
	still(look: string): string {
		return this._stills.frames(look, this._animation)[0] ?? "";
	}

	/** Whether any preview is still being made. */
	get dressing(): boolean {
		return this._sprites.dressing || this._stills.dressing;
	}

	destroy(): void {
		// What draws this is on its way out too.
		this.onChange = () => {};
		this.closed();
		this._sprites.destroy();
		this._stills.destroy();
	}

	// -- inside ---------------------------------------------------------------

	private _season(): Season | null {
		return currentSeason(this._store.settings.season, new Date(this._now()));
	}

	/** What each cat in the list has on, hats included. */
	private _looks(): Look[] {
		const { settings } = this._store;
		const season = this._season();
		return this.editor.cats.map((cat) => resolveCatLook(cat, settings, season));
	}

	/** Those of the list, and of the open page, that have their pictures. */
	private _whole(): Look[] {
		return this._looks().filter(({ key }) => this._sprites.isWhole(key));
	}

	private _wholeFurs(): Look[] {
		return this._furs.filter(({ key }) => this._stills.isWhole(key));
	}

	/**
	 * Make the previews, if there is anybody to see them. Of those behind the page
	 * or the list that is open, only what is there already is kept.
	 */
	private _dress(): void {
		if (!this._isOpen) return;
		const { cat } = this._edits;
		const looks = this._looks();
		if (!cat) {
			this._sprites.wear(looks);
			this._stills.wear(this._wholeFurs());
			return;
		}
		const own = looks.filter((_, i) => this.editor.cats[i]?.id === cat.id);
		this._sprites.wear([...own, ...this._whole()]);
		this._furs = furLooks(cat).map(({ look }) => look);
		this._stills.wear(this._furs);
	}

	private _changed(): void {
		this._edits.changed();
		this._dress();
		this._revision++;
		this.onChange();
	}
}
