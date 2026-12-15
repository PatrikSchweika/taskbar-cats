/**
 * "Your cats": the list at the top of the settings window, where cats move in
 * and out and each one opens its own page.
 */
import { CatEditor } from "../../../core/catEditor.js";
import type { CatRecord } from "../../../core/cats.js";
import { describeCat } from "../../../core/catText.js";
import type { Settings } from "../../../core/config.js";
import { type Look, resolveCatLook } from "../../../core/looks.js";
import { currentSeason } from "../../../core/season.js";
import { CatPage, type Hats, LAST_CAT, type MakePreview } from "./catPage.js";
import { element } from "./dom.js";
import { Echoes } from "./echoes.js";
import type { SpritePreview } from "./preview.js";

const FULL_HOUSE = "Eight cats is a full house.";
/** How long the chance to undo a rehoming lasts. */
const UNDO_MS = 8000;

interface CatListOptions {
	settings: Settings;
	/** Everything but the open page, which takes its place. */
	home: HTMLElement;
	/** Where the open page goes. */
	stage: HTMLElement;
	/** Where the message with Undo goes: a live region, so it is read out. */
	notice: HTMLElement;
	makePreview: MakePreview;
	/** Have the sprites ready for these looks, and for no others. */
	wear: (looks: readonly Look[]) => void;
	save: (cats: CatRecord[]) => void;
}

interface CatRow {
	id: string;
	element: HTMLElement;
	open: HTMLButtonElement;
	preview: SpritePreview;
	name: HTMLElement;
	about: HTMLElement;
	rehome: HTMLButtonElement;
	rehomeBox: HTMLElement;
}

export class CatList {
	readonly element = element("section", "group cats");
	private readonly _options: CatListOptions;
	private readonly _editor: CatEditor;
	private readonly _echoes: Echoes<readonly CatRecord[]>;
	private readonly _adopt = element("button", undefined, "+ Adopt");
	private readonly _adoptBox = element("span");
	private readonly _list = element("div", "list");
	private _settings: Settings;
	private _rows: CatRow[] = [];
	/** The page that is open, if any. */
	private _page: CatPage | null = null;
	/** How far down the list was when the page opened. */
	private _scroll = 0;
	private _undoTimer: ReturnType<typeof setTimeout> | null = null;

	constructor(options: CatListOptions) {
		this._options = options;
		this._settings = options.settings;
		this._echoes = new Echoes(options.settings.cats);
		this._editor = new CatEditor(options.settings.cats, (cats) => {
			this._echoes.sent(cats);
			options.save(cats);
			this._render();
		});

		this._adopt.addEventListener("click", () => this._adoptCat());
		this._adoptBox.appendChild(this._adopt);
		const heading = element("div", "group-heading");
		heading.append(element("h2", undefined, "Your cats"), this._adoptBox);
		this.element.append(heading, this._list);
		this._render();
	}

	/** The settings changed, here or elsewhere. */
	load(settings: Settings): void {
		this._settings = settings;
		if (!this._echoes.isOld(settings.cats)) this._editor.load(settings.cats);
		this._render();
	}

	// -- what the user does ---------------------------------------------------

	private _adoptCat(): void {
		this._dropNotice();
		const cat = this._editor.adopt();
		if (cat) this._open(cat.id);
	}

	private _open(id: string): void {
		const { home, stage, makePreview } = this._options;
		this._scroll = window.scrollY;
		this._page = new CatPage({
			editor: this._editor,
			id,
			makePreview,
			hats: () => this._hats(),
			onBack: () => this._closePage(),
			onRehome: () => this._rehome(id),
		});
		stage.appendChild(this._page.element);
		home.hidden = true;
		window.scrollTo(0, 0);
		this._page.focus();
		this._render();
	}

	private _closePage(): void {
		const page = this._page;
		if (!page) return;
		this._page = null;
		this._editor.leavePage();
		page.destroy();
		this._options.home.hidden = false;
		window.scrollTo(0, this._scroll);
		this._rows
			.find((shown) => shown.id === page.id)
			?.open.focus({ preventScroll: true });
		this._render();
	}

	private _rehome(id: string): void {
		if (!this._editor.canRehome) return;
		this._closePage();
		this._dropNotice();
		const cat = this._editor.rehome(id);
		if (!cat) return;

		const undo = element("button", undefined, "Undo");
		undo.addEventListener("click", () => {
			this._dropNotice();
			this._editor.undo();
		});
		const bar = element("div", "bar");
		bar.append(
			element("span", undefined, `${cat.name} found a new home.`),
			undo,
		);
		this._options.notice.replaceChildren(bar);
		this._undoTimer = setTimeout(() => {
			this._dropNotice();
			this._editor.forgetRehomed();
		}, UNDO_MS);
	}

	private _dropNotice(): void {
		if (this._undoTimer) clearTimeout(this._undoTimer);
		this._undoTimer = null;
		this._options.notice.replaceChildren();
	}

	// -- what the user sees ---------------------------------------------------

	private _hats(): Hats {
		return {
			settings: this._settings,
			season: currentSeason(this._settings.season, new Date()),
		};
	}

	private _render(): void {
		const { cats, canAdopt, canRehome } = this._editor;
		if (
			cats.length !== this._rows.length ||
			cats.some((cat, i) => cat.id !== this._rows[i]?.id)
		) {
			for (const { preview } of this._rows) preview.destroy();
			this._rows = cats.map((cat) => this._makeRow(cat.id));
			this._list.replaceChildren(...this._rows.map((shown) => shown.element));
		}
		this._adopt.disabled = !canAdopt;
		this._adoptBox.title = canAdopt ? "" : FULL_HOUSE;

		if (this._page && !this._editor.get(this._page.id)) {
			this._closePage();
			return;
		}
		this._page?.refresh();

		const { settings, season } = this._hats();
		const looks = cats.map((cat) => resolveCatLook(cat, settings, season));
		// All at once: whatever is left out here is dropped.
		this._options.wear([...looks, ...(this._page?.looks ?? [])]);
		cats.forEach((cat, i) => {
			const shown = this._rows[i];
			if (!shown) return;
			shown.name.textContent = cat.name;
			shown.about.textContent = describeCat(cat);
			shown.preview.setLook(looks[i]?.key ?? "");
			shown.rehome.disabled = !canRehome;
			shown.rehome.setAttribute("aria-label", `Rehome ${cat.name}`);
			shown.rehomeBox.title = canRehome ? `Rehome ${cat.name}` : LAST_CAT;
		});
		this._page?.dress();
	}

	private _makeRow(id: string): CatRow {
		const wrapper = element("div", "cat");
		const open = element("button", "open");
		const preview = this._options.makePreview(48);
		const text = element("span", "text");
		const name = element("span", "title");
		const about = element("span", "hint");
		text.append(name, about);
		const arrow = element("span", "arrow", "›");
		arrow.setAttribute("aria-hidden", "true");
		open.append(preview.element, text, arrow);
		open.addEventListener("click", () => this._open(id));

		const rehome = element("button", "rehome", "✕");
		rehome.addEventListener("click", () => this._rehome(id));
		const rehomeBox = element("span");
		rehomeBox.appendChild(rehome);
		wrapper.append(open, rehomeBox);
		return {
			id,
			element: wrapper,
			open,
			preview,
			name,
			about,
			rehome,
			rehomeBox,
		};
	}
}
