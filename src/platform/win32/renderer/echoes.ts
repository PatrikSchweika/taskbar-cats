/**
 * Tells old news from new in a window that saves through another process.
 *
 * Every change is sent to main, which answers with all the settings as they are
 * then. While a change is on its way, what comes in was said before main heard
 * of it, and taking that at its word would undo the change.
 */
export class Echoes<T> {
	/** The changes not answered yet, oldest first. */
	private _sent: string[] = [];
	/** What main has, or will have once it has heard everything. */
	private _latest: string;

	constructor(value: T) {
		this._latest = JSON.stringify(value);
	}

	/** A change went out. One that changes nothing gets no answer. */
	sent(value: T): void {
		const json = JSON.stringify(value);
		if (json === this._latest) return;
		this._latest = json;
		this._sent.push(json);
	}

	/** Whether what came in is older than the last change that went out. */
	isOld(value: T): boolean {
		const json = JSON.stringify(value);
		this._sent = this._sent.slice(this._sent.indexOf(json) + 1);
		if (this._sent.length) return true;
		this._latest = json;
		return false;
	}
}
