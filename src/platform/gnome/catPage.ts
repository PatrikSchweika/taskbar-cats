/**
 * One cat's own page in the settings: a large preview, and everything that can
 * be changed about it.
 *
 * The page keeps no state of its own. Widgets hand the user's changes to the
 * {@link CatEditor}, and {@link CatPage.refresh} shows what is stored.
 */
import Adw from "gi://Adw";
import Gtk from "gi://Gtk";
import Pango from "gi://Pango";

import type { CatEditor } from "../../core/catEditor.js";
import {
	CAT_SIZE_MAX,
	CAT_SIZE_MIN,
	type CatRecord,
	customSize,
} from "../../core/cats.js";
import {
	ACCESSORY_LABELS,
	FUR_LABELS,
	SIZE_LABELS,
	TAIL_LABELS,
	TEMPERAMENT_LABELS,
	TEMPERAMENT_LINES,
} from "../../core/catText.js";
import {
	CUSTOM_PALETTE,
	DEFAULT_ACCESSORY_COLOUR,
	FURS,
	formatCoat,
	TAILS,
} from "../../core/coat.js";
import type { Settings } from "../../core/config.js";
import {
	ACCESSORIES,
	formatAccessory,
	parseAccessory,
	resolveCatLook,
	startingCoat,
} from "../../core/looks.js";
import type { Season } from "../../core/season.js";
import { TEMPERAMENTS } from "../../core/temperament.js";
import { CoatRows, ColourButton } from "./coatRows.js";
import type { SpritePreview } from "./preview.js";

/** Null when the sprites cannot be read. A still one does not move. */
export type MakePreview = (
	size: number,
	still?: boolean,
) => SpritePreview | null;

/** What every cat wears on top of its own things right now. */
export interface Hats {
	settings: Pick<Settings, "christmasHats" | "newYearHats">;
	season: Season | null;
}

interface CatPageOptions {
	editor: CatEditor;
	id: string;
	makePreview: MakePreview;
	hats: () => Hats;
	onRehome: () => void;
}

const NO_HATS = { christmasHats: false, newYearHats: false };
const TAIL_CHOICES = ["", ...TAILS];
const ACCESSORY_CHOICES = ["", ...ACCESSORIES];
const SIZE_CHOICES = ["small", "normal", "large", "custom"] as const;

/**
 * Give a button a tooltip that also shows while the button is disabled, which
 * its own would not.
 */
export function withTooltip(button: Gtk.Button): Gtk.Box {
	const box = new Gtk.Box({ valign: Gtk.Align.CENTER });
	box.append(button);
	return box;
}

export const LAST_CAT = "Your last cat can't be rehomed.";

export class CatPage {
	readonly page: Adw.NavigationPage;
	private readonly _id: string;
	private readonly _editor: CatEditor;
	private readonly _hats: () => Hats;
	private readonly _preview: SpritePreview | null;
	private readonly _undo: Gtk.Button;
	private readonly _name: Adw.EntryRow;
	private readonly _temperament: Adw.ComboRow;
	private readonly _furs = new Map<
		string,
		{ button: Gtk.ToggleButton; preview: SpritePreview | null }
	>();
	private readonly _coat: CoatRows;
	private readonly _coatGroup: Adw.PreferencesGroup;
	private readonly _tail: Adw.ComboRow;
	private readonly _accessory: Adw.ComboRow;
	private readonly _colour: ColourButton;
	private readonly _colourRow: Adw.ActionRow;
	private readonly _size: Adw.ComboRow;
	private readonly _pixels: Adw.SpinRow;
	private readonly _rehome: Gtk.Button;
	private readonly _rehomeLabel: Gtk.Label;
	private readonly _rehomeBox: Gtk.Box;
	/** The name is being typed, so the field is the user's. */
	private _typing = false;
	/** Widgets are being set to what is stored, which is not a change. */
	private _syncing = false;

