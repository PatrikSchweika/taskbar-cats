/**
 * "Your cats": the list at the top of the settings, where cats move in and out
 * and each one opens its own page.
 */
import Adw from "gi://Adw";
import type Gio from "gi://Gio";
import Gtk from "gi://Gtk";

import { CatEditor } from "../../core/catEditor.js";
import { CATS_KEY } from "../../core/cats.js";
import { describeCat } from "../../core/catText.js";
import {
	BOOL_SETTINGS,
	CHOICE_SETTINGS,
	normalizeChoice,
} from "../../core/config.js";
import { resolveCatLook } from "../../core/looks.js";
import { currentSeason } from "../../core/season.js";
import {
	CatPage,
	type Hats,
	LAST_CAT,
	type MakePreview,
	withTooltip,
} from "./catPage.js";
import { loadCats, saveCats } from "./cats.js";
import type { SpritePreview } from "./preview.js";

const FULL_HOUSE = "Eight cats is a full house.";
/** Seconds the chance to undo a rehoming lasts. */
const UNDO_SECONDS = 8;

interface CatRow {
	id: string;
	row: Adw.ActionRow;
	preview: SpritePreview | null;
	rehome: Gtk.Button;
	rehomeBox: Gtk.Box;
}

export class CatList {
	readonly group: Adw.PreferencesGroup;
	private readonly _window: Adw.PreferencesWindow;
	private readonly _settings: Gio.Settings;
	private readonly _makePreview: MakePreview;
	private readonly _editor: CatEditor;
	private readonly _adopt: Gtk.Button;
	private readonly _adoptBox: Gtk.Box;
	private _rows: CatRow[] = [];
	/** The page that is open, if any. */
	private _page: CatPage | null = null;
	/** The message that still offers Undo. */
	private _toast: Adw.Toast | null = null;

	constructor(
		window: Adw.PreferencesWindow,
		settings: Gio.Settings,
		makePreview: MakePreview,
	) {
		this._window = window;
		this._settings = settings;
		this._makePreview = makePreview;
		this._editor = new CatEditor(loadCats(settings), (cats) =>
			saveCats(settings, cats),
		);

		this._adopt = new Gtk.Button({
			child: new Adw.ButtonContent({
				icon_name: "list-add-symbolic",
				label: "Adopt",
			}),
			css_classes: ["flat"],
		});
		this._adopt.connect("clicked", () => this._adoptCat());
		this._adoptBox = withTooltip(this._adopt);
		this.group = new Adw.PreferencesGroup({
			title: "Your cats",
			header_suffix: this._adoptBox,
		});
		this._sync();

		settings.connect(`changed::${CATS_KEY}`, () => {
			this._editor.load(loadCats(settings));
			this._sync();
		});
		for (const { key } of [
			CHOICE_SETTINGS.season,
			BOOL_SETTINGS.christmasHats,
			BOOL_SETTINGS.newYearHats,
		])
			settings.connect(`changed::${key}`, () => this._sync());
	}

	// -- what the user does ---------------------------------------------------

	private _adoptCat(): void {
		this._leavePage();
		this._dropToast();
		const cat = this._editor.adopt();
		if (cat) this._open(cat.id);
	}

	private _open(id: string): void {
		this._leavePage();
		const page = new CatPage({
			editor: this._editor,
			id,
			makePreview: this._makePreview,
			hats: () => this._hats(),
			onRehome: () => this._rehome(id),
		});
		this._page = page;
		// Comes after the page has slid away, by when another may be open.
		page.page.connect("hidden", () => {
			if (this._page === page) this._leavePage();
		});
		this._window.push_subpage(page.page);
	}

	private _rehome(id: string): void {
		if (!this._editor.canRehome) return;
		if (this._page) this._closePage();
		this._dropToast();
		const cat = this._editor.rehome(id);
		if (!cat) return;

		const toast = new Adw.Toast({
			use_markup: false,
			title: `${cat.name} found a new home.`,
			button_label: "Undo",
			timeout: UNDO_SECONDS,
		});
		toast.connect("button-clicked", () => {
			if (this._toast !== toast) return;
			this._toast = null;
			this._editor.undo();
		});
		toast.connect("dismissed", () => {
			if (this._toast !== toast) return;
			this._toast = null;
			this._editor.forgetRehomed();
		});
		this._toast = toast;
		this._window.add_toast(toast);
	}

	/** The page is gone, or about to be. */
	private _leavePage(): void {
		if (!this._page) return;
		this._page = null;
		this._editor.leavePage();
	}

	private _closePage(): void {
		this._leavePage();
		this._window.pop_subpage();
	}

	private _dropToast(): void {
		const toast = this._toast;
		this._toast = null;
		toast?.dismiss();
	}

	// -- what the user sees ---------------------------------------------------

	private _hats(): Hats {
		const { key } = CHOICE_SETTINGS.season;
		const choice = normalizeChoice(
			this._settings.get_string(key),
			CHOICE_SETTINGS.season,
		);
		return {
			settings: {
				christmasHats: this._settings.get_boolean(
					BOOL_SETTINGS.christmasHats.key,
				),
				newYearHats: this._settings.get_boolean(BOOL_SETTINGS.newYearHats.key),
			},
			season: currentSeason(choice, new Date()),
		};
	}

	private _sync(): void {
		const { cats, canAdopt, canRehome } = this._editor;
		if (
			cats.length !== this._rows.length ||
			cats.some((cat, i) => cat.id !== this._rows[i]?.id)
		) {
			for (const { row } of this._rows) this.group.remove(row);
			this._rows = cats.map((cat) => this._makeRow(cat.id));
			for (const { row } of this._rows) this.group.add(row);
		}

		const { settings, season } = this._hats();
		cats.forEach((cat, i) => {
			const shown = this._rows[i];
			if (!shown) return;
			shown.row.title = cat.name;
			shown.row.subtitle = describeCat(cat);
			shown.preview?.setLook(resolveCatLook(cat, settings, season));
			shown.rehome.sensitive = canRehome;
			shown.rehomeBox.tooltip_text = canRehome
				? `Rehome ${cat.name}`
				: LAST_CAT;
			shown.rehome.update_property(
				[Gtk.AccessibleProperty.LABEL],
				[`Rehome ${cat.name}`],
			);
		});
		this._adopt.sensitive = canAdopt;
		this._adoptBox.tooltip_text = canAdopt ? null : FULL_HOUSE;

		if (!this._page) return;
		if (this._editor.get(this._page.id)) this._page.refresh();
		else this._closePage();
	}

	private _makeRow(id: string): CatRow {
		const row = new Adw.ActionRow({ use_markup: false, activatable: true });
		const preview = this._makePreview(48);
		if (preview) row.add_prefix(preview.widget);
		const rehome = new Gtk.Button({
			icon_name: "user-trash-symbolic",
			css_classes: ["flat"],
		});
		rehome.connect("clicked", () => this._rehome(id));
		const rehomeBox = withTooltip(rehome);
		row.add_suffix(rehomeBox);
		row.add_suffix(new Gtk.Image({ icon_name: "go-next-symbolic" }));
		row.connect("activated", () => this._open(id));
		return { id, row, preview, rehome, rehomeBox };
	}
}
