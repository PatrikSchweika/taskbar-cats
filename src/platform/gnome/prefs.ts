import Adw from "gi://Adw";
import Gdk from "gi://Gdk";
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import Gtk from "gi://Gtk";

import { ExtensionPreferences } from "resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js";
import { CAT_SIZE_MAX, CAT_SIZE_MIN } from "../../core/cats.js";
import {
	CUSTOM_PALETTE,
	DEFAULT_ACCESSORY_COLOUR,
	formatCoat,
	parseCoat,
	parseTail,
	TAILS,
	type TailName,
} from "../../core/coat.js";
import {
	ARRANGE_KEY,
	AUTO_POSITION,
	BOOL_SETTINGS,
	CAT_SIZES_KEY,
	CHOICE_SETTINGS,
	HOTKEY_KEY,
	normalizeCatSizes,
	normalizeChoice,
	normalizePositions,
	normalizeStringList,
	type SeasonChoice,
	STRING_LIST_SETTINGS,
} from "../../core/config.js";
import {
	formatAccelerator,
	hasModifier,
	parseAccelerator,
} from "../../core/hotkey.js";
import {
	ACCESSORIES,
	type AccessoryName,
	formatAccessory,
	parseAccessory,
	resolveCatLook,
	startingCoat,
} from "../../core/looks.js";
import { currentSeason, SEASON_NAMES, SEASONS } from "../../core/season.js";
import { CoatRows, ColourButton } from "./coatRows.js";
import { loadManifest, SpritePreview } from "./preview.js";

const ACCESSORY_LABELS: Record<AccessoryName, string> = {
	collar: "Collar",
	bell: "Collar with bell",
	bow: "Bow tie",
};

const TAIL_LABELS: Record<TailName, string> = {
	bobtail: "Bobtail",
	long: "Long",
	fluffy: "Fluffy",
	curled: "Curled",
};

const seasonLabel = (choice: SeasonChoice): string => {
	if (choice === "auto") return "Automatic";
	return choice === "off" ? "Off" : SEASONS[choice].title;
};

/** Wording for the settings that belong to a season. */
const SEASON_SETTING_LABELS: Record<
	string,
	{ title: string; subtitle: string }
> = {
	christmasHats: { title: "Santa hats", subtitle: "Every cat puts one on." },
	christmasSnow: {
		title: "Snow",
		subtitle:
			"Along the bottom of the screen, no higher than the dock. Stops while the cats sleep.",
	},
	newYearHats: { title: "Party hats", subtitle: "Every cat puts one on." },
	newYearConfetti: {
		title: "Confetti",
		subtitle:
			"Along the bottom of the screen, no higher than the dock. Stops while the cats sleep.",
	},
};

function season(settings: Gio.Settings): SeasonChoice {
	const spec = CHOICE_SETTINGS.season;
	return normalizeChoice(settings.get_string(spec.key), spec);
}

function spinRow(
	settings: Gio.Settings,
	key: string,
	title: string,
	subtitle: string | null,
	min: number,
	max: number,
	step = 1,
): Adw.SpinRow {
	const row = new Adw.SpinRow({
		title,
		subtitle: subtitle ?? "",
		adjustment: new Gtk.Adjustment({
			lower: min,
			upper: max,
			step_increment: step,
			page_increment: step * 10,
		}),
	});
	settings.bind(key, row, "value", Gio.SettingsBindFlags.DEFAULT);
	return row;
}

function switchRow(
	settings: Gio.Settings,
	key: string,
	title: string,
	subtitle: string,
): Adw.SwitchRow {
	const row = new Adw.SwitchRow({ title, subtitle });
	settings.bind(key, row, "active", Gio.SettingsBindFlags.DEFAULT);
	return row;
}

