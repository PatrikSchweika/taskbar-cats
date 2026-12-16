import Adw from "gi://Adw";
import Gdk from "gi://Gdk";
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import Gtk from "gi://Gtk";

import { ExtensionPreferences } from "resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js";
import {
	ARRANGE_KEY,
	AUTO_POSITION,
	BOOL_SETTINGS,
	CHOICE_SETTINGS,
	HOTKEY_KEY,
	normalizeChoice,
	normalizePositions,
	type SeasonChoice,
} from "../../core/config.js";
import {
	formatAccelerator,
	hasModifier,
	parseAccelerator,
} from "../../core/hotkey.js";
import { currentSeason, SEASON_NAMES, SEASONS } from "../../core/season.js";
import { CatList } from "./catList.js";
import { loadManifest, SpritePreview } from "./preview.js";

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

		const page = new Adw.PreferencesPage({
			title: "Cats",
			icon_name: "preferences-desktop-symbolic",
		});
		window.add(page);

		const manifest = loadManifest(this.path);
		const sprites = GLib.build_filenamev([this.path, "assets", "cats"]);
		const cats = new CatList(window, settings, (size, still) =>
			manifest ? new SpritePreview(sprites, manifest, size, still) : null,
		);
		page.add(cats.group);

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

		// -- Technical ------------------------------------------------------
		const technical = new Adw.PreferencesGroup({ title: "Technical" });
		page.add(technical);
		technical.add(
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
