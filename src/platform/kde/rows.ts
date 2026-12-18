/**
 * The rows of the settings popup: which there are, and how each one reads and
 * changes the settings.
 *
 * They are generated from the shared settings table, as in the Windows window,
 * so a new setting shows up here by itself. A row never carries its value: that
 * changes while a slider is held, and the slider has to stay the one it is.
 */
import {
	AUTO_POSITION,
	BOOL_SETTINGS,
	CHOICE_SETTINGS,
	INT_SETTINGS,
	type POSITION_SETTINGS,
	type SeasonChoice,
	type Settings,
} from "../../core/config.js";
import { SEASON_NAMES, SEASONS, type Season } from "../../core/season.js";
import {
	GROUPS,
	type Group,
	groupOf,
	type Label,
	labelOf,
	type PlatformWords,
	positionsLabel,
	SEASONS_HINT,
	SEASONS_TITLE,
	seasonLabel,
} from "../../core/settingsText.js";

export const KDE_WORDS: PlatformWords = {
	bar: "panel",
	wiggleHint: "not available on KDE — a script cannot move the panel's icons",
};

/** KDE owns the shortcut, so this says where to find it. */
const HOTKEY_HINT =
	"Ctrl+Alt+C unless you changed it, in System Settings > Keyboard > Shortcuts";

/** Switches that do nothing here. Shown and explained, rather than missing. */
const UNAVAILABLE: readonly string[] = ["wiggleIcons"];

export type PositionList = keyof typeof POSITION_SETTINGS;

export type Row =
	| { kind: "slider"; setting: string; label: Label; min: number; max: number }
	| { kind: "switch"; setting: string; label: Label; enabled: boolean }
	| {
			kind: "season";
			label: Label;
			choices: { value: SeasonChoice; text: string }[];
	  }
	| { kind: "position"; list: PositionList; index: number; label: Label }
	| { kind: "arrange" | "note" | "heading"; label: Label };

export interface Section {
	title: string;
	/** For all of it, under the title. */
	hint?: string;
	rows: Row[];
}

/** Each kind of furniture that can be given a place, in the order shown. */
const FURNITURE = [
	{ count: "beds", list: "bedPositions", noun: "Bed" },
	{ count: "scratchers", list: "scratcherPositions", noun: "Post" },
	{ count: "bowls", list: "bowlPositions", noun: "Bowl" },
] as const;

/** Those of a season are shown with that season only. */
const SEASONAL = new Set<string>(
	SEASON_NAMES.flatMap((name) => SEASONS[name].settings),
);

/** @param season the one it is right now, if any. */
export function sectionsOf(
	settings: Settings,
	season: Season | null,
): Section[] {
	const groups = new Map(GROUPS.map((title) => [title, [] as Row[]]));
	const place = (title: Group, ...rows: Row[]) =>
		groups.get(title)?.push(...rows);

	for (const [setting, { min, max }] of Object.entries(INT_SETTINGS)) {
		const label = labelOf(setting, KDE_WORDS);
		place(groupOf(setting), { kind: "slider", setting, label, min, max });
	}
	for (const setting of Object.keys(BOOL_SETTINGS))
		if (!SEASONAL.has(setting)) place(groupOf(setting), switchRow(setting));
	place("Furniture and toys", {
		kind: "arrange",
		label: labelOf("arrange", KDE_WORDS),
	});
	for (const { count, list, noun } of FURNITURE) {
		if (!settings[count]) continue;
		const rows = Array.from(
			{ length: settings[count] },
			(_, index): Row => ({
				kind: "position",
				list,
				index,
				label: { title: `${noun} ${index + 1}` },
			}),
		);
		const heading: Row = { kind: "heading", label: positionsLabel(noun) };
		place("Furniture and toys", heading, ...rows);
	}
	const { title } = labelOf("hotkey", KDE_WORDS);
	place("Behaviour", { kind: "note", label: { title, hint: HOTKEY_HINT } });

	return [
		{ title: SEASONS_TITLE, hint: SEASONS_HINT, rows: seasonRows(season) },
		...[...groups].map(([title, rows]) => ({ title, rows })),
	];
}