	constructor({ editor, id, makePreview, hats, onRehome }: CatPageOptions) {
		this._editor = editor;
		this._id = id;
		this._hats = hats;
		const cat = editor.get(id);
		if (!cat) throw new Error(`no cat ${id}`);

		const content = new Adw.PreferencesPage();

		// -- preview --------------------------------------------------------
		const top = new Adw.PreferencesGroup();
		this._preview = makePreview(128);
		if (this._preview) {
			this._preview.widget.halign = Gtk.Align.CENTER;
			top.add(this._preview.widget);
		}
		const surprise = new Gtk.Button({
			label: "Surprise me",
			tooltip_text: "Try on random looks",
			css_classes: ["pill"],
		});
		surprise.connect("clicked", () => editor.surprise(id));
		// Always there, so that Surprise me stays put under the pointer.
		this._undo = new Gtk.Button({ label: "Undo", css_classes: ["pill"] });
		this._undo.connect("clicked", () => editor.undoRoll(id));
		const rolls = new Gtk.Box({
			halign: Gtk.Align.CENTER,
			margin_top: 12,
			spacing: 12,
		});
		rolls.append(surprise);
		rolls.append(this._undo);
		top.add(rolls);
		content.add(top);

		// -- who it is ------------------------------------------------------
		const naming = new Adw.PreferencesGroup();
		this._name = new Adw.EntryRow({ title: "Name", text: cat.name });
		this._name.connect("changed", () => {
			if (!this._syncing) editor.typeName(id, this._name.text ?? "");
		});
		const focus = new Gtk.EventControllerFocus();
		focus.connect("enter", () => {
			this._typing = true;
			editor.beginName(id);
		});
		focus.connect("leave", () => {
			if (!this._typing) return;
			this._typing = false;
			const name = editor.endName(id);
			this._quietly(() => {
				if (this._name.text !== name) this._name.text = name;
			});
		});
		// The text alone: the button beside it is not part of typing.
		const text = this._name.get_delegate() as unknown as Gtk.Widget | null;
		(text ?? this._name).add_controller(focus);
		const random = new Gtk.Button({
			icon_name: "media-playlist-shuffle-symbolic",
			tooltip_text: "Random name",
			valign: Gtk.Align.CENTER,
			css_classes: ["flat"],
		});
		random.connect("clicked", () => editor.randomName(id));
		this._name.add_suffix(random);
		naming.add(this._name);
		this._temperament = this._choice(
			"Temperament",
			TEMPERAMENTS,
			TEMPERAMENT_LABELS,
			(picked) => {
				const temperament = TEMPERAMENTS.find((t) => t === picked);
				if (temperament) editor.update(id, { temperament });
			},
		);
		naming.add(this._temperament);
		content.add(naming);

		// -- fur ------------------------------------------------------------
		const furs = new Adw.PreferencesGroup({ title: "Fur" });
		furs.add(this._furPicker(makePreview));
		content.add(furs);
		this._coatGroup = new Adw.PreferencesGroup();
		this._coat = new CoatRows(startingCoat(cat), () =>
			editor.update(id, { coat: formatCoat(this._coat.coat) }),
		);
		for (const row of this._coat.rows) this._coatGroup.add(row);
		content.add(this._coatGroup);

		// -- the rest of its looks ------------------------------------------
		const looks = new Adw.PreferencesGroup();
		content.add(looks);
		this._tail = this._choice("Tail", TAIL_CHOICES, TAIL_LABELS, (tail) =>
			editor.update(id, { tail }),
		);
		looks.add(this._tail);
		this._accessory = this._choice(
			"Accessory",
			ACCESSORY_CHOICES,
			ACCESSORY_LABELS,
			() => this._wear(),
		);
		looks.add(this._accessory);
		this._colour = new ColourButton(
			"Accessory colour",
			DEFAULT_ACCESSORY_COLOUR,
			() => {
				if (!this._syncing) this._wear();
			},
		);
		this._colourRow = new Adw.ActionRow({
			title: "Accessory colour",
			activatable_widget: this._colour.widget,
		});
		this._colourRow.add_suffix(this._colour.widget);
		looks.add(this._colourRow);
		this._size = this._choice("Size", SIZE_CHOICES, SIZE_LABELS, (size) => {
			const cat = editor.get(id);
			const named = SIZE_CHOICES.find((choice) => choice === size);
			if (!cat || !named) return;
			editor.update(id, {
				size: named === "custom" ? customSize(cat.size) : named,
			});
		});
		this._size.subtitle = "Next to the dock’s icons.";
		looks.add(this._size);
		this._pixels = new Adw.SpinRow({
			title: "Custom size",
			subtitle: "In pixels.",
			adjustment: new Gtk.Adjustment({
				lower: CAT_SIZE_MIN,
				upper: CAT_SIZE_MAX,
				step_increment: 1,
				page_increment: 10,
			}),
		});
		this._pixels.connect("notify::value", () => {
			if (!this._syncing)
				editor.update(id, { size: Math.round(this._pixels.value) });
		});
		looks.add(this._pixels);

		// -- goodbye --------------------------------------------------------
		const leaving = new Adw.PreferencesGroup();
		this._rehomeLabel = new Gtk.Label({ ellipsize: Pango.EllipsizeMode.END });
		this._rehome = new Gtk.Button({
			child: this._rehomeLabel,
			css_classes: ["pill", "destructive-action"],
		});
		this._rehome.connect("clicked", onRehome);
		this._rehomeBox = withTooltip(this._rehome);
		this._rehomeBox.halign = Gtk.Align.CENTER;
		leaving.add(this._rehomeBox);
		content.add(leaving);

		const view = new Adw.ToolbarView({ content });
		view.add_top_bar(new Adw.HeaderBar());
		this.page = new Adw.NavigationPage({ title: cat.name, child: view });
		this.refresh();
	}

	get id(): string {
		return this._id;
	}