export default class TaskbarCatsPreferences extends ExtensionPreferences {
	override fillPreferencesWindow(window: Adw.PreferencesWindow): Promise<void> {
		const settings = this.getSettings();

		const manifest = loadManifest(this.path);
		const palettes = manifest?.palettes ?? [];
		const spriteRoot = GLib.build_filenamev([this.path, "assets", "cats"]);
		const preview = (): SpritePreview | null =>
			manifest ? new SpritePreview(spriteRoot, manifest, 48) : null;

		const page = new Adw.PreferencesPage({
			title: "Cats",
			icon_name: "preferences-desktop-symbolic",
		});
		window.add(page);

		// -- Colony ---------------------------------------------------------
		const colony = new Adw.PreferencesGroup({
			title: "Colony",
			description: "How many cats live on your dock.",
		});
		page.add(colony);
		colony.add(spinRow(settings, "cat-count", "Cats", null, 1, 8));
		page.add(this._catsGroup(settings, palettes, preview));
		page.add(this._seasonsGroup(settings));

		// -- Behaviour ------------------------------------------------------
		const behaviour = new Adw.PreferencesGroup({
			title: "Behaviour",
			description: "How the cats react to your pointer.",
		});
		page.add(behaviour);
		behaviour.add(
			spinRow(
				settings,
				"mouse-attraction",
				"Mouse attraction",
				"How strongly cats chase the pointer. 0 means they ignore it.",
				0,
				100,
				5,
			),
		);
		behaviour.add(
			spinRow(
				settings,
				"attract-radius",
				"Attraction radius",
				"How far above the bottom of the screen the pointer can be and still interest them.",
				40,
				1200,
				20,
			),
		);
		behaviour.add(
			spinRow(
				settings,
				"max-speed",
				"Top speed",
				"Pixels per second at a full run.",
				40,
				600,
				10,
			),
		);
		behaviour.add(
			spinRow(
				settings,
				"sleep-after",
				"Nap after",
				"Seconds of stillness before the cats curl up. 0 keeps them awake.",
				0,
				600,
				5,
			),
		);
		const play = switchRow(
			settings,
			"cats-play",
			"Cats play together",
			"Idle cats sometimes chase, play-fight or groom each other.",
		);
		const playFrequency = spinRow(
			settings,
			"play-frequency",
			"Play frequency",
			"How often idle cats start a game: 1 is rarely, 10 is all the time.",
			1,
			10,
		);
		behaviour.add(play);
		behaviour.add(playFrequency);
		settings.bind(
			"cats-play",
			playFrequency,
			"sensitive",
			Gio.SettingsBindFlags.GET | Gio.SettingsBindFlags.NO_SENSITIVITY,
		);
		behaviour.add(
			switchRow(
				settings,
				"name-tags",
				"Show names on hover",
				"Hold the pointer over a cat to see its name.",
			),
		);
		behaviour.add(this._hotkeyRow(settings, window));

		// -- Mischief -------------------------------------------------------
		const mischief = new Adw.PreferencesGroup({
			title: "Mischief",
			description:
				"Scratching is the only thing that touches your real dock. " +
				"Turning the shake off leaves the dock completely alone.",
		});
		page.add(mischief);
		const scratch = switchRow(
			settings,
			"scratch-icons",
			"Scratch app icons",
			"Cats stop at an icon and claw at it.",
		);
		const wiggle = switchRow(
			settings,
			"wiggle-icons",
			"Shake the scratched icon",
			"Rock the real dock icon while a cat is clawing it.",
		);
		mischief.add(scratch);
		mischief.add(wiggle);
		settings.bind(
			"scratch-icons",
			wiggle,
			"sensitive",
			Gio.SettingsBindFlags.GET | Gio.SettingsBindFlags.NO_SENSITIVITY,
		);

		// -- Furniture and toys ---------------------------------------------
		const toys = new Adw.PreferencesGroup({
			title: "Furniture and toys",
			description:
				"Beds, scratching posts and food bowls stand on the floor to " +
				"either side of the dock, never in front of an icon.",
		});
		page.add(toys);
		toys.add(
			spinRow(
				settings,
				"bed-count",
				"Cat beds",
				"A sleepy cat walks to a free bed and curls up in it.",
				0,
				8,
			),
		);
		toys.add(
			spinRow(
				settings,
				"scratcher-count",
				"Scratching posts",
				"Something to claw that is not one of your icons.",
				0,
				8,
			),
		);
		toys.add(
			switchRow(
				settings,
				ARRANGE_KEY,
				"Arrange on screen",
				"Drag the furniture where you want it, right on the dock.",
			),
		);
		toys.add(this._positionsRow(settings, "bed-count", "bed-positions", "Bed"));
		toys.add(
			this._positionsRow(
				settings,
				"scratcher-count",
				"scratcher-positions",
				"Post",
			),
		);
		toys.add(
			spinRow(
				settings,
				"bowl-count",
				"Food bowls",
				"Hungry cats eat here. Rub the pointer over an empty bowl to fill it.",
				0,
				8,
			),
		);
		toys.add(
			this._positionsRow(settings, "bowl-count", "bowl-positions", "Bowl"),
		);
		const hungerAfter = spinRow(
			settings,
			"hunger-after",
			"Hungry after",
			"Seconds after a meal before a cat is hungry again.",
			60,
			14400,
			60,
		);
		const syncHunger = (): void => {
			hungerAfter.sensitive = settings.get_int("bowl-count") > 0;
		};
		syncHunger();
		settings.connect("changed::bowl-count", syncHunger);
		toys.add(hungerAfter);
		toys.add(
			spinRow(
				settings,
				"mouse-interval",
				"Mouse visits",
				"Roughly how many seconds pass between mice running across the " +
					"floor. Every cat joins the hunt. 0 means no mice.",
				0,
				3600,
				10,
			),
		);

		// -- Rendering ------------------------------------------------------
		const rendering = new Adw.PreferencesGroup({ title: "Rendering" });
		page.add(rendering);
		rendering.add(
			spinRow(
				settings,
				"animation-fps",
				"Animation frame rate",
				"Sprite frames per second.",
				4,
				30,
			),
		);

		return Promise.resolve();
	}

