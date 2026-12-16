/**
 * The cats in GSettings: a list of strings, each one cat as JSON, so however
 * many cats a change touches it is a single write.
 *
 * Used by the extension and by its preferences, which are separate programs.
 */
import type Gio from "gi://Gio";

import {
	CATS_KEY,
	type CatRecord,
	decodeCats,
	encodeCats,
	readCats,
} from "../../core/cats.js";
import {
	ARRANGE_KEY,
	BOOL_SETTINGS,
	convertFollowPointer,
} from "../../core/config.js";

/**
 * The stored cats. The first time after an update there are none yet: they are
 * made from the settings of older versions, and stored. Those are left as they
 * are.
 */
export function loadCats(settings: Gio.Settings): CatRecord[] {
	const { cats, converted } = readCats({
		...changedSettings(settings),
		[CATS_KEY]: decodeCats(settings.get_strv(CATS_KEY)),
	});
	if (converted) saveCats(settings, cats);
	return cats;
}

/**
 * What the user has changed, leaving out defaults: with nothing in here, this
 * is a new install.
 */
function changedSettings(settings: Gio.Settings): Record<string, unknown> {
	const changed: Record<string, unknown> = {};
	for (const key of settings.settings_schema.list_keys()) {
		// Not a preference, and written by the extension itself.
		if (key === ARRANGE_KEY) continue;
		const value = settings.get_user_value(key);
		if (value) changed[key] = value.deepUnpack();
	}
	return changed;
}

/**
 * Switch follow-pointer off, once, for someone whose cats ignored the pointer
 * before there was such a switch. Call it before reading that setting.
 */
export function loadFollowPointer(settings: Gio.Settings): void {
	const { key } = BOOL_SETTINGS.followPointer;
	if (settings.get_user_value(key)) return;
	if (!convertFollowPointer(changedSettings(settings)))
		settings.set_boolean(key, false);
}

export function saveCats(
	settings: Gio.Settings,
	cats: readonly CatRecord[],
): void {
	settings.set_strv(CATS_KEY, encodeCats(cats));
}
