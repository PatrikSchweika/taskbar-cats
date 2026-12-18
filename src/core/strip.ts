/**
 * How tall the strip is that the cats are drawn in, where that is a window of
 * its own.
 */
import { CAT_SIZE_MAX } from "./cats.js";

/** Head-room above the cats so a tall sprite is never clipped. */
export const STRIP_SLACK = 24;
/** Room above the tallest cat for its name tag. */
export const NAME_TAG_ROOM = 24;

/**
 * The strip's height: the taskbar or panel, the tallest cat, and room for a tag.
 */
export function stripHeight(barH: number, monitorH: number): number {
	return Math.min(
		monitorH,
		Math.round(barH + CAT_SIZE_MAX + STRIP_SLACK + NAME_TAG_ROOM),
	);
}
