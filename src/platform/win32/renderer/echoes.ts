/**
 * Tells old news from new in a window that saves through another process.
 *
 * Every change is sent to main, which answers with the settings as they are
 * then. While the user makes a second change, the answer to the first is still
 * on its way, and taking it at its word would undo the second.
 */
export class Echoes<T> {
	private _sent: string[] = [];

	/** A change went out. */
	sent(value: T): void {
		this._sent.push(JSON.stringify(value));
	}

	/** Whether what came in is the answer to a change made before the last. */
	isOld(value: T): boolean {
		const at = this._sent.indexOf(JSON.stringify(value));
		// Not ours, so it was changed elsewhere and whatever we sent is history.
		this._sent = at < 0 ? [] : this._sent.slice(at + 1);
		return this._sent.length > 0;
	}
}
