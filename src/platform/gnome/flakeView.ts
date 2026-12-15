import St from "gi://St";

import type { FlakeLook, FlakeView } from "../../core/types.js";

/**
 * A snowflake or a piece of confetti: a plain rectangle.
 *
 * Moved by translation rather than position. A new position makes Clutter lay
 * the overlay out again; a translation only redraws, which matters with dozens
 * of these moving on every tick inside the shell.
 */
export class GnomeFlakeView implements FlakeView {
	readonly actor: St.Widget;

	/** Sizes are in logical pixels; St scales CSS lengths for HiDPI. */
	constructor({ width, height, colour }: FlakeLook) {
		this.actor = new St.Widget({
			style_class: "taskbar-cats-flake",
			style: `width: ${width}px; height: ${height}px; background-color: ${colour};`,
			reactive: false, // never intercept clicks meant for the dock
			can_focus: false,
			track_hover: false,
			opacity: 0,
		});
	}

	place(x: number, y: number, opacity: number): void {
		this.actor.translation_x = x;
		this.actor.translation_y = y;
		this.actor.opacity = Math.round(opacity * 255);
	}

	destroy(): void {
		this.actor.destroy();
	}
}
