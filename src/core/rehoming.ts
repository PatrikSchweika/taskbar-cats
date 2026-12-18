/**
 * Rehoming a cat, with a few seconds to think better of it.
 *
 * The window draws {@link Rehoming.message} with an Undo beside it for as long
 * as there is one. Time is passed in, because not every platform has
 * setTimeout.
 */
import type { CatEditor } from "./catEditor.js";

/** How long the chance to undo a rehoming lasts. */
export const UNDO_MS = 8000;

/** Why no cat can be adopted. */
export const FULL_HOUSE = "Eight cats is a full house.";
/** Why a cat cannot be rehomed. */
export const LAST_CAT = "Your last cat can't be rehomed.";

/** Calls `fn` once, after `ms`. Returns what cancels it. */
export type After = (ms: number, fn: () => void) => () => void;

export class Rehoming {
	private readonly _editor: CatEditor;
	private readonly _after: After;
	private readonly _changed: () => void;
	private _message: string | null = null;
	private _cancel: (() => void) | null = null;

	/** @param changed is called whenever {@link message} is another one. */
	constructor(editor: CatEditor, after: After, changed: () => void) {
		this._editor = editor;
		this._after = after;
		this._changed = changed;
	}

	/** Who just left. While there is a message, {@link undo} works. */
	get message(): string | null {
		return this._message;
	}

	/** Let a cat go. False for the last one, and for one that is gone already. */
	rehome(id: string): boolean {
		if (!this._editor.canRehome) return false;
		this.drop();
		const cat = this._editor.rehome(id);
		if (!cat) return false;
		this._message = `${cat.name} found a new home.`;
		this._cancel = this._after(UNDO_MS, () => {
			this._cancel = null;
			this.drop();
			this._editor.forgetRehomed();
		});
		this._changed();
		return true;
	}

	/** Bring back the cat the message is about. */
	undo(): void {
		if (this._message === null) return;
		this.drop();
		this._editor.undo();
	}

	/**
	 * Take the message away, and the chance to undo with it. The editor is not made
	 * to forget the cat: {@link undo} still needs it, and to adopt or rehome another
	 * one does that anyway.
	 */
	drop(): void {
		if (this._message === null) return;
		this._cancel?.();
		this._cancel = null;
		this._message = null;
		this._changed();
	}
}
