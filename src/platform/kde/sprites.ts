/**
 * The cats' frames, as `data:` URLs that a QML Image can show.
 *
 * QML may not read local files, so the art comes as text, and reading it costs
 * nothing. Composing a look from it is another matter, and is spread out over
 * many frames.
 */
import type { Look } from "../../core/looks.js";
import {
	FALLBACK_ANIMATION,
	FrameTable,
	type SpriteManifest,
} from "../../core/sprites.js";
import type { SpriteSource } from "../../core/types.js";
import { Wardrobe } from "../../core/wardrobe.js";

/** What the generated assets.mjs holds. */
export interface Art {
	manifest: SpriteManifest;
	/** Every picture's SVG text, by its path in assets/cats. */
	svgs: Readonly<Record<string, string>>;
}

/**
 * How many pictures are composed or encoded per frame, at most. On a fast
 * machine that takes under 1 ms, and eight cats are dressed in two seconds.
 */
export const JOBS_PER_FRAME = 4;
/** When no other is started, which leaves half of a frame to everything else. */
export const BUDGET_MS = 8;

/** Pixels across every picture. */
const GRID = 32;

/**
 * How large to have Qt draw a picture, before it is enlarged to the cat's size.
 *
 * Qt draws an SVG at this size times the screen's scale. Where a pixel of the
 * art then covers part of a pixel there, its edge shows as a faint line. So the
 * size is one that makes them whole, which on an unusual scale is too large, and
 * the lines are few instead.
 */
export function drawnSize(scale: number): number {
	const times = [1, 2].find((n) => Number.isInteger(n * scale)) ?? 4;
	return GRID * times;
}

function dataUrl(svg: string): string {
	return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export class Sprites implements SpriteSource {
	private readonly _table: FrameTable<string>;
	private readonly _wardrobe: Wardrobe<string>;
	/** Any of the animations: a look gets all of them at once. */
	private readonly _anyAnimation: string;
	/** The keys of the looks being worn. */
	private _worn: string[] = [];

	/**
	 * Throws when the plain art, which stands in for all other, is not whole.
	 *
	 * @param later does a job when there is time for it.
	 */
	constructor(
		{ manifest, svgs }: Art,
		later: <T>(job: () => T) => Promise<T>,
		onError: (error: unknown) => void,
	) {
		const read = (path: string): string => {
			const svg = svgs[path];
			if (!svg) throw new Error(`there is no picture ${path}`);
			return svg;
		};
		this._table = new FrameTable(manifest, (path) => dataUrl(read(path)));
		this._anyAnimation =
			Object.keys(manifest.animations)[0] ?? FALLBACK_ANIMATION;
		this._wardrobe = new Wardrobe(
			this._table,
			{
				read: (path) => new Promise((resolve) => resolve(read(path))),
				// Encoding a picture takes as long as composing it.
				make: (_key, _file, svg) => later(() => dataUrl(svg)),
				run: later,
			},
			onError,
		);
	}

	wear(looks: readonly Look[]): void {
		this._worn = looks.map((look) => look.key);
		this._wardrobe.wear(looks);
	}

	frames(look: string, animation: string): readonly string[] {
		return this._wardrobe.frames(look, animation);
	}

	propFrames(name: string): readonly string[] {
		return this._table.propFrames(name);
	}

	/** Whether any look is still being made. */
	get dressing(): boolean {
		return this._worn.some((key) => !this.isWhole(key));
	}

	/** Whether a look has its pictures. */
	isWhole(look: string): boolean {
		return this._wardrobe.frames(look, this._anyAnimation).length > 0;
	}

	destroy(): void {
		this._worn = [];
		this._wardrobe.destroy();
		this._table.destroy();
	}
}
