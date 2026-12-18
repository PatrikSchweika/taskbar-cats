/**
 * What outlives a session: the settings, and where the panel's buttons were.
 *
 * Each is one JSON text. Cats.qml keeps the two in a file through Qt, so here
 * they come in as text and go out through a function. The settings have the same
 * keys and checks as the Windows file; all of those are core/config.ts's.
 */
import { CATS_KEY, LEGACY_CAT_KEYS, readCats } from "../../core/cats.js";
import type { LastButtons } from "../../core/colony.js";
import {
	defaultSettings,
	normalizeSettings,
	type Settings,
	toStorage,
} from "../../core/config.js";
import { iconSpan, type Span } from "../../core/props.js";
import type { IconRect } from "../../core/types.js";

/** Buttons that were there for less time than this are not worth storing. */
const STEADY_MS = 5000;

type Write = (text: string) => void;
type Log = (text: string) => void;

export class SettingsStore {
	private readonly _write: Write;
	private readonly _log: Log;
	private readonly _listeners: ((settings: Settings) => void)[] = [];
	/** What was stored, for what is none of our settings: a newer version's, say. */
	private readonly _raw: Record<string, unknown>;
	private _settings: Settings;
	private _unreadable = false;
	private _held = false;
	/** There is a change that is not stored yet. */
	private _unsaved = false;

	/** @param text what was stored; empty when nothing ever was. */
	constructor(text: string, write: Write, log: Log) {
		this._write = write;
		this._log = log;
		const raw = text === "" ? {} : parseObject(text);
		this._raw = withoutOldCats(raw ?? {});
		this._settings = normalizeSettings(raw);
		// Whether these cats were made just now, and not read.
		const made = !raw || readCats(raw).converted;
		if (!raw || (made && hasCats(raw))) {
			const what = raw ? "the cats in the settings" : "the settings";
			log(`cannot read ${what}, so these are the defaults`);
			this._unreadable = true;
			this._settings.cats = defaultSettings().cats;
		} else if (made) {
			// For a new install, or from an older version's settings. Stored at once,
			// so that they stay who they are.
			this._save();
		}
	}

	get settings(): Settings {
		return this._settings;
	}

	/**
	 * What is stored, or the cats in it, could not be read. It is the user's to
	 * repair, so nothing may write to that file until the first change is stored.
	 */
	get unreadable(): boolean {
		return this._unreadable;
	}

	/** Change some, store them all and tell everyone. @returns whether any did. */
	update(patch: Partial<Settings>): boolean {
		const next = normalizeSettings(toStorage({ ...this._settings, ...patch }));
		if (textOf(next) === textOf(this._settings)) return false;
		this._settings = next;
		if (this._held) this._unsaved = true;
		else this._save();
		for (const listener of this._listeners) listener(next);
		return true;
	}

	/**
	 * Until {@link release}, changes count at once but are not stored. For a
	 * slider that is being dragged: storing may take KWin more than a frame.
	 */
	hold(): void {
		this._held = true;
	}

	/** Store what changed while it was held, if anything did. */
	release(): void {
		this._held = false;
		if (this._unsaved) this._save();
	}

	onChange(listener: (settings: Settings) => void): void {
		this._listeners.push(listener);
	}

	private _save(): void {
		this._unsaved = false;
		this._unreadable = false;
		const all = { ...this._raw, ...toStorage(this._settings) };
		save("the settings", JSON.stringify(all), this._write, this._log);
	}
}

/** Buttons as they are stored. */
interface Buttons {
	size: number;
	/** Where they stood, from the left edge of the screen. */
	min: number;
	max: number;
	/** How wide that screen was. */
	screenWidth: number;
}

/** Remembers the buttons seen last, for while the panel has none. */
export class ButtonStore {
	private readonly _write: Write;
	private readonly _log: Log;
	/** At first as it was stored, which on() has to check. */
	private _last: Partial<Buttons> | null;
	private _stored: string;
	/** What is there now, and since when. Empty while there is nothing. */
	private _seen = "";
	private _since = 0;

	/** @param text what was stored. Anything unreadable counts as nothing. */
	constructor(text: string, write: Write, log: Log) {
		this._write = write;
		this._log = log;
		this._last = parseObject(text);
		this._stored = JSON.stringify(this._last);
	}

	/**
	 * Take note of the buttons there are, if any.
	 *
	 * @param size what the cats make of them, see Colony.sizeFor().
	 * @param screenWidth of the screen whose left edge they are measured from.
	 * @param now in milliseconds.
	 */
	see(
		icons: readonly IconRect[],
		size: number,
		screenWidth: number,
		now: number,
	): void {
		const span = iconSpan(icons);
		if (!span) {
			this._seen = "";
			return;
		}
		const buttons: Buttons = { size, ...span, screenWidth };
		this._last = buttons;
		const text = JSON.stringify(buttons);
		// A clock that was set back must not make this wait until it has caught up.
		if (text !== this._seen || now < this._since) {
			this._seen = text;
			this._since = now;
		}
	}

	/**
	 * Store the buttons that are there, if that is news and they have been the
	 * same for a while: opening and closing apps moves them about.
	 */
	save(now: number): void {
		const text = this._seen;
		if (!text || text === this._stored || now - this._since < STEADY_MS) return;
		// Also when it fails, or every tick would try again.
		this._stored = text;
		save("where the buttons are", text, this._write, this._log);
	}

	/**
	 * The last known buttons, for a screen this wide. On any other they were
	 * somewhere else, so that only their size still counts.
	 */
	on(screenWidth: number): LastButtons | null {
		const { size, min, max, screenWidth: width } = this._last ?? {};
		if (!isNumber(size) || size <= 0) return null;
		let span: Span | null = null;
		if (isNumber(min) && isNumber(max) && min < max && width === screenWidth) {
			// The furniture stands beside it, so past an edge it would push some
			// off the screen.
			const onScreen = { min: Math.max(0, min), max: Math.min(width, max) };
			if (onScreen.min < onScreen.max) span = onScreen;
		}
		return { size, span };
	}
}

/** By the time anything is stored, an older version's cats have become ours. */
function withoutOldCats(raw: Record<string, unknown>): Record<string, unknown> {
	const rest = { ...raw };
	for (const key of Object.values(LEGACY_CAT_KEYS)) delete rest[key];
	return rest;
}

/** Whether there is anything where the cats should be. An empty list is not. */
function hasCats(raw: Record<string, unknown>): boolean {
	const cats = raw[CATS_KEY];
	return cats !== undefined && !(Array.isArray(cats) && !cats.length);
}

function textOf(settings: Settings): string {
	return JSON.stringify(toStorage(settings));
}

function isNumber(value: unknown): value is number {
	return Number.isFinite(value);
}

/**
 * The object in a text, or null when there is none. Nor is it always a text: Qt
 * hands over a list when somebody edited the file and left out the quotes, and
 * Cats.qml null when the file does not even have the key.
 */
function parseObject(text: unknown): Record<string, unknown> | null {
	if (typeof text !== "string") return null;
	try {
		const raw: unknown = JSON.parse(text);
		if (raw && typeof raw === "object" && !Array.isArray(raw))
			return raw as Record<string, unknown>;
	} catch {
		// The same as any other text without an object in it.
	}
	return null;
}

/** A setting that cannot be stored still holds until the session ends. */
function save(what: string, text: string, write: Write, log: Log): void {
	try {
		write(text);
	} catch (error) {
		log(`cannot store ${what}: ${error}`);
	}
}