function switchRow(setting: string): Row {
	return {
		kind: "switch",
		setting,
		label: labelOf(setting, KDE_WORDS),
		enabled: !UNAVAILABLE.includes(setting),
	};
}

/** Which season to dress for, then the switches of the one it is. */
function seasonRows(season: Season | null): Row[] {
	const rows: Row[] = [
		{
			kind: "season",
			label: labelOf("season", KDE_WORDS),
			choices: CHOICE_SETTINGS.season.choices.map((value) => ({
				value,
				text: seasonLabel(value),
			})),
		},
	];
	if (!season) return rows;
	const { title, dates, settings } = SEASONS[season];
	return [
		...rows,
		{ kind: "heading", label: { title, hint: dates } },
		...settings.map(switchRow),
	];
}

/** What makes a row the same one after the others around it have changed. */
export function keyOf(row: Row): string {
	switch (row.kind) {
		case "slider":
		case "switch":
			return row.setting;
		case "position":
			return `${row.list} ${row.index}`;
		default:
			return `${row.kind} ${row.label.title}`;
	}
}

// QML asks for the value of rows as it draws them, and may hold one for a moment
// after it is gone. So neither of these minds a row it cannot make sense of.
type Unchecked<T> = T | null | undefined;

/** Whether a position still has something standing there. */
function stands(settings: Settings, list: PositionList, index: number) {
	const furniture = FURNITURE.find((it) => it.list === list);
	return !!furniture && index >= 0 && index < settings[furniture.count];
}

/** What a row shows. Empty for one that has no value. */
export function valueIn(
	settings: Settings,
	row: Unchecked<Row>,
): number | boolean | string {
	switch (row?.kind) {
		case "slider":
			return Object.hasOwn(INT_SETTINGS, row.setting)
				? settings[row.setting as keyof typeof INT_SETTINGS]
				: "";
		case "switch":
			return Object.hasOwn(BOOL_SETTINGS, row.setting)
				? settings[row.setting as keyof typeof BOOL_SETTINGS]
				: "";
		case "season":
			return settings.season;
		case "position":
			if (!Array.isArray(settings[row.list])) return "";
			return stands(settings, row.list, row.index)
				? (settings[row.list][row.index] ?? AUTO_POSITION)
				: AUTO_POSITION;
		default:
			return "";
	}
}

/** What to change to give a row this value. Null for nothing at all. */
export function patchFor(
	settings: Settings,
	row: Unchecked<Row>,
	value: number | boolean | string,
): Partial<Settings> | null {
	switch (row?.kind) {
		case "slider":
			return Object.hasOwn(INT_SETTINGS, row.setting) && isNumber(value)
				? { [row.setting]: Math.round(value) }
				: null;
		case "switch":
			return Object.hasOwn(BOOL_SETTINGS, row.setting) &&
				row.enabled &&
				typeof value === "boolean"
				? { [row.setting]: value }
				: null;
		case "season": {
			const { choices } = CHOICE_SETTINGS.season;
			const season = choices.find((choice) => choice === value);
			return season ? { season } : null;
		}
		case "position": {
			if (!stands(settings, row.list, row.index) || !isNumber(value))
				return null;
			const places = [...settings[row.list]];
			while (places.length < row.index) places.push(AUTO_POSITION);
			places[row.index] = value;
			return { [row.list]: places };
		}
		default:
			return null;
	}
}

function isNumber(value: unknown): value is number {
	return Number.isFinite(value);
}

/** As much of a QML ListModel as it takes to keep one up to date. */
export interface KeyList {
	readonly count: number;
	get(at: number): { key: string };
	insert(at: number, item: { key: string }): void;
	remove(at: number): void;
}

/**
 * Make a list hold these keys, and touch only what comes or goes. What QML draws
 * for the others stays, with the slider that is being dragged among them.
 */
export function updateKeys(list: KeyList, keys: readonly string[]): void {
	for (let at = list.count - 1; at >= 0; at--)
		if (!keys.includes(list.get(at).key)) list.remove(at);
	keys.forEach((key, at) => {
		if (at >= list.count || list.get(at).key !== key) list.insert(at, { key });
	});
	// Left over only when some changed places.
	while (list.count > keys.length) list.remove(list.count - 1);
}
