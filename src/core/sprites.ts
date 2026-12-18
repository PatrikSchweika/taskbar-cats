/**
 * The sprite manifest, and the rules for reading it, without any file I/O.
 *
 * Cat frames live at assets/cats/fur/<animation>_<n>.svg, and those of a cat
 * with another tail at assets/cats/tails/<tail>/<animation>_<n>.svg;
 * core/looks.ts colours them for every coat. What a cat can wear is at
 * assets/cats/accessories/<name>/<animation>_<n>.svg, and the props (beds,
 * scratching posts, the mouse) at assets/cats/props/<name>_<n>.svg. All are
 * described by assets/cats/manifest.json, so no platform has to guess
 * frame counts. GNOME loads those paths through Gio; the Windows renderer
 * fetches them as URLs. Only the loading differs, so only the loading is
 * platform code.
 */

export interface SpriteManifest {
	/** The fixed palettes on offer, in the order Auto takes turns through them. */
	palettes: string[];
	animations: Record<string, number>;
	/**
	 * Frame counts for the props, which have no coat. Optional so a manifest
	 * from before props existed still loads — the cats then simply have no
	 * furniture to use.
	 */
	props?: Record<string, number>;
	/** What a cat can wear, drawn for every animation. Optional like props. */
	accessories?: string[];
	/** The tails besides the regular one. Optional like props. */
	tails?: string[];
}

/** The directory under the sprite root that holds the cats with a regular tail. */
const FUR_DIR = "fur";

/** The directory under the sprite root that holds the prop frames. */
export const PROPS_DIR = "props";

/** The directory under the sprite root that holds the accessory frames. */
export const ACCESSORIES_DIR = "accessories";

/** The directory under the sprite root that holds the cats with other tails. */
export const TAILS_DIR = "tails";

/** The animation every unknown state falls back to. */
export const FALLBACK_ANIMATION = "idle";

export function isSpriteManifest(value: unknown): value is SpriteManifest {
	if (!value || typeof value !== "object") return false;
	const m = value as Partial<SpriteManifest>;
	const counts = (table: unknown): boolean =>
		!!table &&
		typeof table === "object" &&
		Object.values(table).every((n) => typeof n === "number");
	const names = (list: unknown): boolean =>
		Array.isArray(list) && list.every((p) => typeof p === "string");
	return (
		names(m.palettes) &&
		counts(m.animations) &&
		(m.props === undefined || counts(m.props)) &&
		(m.accessories === undefined || names(m.accessories)) &&
		(m.tails === undefined || names(m.tails))
	);
}

export function parseManifest(text: string, where: string): SpriteManifest {
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch (e) {
		throw new Error(`taskbar-cats: ${where} is not valid JSON: ${e}`);
	}
	if (!isSpriteManifest(parsed))
		throw new Error(`taskbar-cats: ${where} is not a sprite manifest`);
	return parsed;
}

/**
 * The relative path of one cat frame, in the layout the generator writes.
 *
 * @param tail null for the regular one.
 */
export function furPath(
	tail: string | null,
	animation: string,
	frame: number,
): string {
	const dir = tail ? `${TAILS_DIR}/${tail}` : FUR_DIR;
	return `${dir}/${animation}_${frame}.svg`;
}

/** The relative path of one accessory frame. */
export function accessoryPath(
	name: string,
	animation: string,
	frame: number,
): string {
	return `${ACCESSORIES_DIR}/${name}/${animation}_${frame}.svg`;
}

/** The relative path of one prop frame. */
export function propFramePath(name: string, frame: number): string {
	return `${PROPS_DIR}/${name}_${frame}.svg`;
}

// Arrays, and not generators, which crash KDE's window manager in Qt 6.10. See
// usesGenerators() in tools/kde.ts.

/** Every (animation, frame) the manifest promises of each tail. */
export function eachFrame(
	manifest: SpriteManifest,
): { animation: string; frame: number }[] {
	return Object.entries(manifest.animations).flatMap(([animation, count]) =>
		Array.from({ length: count }, (_, frame) => ({ animation, frame })),
	);
}

/** Every (prop, frame) the manifest promises. */
export function eachPropFrame(
	manifest: SpriteManifest,
): { name: string; frame: number }[] {
	return Object.entries(manifest.props ?? {}).flatMap(([name, count]) =>
		Array.from({ length: count }, (_, frame) => ({ name, frame })),
	);
}

/** How long each preview frame is shown in the settings UIs. */
export const PREVIEW_FRAME_MS = 125;

/**
 * The animation a settings preview loops through. Walk is the one that reads as
 * "a cat" at a glance; idle stands in when a manifest has no walk.
 */
export function previewAnimation(
	manifest: SpriteManifest,
	animation = "walk",
): { name: string; count: number } {
	const name = manifest.animations[animation] ? animation : FALLBACK_ANIMATION;
	return { name, count: manifest.animations[name] ?? 0 };
}

/**
 * The frames shown as they were committed, loaded by a platform.
 *
 * That is the props, and the cat's bare fur: a plain cat with a regular tail,
 * which stands in for a look that could not be composed. An unknown animation
 * falls back to idle so a new state can never blank a cat out.
 */
export class FrameTable<H> {
	readonly palettes: readonly string[];
	readonly animations: Record<string, number>;
	readonly props: Record<string, number>;
	private readonly _frames: Map<string, H[]>;
	private readonly _props: Map<string, H[]>;

	constructor(manifest: SpriteManifest, load: (path: string) => H) {
		this.palettes = manifest.palettes;
		this.animations = manifest.animations;
		this.props = manifest.props ?? {};
		this._frames = new Map();
		for (const { animation, frame } of eachFrame(manifest))
			push(this._frames, animation, () =>
				load(furPath(null, animation, frame)),
			);
		this._props = new Map();
		for (const { name, frame } of eachPropFrame(manifest))
			push(this._props, name, () => load(propFramePath(name, frame)));
	}

	frames(animation: string): readonly H[] {
		return (
			this._frames.get(animation) ?? this._frames.get(FALLBACK_ANIMATION) ?? []
		);
	}

	/** Frames for one prop; empty when the install has no such prop. */
	propFrames(name: string): readonly H[] {
		return this._props.get(name) ?? [];
	}

	destroy(): void {
		this._frames.clear();
		this._props.clear();
	}
}

function push<H>(table: Map<string, H[]>, key: string, make: () => H): void {
	let list = table.get(key);
	if (!list) {
		list = [];
		table.set(key, list);
	}
	list.push(make());
}