	/**
	 * One row per bed, post or bowl: a spin button holding where it stands as a
	 * percentage of the floor from the left, and an "Auto" switch that hands
	 * the placement back to the cats. While Auto is on the number is greyed
	 * out but keeps its last value, so switching Auto off puts the prop back
	 * where it was.
	 *
	 * The rows follow the count: turning a bed on adds its row, turning it off
	 * takes the row away (its stored position is kept for when it comes back).
	 */
	private _positionsRow(
		settings: Gio.Settings,
		countKey: string,
		positionsKey: string,
		noun: string,
	): Adw.ExpanderRow {
		const expander = new Adw.ExpanderRow({
			title: `${noun} positions`,
			subtitle:
				"Percent of the floor from the left edge. " +
				`Auto leaves a ${noun.toLowerCase()} where the cats would put it.`,
		});

		const stored = (): number[] =>
			normalizePositions(settings.get_value(positionsKey).deepUnpack());
		const rows: {
			row: Adw.ActionRow;
			spin: Gtk.SpinButton;
			auto: Gtk.Switch;
		}[] = [];
		let rebuilding = false;

		const commit = (): void => {
			if (rebuilding) return;
			// Entries beyond the current count are kept as they were.
			const values = stored();
			rows.forEach(({ spin, auto }, i) => {
				values[i] = auto.active ? AUTO_POSITION : Math.round(spin.value);
			});
			for (let i = 0; i < values.length; i++)
				if (values[i] === undefined) values[i] = AUTO_POSITION;
			settings.set_value(positionsKey, new GLib.Variant("ai", values));
		};

		const rebuild = (): void => {
			rebuilding = true;
			for (const { row } of rows) expander.remove(row);
			rows.length = 0;
			const values = stored();
			const count = settings.get_int(countKey);
			for (let i = 0; i < count; i++) {
				const value = values[i] ?? AUTO_POSITION;
				const isAuto = value === AUTO_POSITION;

				const spin = new Gtk.SpinButton({
					adjustment: new Gtk.Adjustment({
						lower: 0,
						upper: 100,
						step_increment: 1,
						page_increment: 10,
						// A fresh row starts in the middle, so switching Auto
						// off puts the prop somewhere visible straight away.
						value: isAuto ? 50 : value,
					}),
					numeric: true,
					valign: Gtk.Align.CENTER,
					sensitive: !isAuto,
				});
				const auto = new Gtk.Switch({
					active: isAuto,
					valign: Gtk.Align.CENTER,
				});
				const autoBox = new Gtk.Box({
					spacing: 8,
					valign: Gtk.Align.CENTER,
					margin_start: 12,
				});
				autoBox.append(new Gtk.Label({ label: "Auto" }));
				autoBox.append(auto);

				const row = new Adw.ActionRow({
					title: `${noun} ${i + 1}`,
					activatable_widget: spin,
				});
				row.add_suffix(spin);
				row.add_suffix(autoBox);

				spin.connect("value-changed", commit);
				auto.connect("notify::active", () => {
					spin.sensitive = !auto.active;
					commit();
				});
				rows.push({ row, spin, auto });
				expander.add_row(row);
			}
			expander.sensitive = count > 0;
			rebuilding = false;
		};

		rebuild();
		settings.connect(`changed::${countKey}`, rebuild);
		return expander;
	}

