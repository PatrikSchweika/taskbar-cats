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
	LEGACY_CAT_KEYS,
	readCats,
} from "../../core/cats.js";

/**
 * The stored cats. The first time after an update there are none yet: they are
 * made from the settings of older versions, and stored. Those are left as they
 * are.
 */
export function loadCats(settings: Gio.Settings): CatRecord[] {
	const src: Record<string, unknown> = {
		[CATS_KEY]: decodeCats(settings.get_strv(CATS_KEY)),
	};
	const { count, sizes, ...lists } = LEGACY_CAT_KEYS;
	src[count] = settings.get_int(count);
	src[sizes] = settings.get_value(sizes).deepUnpack();
	for (const key of Object.values(lists)) src[key] = settings.get_strv(key);

	const { cats, converted } = readCats(src);
	if (converted) saveCats(settings, cats);
	return cats;
}

export function saveCats(
	settings: Gio.Settings,
	cats: readonly CatRecord[],
): void {
	settings.set_strv(CATS_KEY, encodeCats(cats));
}
