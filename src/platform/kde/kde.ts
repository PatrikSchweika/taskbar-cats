/**
 * The one module QML imports.
 *
 * The polyfills come first and have to stay first: modules run in the order
 * they are imported, and src/core/ needs them. The build checks it.
 */
import "./polyfills.js";
import { App, type Host } from "./app.js";
import { manifest, svgs } from "./assets.js";
import { CROWD, FAULT } from "./build.js";

export { ARRANGE_HINT } from "../../core/arrange.js";
export { CAT_SIZE_MAX, CAT_SIZE_MIN, NAME_MAX } from "../../core/cats.js";
export { isColour } from "../../core/coat.js";
export { ACTIVE_INTERVAL_MS } from "../../core/colony.js";
export { AUTO_POSITION } from "../../core/config.js";
export { FULL_HOUSE, LAST_CAT } from "../../core/rehoming.js";
export { PREVIEW_FRAME_MS } from "../../core/sprites.js";
export { Alarms } from "./alarms.js";
export { toolbarPlace } from "./arranging.js";
export { DEBUG, VERSION } from "./build.js";
export { follow, toHex, toHsv } from "./colour.js";
export { TickGuard } from "./guard.js";
export { Meter } from "./meter.js";
export { anyPage, CHOICES, SIZE_ROW } from "./page.js";
export { keyOf, updateKeys } from "./rows.js";
export { notchDelta, PageScroll } from "./scroll.js";
export { ShortcutKey } from "./shortcutKey.js";
export { drawnSize } from "./sprites.js";

/** Starts the cats. @param host what only QML can do. */
export function createApp(
	host: Omit<Host, "art" | "flags">,
	stored: { settings: string; buttons: string },
): App {
	return new App(
		{
			...host,
			art: { manifest, svgs },
			flags: { crowd: CROWD, fault: FAULT },
		},
		stored,
	);
}