	/**
	 * One expander per cat, following the cat count: a name, a palette or a coat
	 * of its own, a tail, an accessory, a size with an Auto switch, and a preview
	 * of what the cat will wear. Entries beyond the current count are kept in the
	 * arrays so a cat that comes back gets its old settings.
	 */
	private _catsGroup(
		settings: Gio.Settings,
		palettes: string[],
		preview: () => SpritePreview | null,
	): Adw.PreferencesGroup {
		const group = new Adw.PreferencesGroup({
			title: "Each cat",
			description:
				"Auto matches the dock’s icon size and takes turns through the fur palettes.",
		});

		const names = (): string[] =>
			normalizeStringList(settings.get_strv(STRING_LIST_SETTINGS.catNames.key));
		const catPalettes = (): string[] =>
			normalizeStringList(
				settings.get_strv(STRING_LIST_SETTINGS.catPalettes.key),
			);
		const catCoats = (): string[] =>
			normalizeStringList(settings.get_strv(STRING_LIST_SETTINGS.catCoats.key));
		const catAccessories = (): string[] =>
			normalizeStringList(
				settings.get_strv(STRING_LIST_SETTINGS.catAccessories.key),
			);
		const catTails = (): string[] =>
			normalizeStringList(settings.get_strv(STRING_LIST_SETTINGS.catTails.key));
		const sizes = (): number[] =>
			normalizeCatSizes(settings.get_value(CAT_SIZES_KEY).deepUnpack());
		/** "Custom" comes after Auto and every palette. */
		const customIndex = palettes.length + 1;

		interface CatRow {
			row: Adw.ExpanderRow;
			name: Adw.EntryRow;
			palette: Adw.ComboRow;
			coat: CoatRows;
			tail: Adw.ComboRow;
			accessory: Adw.ComboRow;
			accessoryColour: ColourButton;
			size: Gtk.SpinButton;
			auto: Gtk.Switch;
			picture: SpritePreview | null;
		}
		const rows: CatRow[] = [];
		let rebuilding = false;

		const commit = (): void => {
			if (rebuilding) return;
			const n = names();
			const p = catPalettes();
			const c = catCoats();
			const a = catAccessories();
			const t = catTails();
			const s = sizes();
			rows.forEach((r, i) => {
				n[i] = r.name.text ?? "";
				const custom = r.palette.selected === customIndex;
				p[i] = custom
					? CUSTOM_PALETTE
					: (palettes[r.palette.selected - 1] ?? "");
				// A coat that is not being worn is kept for when it is again.
				c[i] = custom ? formatCoat(r.coat.coat) : (c[i] ?? "");
				const accessory = ACCESSORIES[r.accessory.selected - 1];
				a[i] = accessory
					? formatAccessory({
							name: accessory,
							colour: r.accessoryColour.colour,
						})
					: "";
				t[i] = TAILS[r.tail.selected - 1] ?? "";
				s[i] = r.auto.active ? 0 : Math.round(r.size.value);
			});
			for (let k = 0; k < rows.length; k++) {
				if (n[k] === undefined) n[k] = "";
				if (p[k] === undefined) p[k] = "";
				if (s[k] === undefined) s[k] = 0;
			}
			settings.set_strv(STRING_LIST_SETTINGS.catNames.key, n);
			// Before the palettes, so a cat turned custom finds its coat there.
			settings.set_strv(STRING_LIST_SETTINGS.catCoats.key, c);
			settings.set_strv(STRING_LIST_SETTINGS.catAccessories.key, a);
			settings.set_strv(STRING_LIST_SETTINGS.catTails.key, t);
			settings.set_strv(STRING_LIST_SETTINGS.catPalettes.key, p);
			settings.set_value(CAT_SIZES_KEY, new GLib.Variant("ai", s));
		};

		const refreshPreviews = (): void => {
			const view = {
				catPalettes: catPalettes(),
				catCoats: catCoats(),
				catAccessories: catAccessories(),
				catTails: catTails(),
				christmasHats: settings.get_boolean(BOOL_SETTINGS.christmasHats.key),
				newYearHats: settings.get_boolean(BOOL_SETTINGS.newYearHats.key),
			};
			const now = currentSeason(season(settings), new Date());
			rows.forEach((r, i) => {
				r.picture?.setLook(resolveCatLook(view, i, palettes, now));
			});
		};

		const rebuild = (): void => {
			rebuilding = true;
			for (const { row } of rows) group.remove(row);
			rows.length = 0;
			const n = names();
			const p = catPalettes();
			const coats = catCoats();
			const accessories = catAccessories();
			const tails = catTails();
			const s = sizes();
			const count = settings.get_int("cat-count");
			for (let i = 0; i < count; i++) {
				const row = new Adw.ExpanderRow({ title: n[i] || `Cat ${i + 1}` });

				const name = new Adw.EntryRow({ title: "Name", text: n[i] ?? "" });
				name.connect("changed", () => {
					row.title = (name.text ?? "").trim() || `Cat ${i + 1}`;
					commit();
				});
				row.add_row(name);

				const palette = new Adw.ComboRow({
					title: "Fur palette",
					model: Gtk.StringList.new(["Auto", ...palettes, "Custom"]),
					selected:
						p[i] === CUSTOM_PALETTE && parseCoat(coats[i] ?? "")
							? customIndex
							: Math.max(0, palettes.indexOf(p[i] ?? "") + 1),
				});
				const redress = (): void => {
					commit();
					refreshPreviews();
				};
				const coatNow = () =>
					startingCoat(
						{ catPalettes: catPalettes(), catCoats: catCoats() },
						i,
						palettes,
					);
				const coat = new CoatRows(coatNow(), redress);
				coat.setVisible(palette.selected === customIndex);
				palette.connect("notify::selected", () => {
					const custom = palette.selected === customIndex;
					// Read before committing, while the old palette is still stored.
					if (custom) coat.coat = coatNow();
					coat.setVisible(custom);
					redress();
				});
				row.add_row(palette);
				for (const coatRow of coat.rows) row.add_row(coatRow);

				const ownTail = parseTail(tails[i] ?? "");
				const tail = new Adw.ComboRow({
					title: "Tail",
					model: Gtk.StringList.new([
						"Regular",
						...TAILS.map((name) => TAIL_LABELS[name]),
					]),
					selected: ownTail ? TAILS.indexOf(ownTail) + 1 : 0,
				});
				tail.connect("notify::selected", redress);
				row.add_row(tail);

				const worn = parseAccessory(accessories[i] ?? "");
				const accessory = new Adw.ComboRow({
					title: "Accessory",
					model: Gtk.StringList.new([
						"None",
						...ACCESSORIES.map((name) => ACCESSORY_LABELS[name]),
					]),
					selected: worn ? ACCESSORIES.indexOf(worn.name) + 1 : 0,
				});
				const accessoryColour = new ColourButton(
					"Accessory colour",
					worn?.colour ?? DEFAULT_ACCESSORY_COLOUR,
					redress,
				);
				const accessoryRow = new Adw.ActionRow({
					title: "Accessory colour",
					activatable_widget: accessoryColour.widget,
					visible: worn !== null,
				});
				accessoryRow.add_suffix(accessoryColour.widget);
				accessory.connect("notify::selected", () => {
					accessoryRow.visible = accessory.selected > 0;
					redress();
				});
				row.add_row(accessory);
				row.add_row(accessoryRow);

				const own = s[i] ?? 0;
				const size = new Gtk.SpinButton({
					adjustment: new Gtk.Adjustment({
						lower: CAT_SIZE_MIN,
						upper: CAT_SIZE_MAX,
						step_increment: 1,
						page_increment: 8,
						value: own || 48,
					}),
					numeric: true,
					valign: Gtk.Align.CENTER,
					sensitive: own !== 0,
				});
				const auto = new Gtk.Switch({
					active: own === 0,
					valign: Gtk.Align.CENTER,
				});
				const autoBox = new Gtk.Box({
					spacing: 8,
					valign: Gtk.Align.CENTER,
					margin_start: 12,
				});
				autoBox.append(new Gtk.Label({ label: "Auto" }));
				autoBox.append(auto);
				const sizeRow = new Adw.ActionRow({
					title: "Size",
					subtitle: "In pixels.",
					activatable_widget: size,
				});
				sizeRow.add_suffix(size);
				sizeRow.add_suffix(autoBox);
				size.connect("value-changed", commit);
				auto.connect("notify::active", () => {
					size.sensitive = !auto.active;
					commit();
				});
				row.add_row(sizeRow);

				const picture = preview();
				if (picture) row.add_prefix(picture.widget);

				rows.push({
					row,
					name,
					palette,
					coat,
					tail,
					accessory,
					accessoryColour,
					size,
					auto,
					picture,
				});
				group.add(row);
			}
			rebuilding = false;
			refreshPreviews();
		};

		rebuild();
		settings.connect("changed::cat-count", rebuild);
		for (const { key } of [
			CHOICE_SETTINGS.season,
			BOOL_SETTINGS.christmasHats,
			BOOL_SETTINGS.newYearHats,
		])
			settings.connect(`changed::${key}`, refreshPreviews);
		return group;
	}

