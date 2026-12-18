/**
 * Which panel the cats live on, where its app buttons are, and when to hide.
 *
 * KWin knows every window and, for most, where the panel shows its button. It
 * does not say which panel that is, or whether the button is still there. All
 * of that is worked out here, from plain data, so that it is tested without
 * KWin. It runs on every tick.
 *
 * All positions are KWin's own: logical pixels, across all screens.
 */
import type { IconRect, Rect } from "../../core/types.js";

export interface ScreenFacts {
	name: string;
	rect: Rect;
}

export interface WindowFacts {
	id: string;
	/** The name of the screen it is on. */
	screen: string;
	/** A panel. */
	dock: boolean;
	/** An ordinary app window. */
	normal: boolean;
	hidden: boolean;
	minimized: boolean;
	fullScreen: boolean;
	/** On the current desktop and activity. */
	here: boolean;
	frame: Rect;
	/** Where a panel shows its button, or last did. */
	icon: Rect | null;
}

export interface DesktopFacts {
	/** The primary one first. */
	screens: ScreenFacts[];
	windows: WindowFacts[];
	pointer: { x: number; y: number };
	/**
	 * Whatever is open for a moment: menus, the launcher, messages, our own
	 * settings.
	 */
	popups: Rect[];
	/** A right-to-left desktop. */
	mirrored: boolean;
}

export interface Choice {
	screen: ScreenFacts;
	panel: WindowFacts | null;
	/** The one that panel is along. */
	edge: Edge | null;
	/** The panel, when it is along the bottom. */
	bar: Rect | null;
	/** Left to right. Empty unless there is a `bar`. */
	icons: IconRect[];
}

/** Anything smaller is not a button. Windows without one report 0 by 0. */
const MIN_BUTTON = 4;
/** A button this many times wider than tall has a title beside its icon. */
const TITLED = 1.5;

/** A panel this many times longer than thick shows which way it runs. */
const LONG = 2;
/**
 * Up to this many px count for nothing: a panel that is that far off has not
 * moved, and two edges whose distances differ by that are as near.
 */
const SAME = 1;

export type Edge = "bottom" | "top" | "left" | "right";

/** Where a panel was when its edge was worked out. */
interface Place {
	edge: Edge;
	screen: string;
	/** Its distance to that edge. */
	gap: number;
	/** Its size across that edge, which its content does not change. */
	thickness: number;
}

interface Panel {
	window: WindowFacts;
	screen: ScreenFacts;
	place: Place;
	/** Empty unless it is along the bottom. */
	icons: IconRect[];
}

// The facts come from QML, where nothing checks them against the types above.
// So these take what should not be there too.
type Unchecked<T> = T | null | undefined;

function finite(rect: Unchecked<Rect>): boolean {
	return !!rect && [rect.x, rect.y, rect.w, rect.h].every(Number.isFinite);
}

function hasSize({ w, h }: Rect): boolean {
	return w > 0 && h > 0;
}

function usableScreen(screen: Unchecked<ScreenFacts>): boolean {
	return !!screen && finite(screen.rect) && hasSize(screen.rect);
}

function usableWindow(window: Unchecked<WindowFacts>): boolean {
	return (
		!!window && finite(window.frame) && (!window.icon || finite(window.icon))
	);
}

function gapsOf(panel: Rect, screen: Rect): Record<Edge, number> {
	return {
		left: panel.x - screen.x,
		top: panel.y - screen.y,
		right: screen.x + screen.w - (panel.x + panel.w),
		bottom: screen.y + screen.h - (panel.y + panel.h),
	};
}

/**
 * The edge a panel is along, going by how it is now.
 *
 * The shape of a short one says little, as a panel that fits its content may be
 * wider than tall on any edge. It is along the edge it is nearest to. Tucked
 * into a corner it could be along either, and its shape has to do.
 */
function edgeOf(panel: Rect, gaps: Record<Edge, number>): Edge {
	const { w, h } = panel;
	const endGap = Math.min(gaps.top, gaps.bottom);
	const sideGap = Math.min(gaps.left, gaps.right);
	let lying = w > h;
	const isShort = w < h * LONG && h < w * LONG;
	if (isShort && Math.abs(endGap - sideGap) > SAME) lying = endGap < sideGap;
	if (lying) return gaps.bottom < gaps.top ? "bottom" : "top";
	return gaps.right < gaps.left ? "right" : "left";
}

/**
 * Where a panel is. As long as it only gets longer or shorter it stays at the
 * edge it was `before`, whatever its shape has come to look like.
 */
function placeOf(
	panel: Rect,
	screen: ScreenFacts,
	before: Place | undefined,
): Place {
	const gaps = gapsOf(panel, screen.rect);
	const at = (edge: Edge): Place => ({
		edge,
		screen: screen.name,
		gap: gaps[edge],
		thickness: edge === "bottom" || edge === "top" ? panel.h : panel.w,
	});
	if (before && before.screen === screen.name) {
		const now = at(before.edge);
		// The old place is kept, so that creeping away in small steps counts.
		if (
			Math.abs(now.gap - before.gap) <= SAME &&
			Math.abs(now.thickness - before.thickness) <= SAME
		)
			return before;
	}
	return at(edgeOf(panel, gaps));
}

function centreIsOn(button: Rect, panel: Rect): boolean {
	const x = button.x + button.w / 2;
	const y = button.y + button.h / 2;
	return (
		x >= panel.x &&
		x < panel.x + panel.w &&
		y >= panel.y &&
		y < panel.y + panel.h
	);
}

