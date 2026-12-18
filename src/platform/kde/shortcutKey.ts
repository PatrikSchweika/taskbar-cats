/**
 * Keeps a shortcut that is held down from switching something on and off.
 *
 * KWin asks for the shortcut's action again and again while its keys are held:
 * after 600 ms, and then 25 times a second, unless the user chose other times.
 * It does not say that they are repeats, and the cats would flicker.
 *
 * One case is beyond this: keys let go between the first repeat and the second,
 * so about 600 to 640 ms after they went down. That looks just like two presses
 * 600 ms apart, which people do make, and so it switches twice.
 */

/** Sooner than this after another, it is the keyboard and not a hand. */
const REPEAT_MS = 150;

export class ShortcutKey {
	private _last = Number.NEGATIVE_INFINITY;
	/** How many in a row came too soon. */
	private _soon = 0;

	/**
	 * Whether to do what the shortcut is for. Call it each time KWin asks.
	 *
	 * The first one that comes too soon still counts: it shows that the one before
	 * it was a repeat as well, and takes that back.
	 *
	 * @param now in milliseconds.
	 */
	counts(now: number): boolean {
		this._soon = now - this._last < REPEAT_MS ? this._soon + 1 : 0;
		this._last = now;
		return this._soon < 2;
	}
}
