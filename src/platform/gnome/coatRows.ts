import Adw from "gi://Adw";
import Gdk from "gi://Gdk";
import Gtk from "gi://Gtk";

import { type Coat, PATTERNS } from "../../core/coat.js";

const PATTERN_LABELS: Record<Coat["pattern"], string> = {
	plain: "Plain",
	stripes: "Stripes",
	points: "Points (siamese)",
	patches: "Patches (calico)",
};

/** A colour button holding `#rrggbb`. */
export class ColourButton {
	readonly widget: Gtk.ColorDialogButton;

	constructor(title: string, colour: string, onChange: () => void) {
		this.widget = new Gtk.ColorDialogButton({
			dialog: new Gtk.ColorDialog({ title, with_alpha: false }),
			valign: Gtk.Align.CENTER,
		});
		this.colour = colour;
		this.widget.connect("notify::rgba", onChange);
	}

	get colour(): string {
		const { red, green, blue } = this.widget.get_rgba();
		return `#${[red, green, blue]
			.map((v) =>
				Math.round(v * 255)
					.toString(16)
					.padStart(2, "0"),
			)
			.join("")}`;
	}

	set colour(colour: string) {
		const rgba = new Gdk.RGBA();
		rgba.parse(colour);
		this.widget.set_rgba(rgba);
	}
}

/**
 * The rows that edit one cat's custom coat: its pattern, then a colour for the
 * fur, the markings and the eyes. Markings are hidden on a plain cat, which
 * has none.
 */
export class CoatRows {
	readonly rows: Adw.ActionRow[];
	private readonly _pattern: Adw.ComboRow;
	private readonly _fur: ColourButton;
	private readonly _markings: ColourButton;
	private readonly _eyes: ColourButton;
	private readonly _markingsRow: Adw.ActionRow;
	private _visible = true;
	private _setting = false;

	constructor(coat: Coat, onChange: () => void) {
		const changed = (): void => {
			if (this._setting) return;
			this._syncVisible();
			onChange();
		};
		const colourRow = (
			title: string,
			subtitle: string,
			colour: string,
		): [Adw.ActionRow, ColourButton] => {
			const button = new ColourButton(title, colour, changed);
			const row = new Adw.ActionRow({
				title,
				subtitle,
				activatable_widget: button.widget,
			});
			row.add_suffix(button.widget);
			return [row, button];
		};

		this._pattern = new Adw.ComboRow({
			title: "Pattern",
			model: Gtk.StringList.new(PATTERNS.map((p) => PATTERN_LABELS[p])),
			selected: PATTERNS.indexOf(coat.pattern),
		});
		this._pattern.connect("notify::selected", changed);
		const [furRow, fur] = colourRow(
			"Fur",
			"The belly and outline are shades of it.",
			coat.fur,
		);
		const [markingsRow, markings] = colourRow("Markings", "", coat.markings);
		const [eyesRow, eyes] = colourRow("Eyes", "", coat.eyes);
		this._fur = fur;
		this._markings = markings;
		this._eyes = eyes;
		this._markingsRow = markingsRow;
		this.rows = [this._pattern, furRow, markingsRow, eyesRow];
		this._syncVisible();
	}

	get coat(): Coat {
		return {
			pattern: PATTERNS[this._pattern.selected] ?? "plain",
			fur: this._fur.colour,
			markings: this._markings.colour,
			eyes: this._eyes.colour,
		};
	}

	/** Show another coat, without reporting it as the user's change. */
	set coat(coat: Coat) {
		this._setting = true;
		this._pattern.selected = PATTERNS.indexOf(coat.pattern);
		this._fur.colour = coat.fur;
		this._markings.colour = coat.markings;
		this._eyes.colour = coat.eyes;
		this._setting = false;
		this._syncVisible();
	}

	setVisible(visible: boolean): void {
		this._visible = visible;
		this._syncVisible();
	}

	private _syncVisible(): void {
		for (const row of this.rows) row.visible = this._visible;
		this._markingsRow.visible = this._visible && this.coat.pattern !== "plain";
	}
}