	/**
	 * Which season the cats dress up for, then the settings of the one it is
	 * right now, whether by the calendar or because it was picked.
	 */
	private _seasonsGroup(settings: Gio.Settings): Adw.PreferencesGroup {
		const group = new Adw.PreferencesGroup({
			title: "Seasons",
			description: "The cats dress up for the time of year.",
		});
		const { key, choices } = CHOICE_SETTINGS.season;
		const picker = new Adw.ComboRow({
			title: "Season",
			subtitle:
				"Automatic follows the calendar. Pick a season to keep it on all year.",
			model: Gtk.StringList.new(choices.map(seasonLabel)),
			selected: choices.indexOf(season(settings)),
		});
		picker.connect("notify::selected", () => {
			const choice = choices[picker.selected];
			if (choice && choice !== season(settings))
				settings.set_string(key, choice);
		});
		group.add(picker);

		const rows = SEASON_NAMES.map((name) => {
			const { title, dates, settings: own } = SEASONS[name];
			const row = new Adw.ExpanderRow({ title, subtitle: dates });
			for (const setting of own) {
				const spec = BOOL_SETTINGS[setting];
				const label = SEASON_SETTING_LABELS[setting] ?? {
					title: spec.key,
					subtitle: "",
				};
				row.add_row(switchRow(settings, spec.key, label.title, label.subtitle));
			}
			row.expanded = true;
			group.add(row);
			return { name, row };
		});

		const sync = (): void => {
			const choice = season(settings);
			picker.selected = choices.indexOf(choice);
			const now = currentSeason(choice, new Date());
			for (const { name, row } of rows) row.visible = name === now;
		};
		settings.connect(`changed::${key}`, sync);
		sync();
		return group;
	}

