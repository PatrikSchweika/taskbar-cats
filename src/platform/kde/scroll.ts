/**
 * How far a page of the settings popup scrolls.
 *
 * PageWheel.qml moves the page there. It stops on whole pixels of the screen, as
 * KDE's controls lose a line of theirs elsewhere. A touchpad sends steps smaller
 * than that, so what is asked for is kept apart from where the page is sent.
 */

/** Qt's numbers may come back a little different. */
const SAME = 0.001;

export class PageScroll {
	/** What was asked for, and where that sent the page. */
	private _asked = 0;
	private _sent = 0;

	/**
	 * Scroll on by this much.
	 *
	 * @param at where the page is.
	 * @param moving whether it is still on its way to where it was sent.
	 * @param max as far down as it goes.
	 * @param scale pixels of the screen to one of the page's.
	 * @returns where to send the page.
	 */
	by(
		pixels: number,
		at: number,
		moving: boolean,
		max: number,
		scale: number,
	): number {
		// Anywhere else, something other than this has moved it.
		const ours = moving || Math.abs(at - this._sent) < SAME;
		return this.to((ours ? this._asked : at) + pixels, max, scale);
	}

	/** Scroll to there. @see by */
	to(y: number, max: number, scale: number): number {
		this._asked = Math.max(0, Math.min(y, max));
		const last = Math.floor(Math.max(0, max) * scale);
		this._sent = Math.min(Math.round(this._asked * scale), last) / scale;
		return this._sent;
	}
}
