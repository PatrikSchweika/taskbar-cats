/**
 * A looping cat for the settings window.
 *
 * Every preview draws from one sprite set, the same kind the overlay uses, so
 * eight cats in the same look cost one set of images. Every preview pauses
 * while the window is hidden: a settings window left open behind something else
 * should not burn a timer per cat.
 */
import { PREVIEW_FRAME_MS } from "../../../core/sprites.js";
import type { WebSpriteSet } from "./sprites.js";

const live = new Set<SpritePreview>();
document.addEventListener("visibilitychange", () => {
	for (const preview of live) preview.syncPlayback();
});

export class SpritePreview {
	readonly element: HTMLImageElement;
	private readonly _sprites: WebSpriteSet;
	private readonly _animation: string;
	private readonly _still: boolean;
	private _look = "";
	private _index = 0;
	private _timer: ReturnType<typeof setInterval> | null = null;

	/**
	 * @param animation the one to loop, which `sprites` must have.
	 * @param still show its first frame and never move.
	 */
	constructor(
		sprites: WebSpriteSet,
		animation: string,
		size = 48,
		still = false,
	) {
		this._still = still;
		this._sprites = sprites;
		this._animation = animation;
		const element = document.createElement("img");
		element.className = "preview";
		element.alt = "";
		element.draggable = false;
		element.width = size;
		element.height = size;
		this.element = element;
		live.add(this);
		this.syncPlayback();
	}

	/** @param look the key of a look the sprite set has been told to wear. */
	setLook(look: string): void {
		if (look === this._look) return;
		this._look = look;
		this._show();
	}

	/** Run the timer only while there is someone to see it. */
	syncPlayback(): void {
		const shouldRun = live.has(this) && !document.hidden;
		if (shouldRun && !this._timer)
			this._timer = setInterval(() => {
				// A still one only waits for its look to be composed.
				if (!this._still) this._index++;
				this._show();
			}, PREVIEW_FRAME_MS);
		else if (!shouldRun && this._timer) {
			clearInterval(this._timer);
			this._timer = null;
		}
	}

	/** A look still being composed has no frames; the old one stays up. */
	private _show(): void {
		const frames = this._sprites.frames(this._look, this._animation);
		const frame = frames[this._index % frames.length];
		if (frame && this.element.src !== frame.src) this.element.src = frame.src;
	}

	destroy(): void {
		live.delete(this);
		this.syncPlayback();
		this.element.remove();
	}
}