/** The part of a button that is its icon: cats claw that, and not the title. */
function iconPart(button: Rect, mirrored: boolean): Rect {
	const { x, y, w, h } = button;
	if (w <= h * TITLED) return { x, y, w, h };
	return { x: mirrored ? x + w - h : x, y, w: h, h };
}

/** The app buttons on a panel, left to right. */
function buttonsOn(
	panel: Rect,
	windows: readonly WindowFacts[],
	mirrored: boolean,
): IconRect[] {
	// By position, as the windows of a group all report the group's one button.
	const found = new Map<string, { id: string; icon: Rect }>();
	for (const { id, normal, here, icon } of windows) {
		// A window on another desktop keeps the place its button had, though the
		// panel no longer shows it.
		if (!normal || !here || !icon) continue;
		if (icon.w < MIN_BUTTON || icon.h < MIN_BUTTON) continue;
		if (!centreIsOn(icon, panel)) continue;
		const place = `${icon.x},${icon.y}`;
		// A cat finds the button it claws again by its handle. The smallest id is
		// the same in whatever order the windows come, and no other button has it.
		const known = found.get(place);
		if (!known || id < known.id) found.set(place, { id, icon });
	}
	return [...found.values()]
		.map(({ id, icon }) => ({
			...iconPart(icon, mirrored),
			handle: id,
			logicalSize: Math.round(Math.min(icon.w, icon.h)),
		}))
		.sort((a, b) => a.x - b.x || a.y - b.y);
}

function panelsOf(
	screens: readonly ScreenFacts[],
	windows: readonly WindowFacts[],
	mirrored: boolean,
	before: ReadonlyMap<string, Place>,
): Panel[] {
	const panels: Panel[] = [];
	for (const window of windows) {
		if (!window.dock || !hasSize(window.frame)) continue;
		const screen = screens.find(({ name }) => name === window.screen);
		if (!screen) continue;
		const place = placeOf(window.frame, screen, before.get(window.id));
		// The cats walk along the bottom of the screen, where buttons on any
		// other edge are out of their reach.
		const icons =
			place.edge === "bottom" ? buttonsOn(window.frame, windows, mirrored) : [];
		panels.push({ window, screen, place, icons });
	}
	return panels;
}

/**
 * What has to change for a new choice. Not a panel's size, as one that fits its
 * content gets wider with every app, and not whether it is hidden. Panels are
 * sorted, because KWin's order of windows may change when one is raised.
 */
function layoutOf(
	screens: readonly ScreenFacts[],
	panels: readonly Panel[],
): string {
	return JSON.stringify([
		screens.map(({ name, rect }) => [name, rect.x, rect.y, rect.w, rect.h]),
		panels
			.map(({ window, place }) =>
				JSON.stringify([window.id, place.screen, place.edge]),
			)
			.sort(),
	]);
}

/**
 * One along the bottom, then the most buttons, then the earliest screen. The id
 * settles the rest, so that KWin's order of windows does not.
 */
function best(
	panels: readonly Panel[],
	screens: readonly ScreenFacts[],
): Panel | null {
	const isBottom = (panel: Panel) => Number(panel.place.edge === "bottom");
	const [first] = [...panels].sort(
		(a, b) =>
			isBottom(b) - isBottom(a) ||
			b.icons.length - a.icons.length ||
			screens.indexOf(a.screen) - screens.indexOf(b.screen) ||
			(a.window.id < b.window.id ? -1 : 1),
	);
	return first ?? null;
}

/**
 * Picks the panel, and keeps to it until panels or screens change, so that
 * opening and closing apps never moves the cats to another screen.
 */
export class PanelPicker {
	private _layout: string | null = null;
	private _panelId: string | null = null;
	/** Chosen without any buttons to go by, as right after login. */
	private _provisional = false;
	/** By panel id. Only of panels there were on the last tick. */
	private _places = new Map<string, Place>();

	/** Null when there is no usable screen. */
	pick(facts: DesktopFacts): Choice | null {
		const screens = facts.screens.filter(usableScreen);
		if (!screens.length) {
			this._layout = null;
			this._places.clear();
			return null;
		}
		const windows = facts.windows.filter(usableWindow);
		const panels = panelsOf(screens, windows, facts.mirrored, this._places);
		this._places = new Map(
			panels.map(({ window, place }) => [window.id, place]),
		);

		const layout = layoutOf(screens, panels);
		const anyButtons = panels.some(({ icons }) => icons.length > 0);
		if (layout !== this._layout || (this._provisional && anyButtons)) {
			this._layout = layout;
			this._panelId = best(panels, screens)?.window.id ?? null;
			this._provisional = !anyButtons;
		}

		const panel = panels.find(({ window }) => window.id === this._panelId);
		if (!panel)
			return {
				screen: screens[0],
				panel: null,
				edge: null,
				bar: null,
				icons: [],
			};
		return {
			screen: panel.screen,
			panel: panel.window,
			edge: panel.place.edge,
			bar: panel.place.edge === "bottom" ? panel.window.frame : null,
			icons: panel.icons,
		};
	}
}

/**
 * Whether the cats have to go: their panel is hidden, or something fullscreen
 * is on their screen.
 */
export function mustHide(choice: Choice, facts: DesktopFacts): boolean {
	if (choice.panel?.hidden) return true;
	return facts.windows.some(
		(window) =>
			usableWindow(window) &&
			window.fullScreen &&
			!window.minimized &&
			window.here &&
			window.screen === choice.screen.name,
	);
}