	/**
	 * The hide/show shortcut: a label showing the current one and a button
	 * that opens a small window waiting for the next key press. Escape keeps
	 * the old shortcut, Backspace removes it, and a key without a modifier is
	 * refused because GNOME would grab it from every application.
	 */
	private _hotkeyRow(
		settings: Gio.Settings,
		parent: Gtk.Window,
	): Adw.ActionRow {
		const row = new Adw.ActionRow({
			title: "Hide or show the cats",
			subtitle: "A keyboard shortcut that works in any program.",
		});
		const label = new Gtk.ShortcutLabel({
			accelerator: settings.get_strv(HOTKEY_KEY)[0] ?? "",
			disabled_text: "Not set",
			valign: Gtk.Align.CENTER,
		});
		const button = new Gtk.Button({
			label: "Change…",
			valign: Gtk.Align.CENTER,
		});
		row.add_suffix(label);
		row.add_suffix(button);
		row.activatable_widget = button;

		settings.connect(`changed::${HOTKEY_KEY}`, () => {
			label.accelerator = settings.get_strv(HOTKEY_KEY)[0] ?? "";
		});

		button.connect("clicked", () => {
			const dialog = new Gtk.Window({
				transient_for: parent,
				modal: true,
				title: "Hide or show the cats",
				default_width: 380,
				resizable: false,
			});
			const box = new Gtk.Box({
				orientation: Gtk.Orientation.VERTICAL,
				spacing: 8,
				margin_top: 24,
				margin_bottom: 24,
				margin_start: 24,
				margin_end: 24,
			});
			box.append(
				new Gtk.Label({
					label: "Press the new shortcut.",
					css_classes: ["title-3"],
				}),
			);
			const hint = new Gtk.Label({
				label: "Escape keeps the old one. Backspace removes it.",
				css_classes: ["dim-label"],
				wrap: true,
			});
			box.append(hint);
			dialog.set_child(box);

			const keys = new Gtk.EventControllerKey();
			keys.connect("key-pressed", (_controller, keyval, _keycode, state) => {
				const mods = state & Gtk.accelerator_get_default_mod_mask();
				if (keyval === Gdk.KEY_Escape && !mods) {
					dialog.close();
					return Gdk.EVENT_STOP;
				}
				if (keyval === Gdk.KEY_BackSpace && !mods) {
					settings.set_strv(HOTKEY_KEY, []);
					dialog.close();
					return Gdk.EVENT_STOP;
				}
				// A modifier on its own names a key ("Control_L") that is not in
				// the table, so parse returns null and we keep waiting.
				const accel = parseAccelerator(Gtk.accelerator_name(keyval, mods));
				if (!accel) return Gdk.EVENT_STOP;
				if (!hasModifier(accel)) {
					hint.label = "Add Ctrl, Alt, Shift or Super.";
					return Gdk.EVENT_STOP;
				}
				settings.set_strv(HOTKEY_KEY, [formatAccelerator(accel)]);
				dialog.close();
				return Gdk.EVENT_STOP;
			});
			dialog.add_controller(keys);
			dialog.present();
		});
		return row;
	}
}
