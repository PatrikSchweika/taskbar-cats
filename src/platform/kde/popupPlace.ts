/**
 * Where on the screen the settings popup goes.
 *
 * Beside the panel, and as near as it gets to where the tray icon usually is:
 * the right end of a panel along the top or the bottom, the lower end of one
 * down a side. Without a panel it is in the lower right corner.
 */
import type { Rect } from "../../core/types.js";
import type { Choice } from "./desktop.js";

const WIDTH = 480;
const HEIGHT = 640;
/** Between it and the edges of the screen, in logical pixels. */
const MARGIN = 16;
/** Between it and the panel. */
const GAP = 8;
/** With less room than this either way, it would be no use. */
const MIN = 160;

interface Room {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

/**
 * Across all screens. Null when there is no room for it at all. A hidden panel
 * counts as well, since it may come back while the popup is open.
 */
export function popupPlace({ screen, panel, edge }: Choice): Rect | null {
	const { x, y, w, h } = screen.rect;
	const all: Room = {
		left: x + MARGIN,
		top: y + MARGIN,
		right: x + w - MARGIN,
		bottom: y + h - MARGIN,
	};
	const beside = { ...all };
	if (panel) {
		const { frame } = panel;
		if (edge === "bottom") beside.bottom = frame.y - GAP;
		if (edge === "top") beside.top = frame.y + frame.h + GAP;
		if (edge === "right") beside.right = frame.x - GAP;
		if (edge === "left") beside.left = frame.x + frame.w + GAP;
	}
	const room = [beside, all].find(isEnough);
	if (!room) return null;
	const size = {
		w: Math.floor(Math.min(WIDTH, room.right - room.left)),
		h: Math.floor(Math.min(HEIGHT, room.bottom - room.top)),
	};
	return {
		x: Math.floor(room.right - size.w),
		y: edge === "top" ? Math.ceil(room.top) : Math.floor(room.bottom - size.h),
		...size,
	};
}

function isEnough({ left, top, right, bottom }: Room): boolean {
	return right - left >= MIN && bottom - top >= MIN;
}