	/** Show the cat as it is stored now. */
	refresh(): void {
		const cat = this._editor.get(this._id);
		if (cat) this._quietly(() => this._show(cat));
	}

	private _quietly(change: () => void): void {
		const before = this._syncing;
		this._syncing = true;
		change();
		this._syncing = before;
	}

	private _show(cat: CatRecord): void {
		this.page.title = cat.name;
		const { settings, season } = this._hats();
		this._preview?.setLook(resolveCatLook(cat, settings, season));
		this._undo.sensitive = this._editor.canUndoRoll(this._id);
		if (!this._typing && this._name.text !== cat.name)
			this._name.text = cat.name;
		this._temperament.selected = TEMPERAMENTS.indexOf(cat.temperament);
		this._temperament.subtitle = TEMPERAMENT_LINES[cat.temperament];

		const own = { fur: CUSTOM_PALETTE, coat: formatCoat(startingCoat(cat)) };
		for (const [fur, { button, preview }] of this._furs) {
			button.active = fur === cat.fur;
			const worn = fur === CUSTOM_PALETTE ? own : { fur, coat: "" };
			preview?.setLook(
				resolveCatLook({ ...worn, tail: "", accessory: "" }, NO_HATS, null),
			);
		}
		this._coatGroup.visible = cat.fur === CUSTOM_PALETTE;
		if (formatCoat(this._coat.coat) !== own.coat)
			this._coat.coat = startingCoat(cat);

		this._tail.selected = Math.max(0, TAIL_CHOICES.indexOf(cat.tail));
		const accessory = parseAccessory(cat.accessory);
		this._accessory.selected = ACCESSORY_CHOICES.indexOf(accessory?.name ?? "");
		this._colourRow.visible = accessory !== null;
		if (accessory && accessory.colour !== this._colour.colour)
			this._colour.colour = accessory.colour;

		const custom = typeof cat.size === "number";
		this._size.selected = SIZE_CHOICES.indexOf(
			typeof cat.size === "number" ? "custom" : cat.size,
		);
		this._pixels.visible = custom;
		this._pixels.value = customSize(cat.size);

		this._rehomeLabel.label = `Rehome ${cat.name}`;
		this._rehome.sensitive = this._editor.canRehome;
		this._rehomeBox.tooltip_text = this._editor.canRehome ? null : LAST_CAT;
	}

	/** Put on the accessory that is picked, in the colour that is picked. */
	private _wear(): void {
		const name = ACCESSORIES[this._accessory.selected - 1];
		this._editor.update(this._id, {
			accessory: name
				? formatAccessory({ name, colour: this._colour.colour })
				: "",
		});
	}

	private _choice(
		title: string,
		choices: readonly string[],
		labels: Readonly<Record<string, string>>,
		onPick: (choice: string) => void,
	): Adw.ComboRow {
		const row = new Adw.ComboRow({
			title,
			model: Gtk.StringList.new(choices.map((c) => labels[c] ?? c)),
		});
		row.connect("notify::selected", () => {
			if (!this._syncing) onPick(choices[row.selected] ?? "");
		});
		return row;
	}

	/** One of a row of buttons of which exactly one is down. */
	private _toggle(
		button: Gtk.ToggleButton,
		group: Gtk.ToggleButton | undefined,
		onPick: () => void,
	): void {
		if (group) button.set_group(group);
		button.connect("toggled", () => {
			if (button.active && !this._syncing) onPick();
		});
	}

	private _furPicker(makePreview: MakePreview): Gtk.FlowBox {
		const box = new Gtk.FlowBox({
			selection_mode: Gtk.SelectionMode.NONE,
			homogeneous: true,
			min_children_per_line: 2,
			max_children_per_line: 4,
			row_spacing: 6,
			column_spacing: 6,
		});
		let group: Gtk.ToggleButton | undefined;
		for (const fur of [...FURS, CUSTOM_PALETTE]) {
			const face = new Gtk.Box({
				orientation: Gtk.Orientation.VERTICAL,
				spacing: 4,
				margin_top: 4,
				margin_bottom: 4,
			});
			const preview = makePreview(48, true);
			if (preview) {
				preview.widget.halign = Gtk.Align.CENTER;
				face.append(preview.widget);
			}
			face.append(new Gtk.Label({ label: FUR_LABELS[fur] ?? fur }));
			const button = new Gtk.ToggleButton({ child: face });
			this._toggle(button, group, () => {
				const cat = this._editor.get(this._id);
				if (!cat) return;
				// Custom starts from the coat the cat is wearing. Another fur
				// leaves the custom one stored, for when it is picked again.
				this._editor.update(
					this._id,
					fur === CUSTOM_PALETTE
						? { fur, coat: formatCoat(startingCoat(cat)) }
						: { fur },
				);
			});
			group ??= button;
			this._furs.set(fur, { button, preview });
			// The button takes the focus, not the cell around it.
			box.append(new Gtk.FlowBoxChild({ child: button, focusable: false }));
		}
		return box;
	}
}
