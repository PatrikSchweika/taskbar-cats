/**
 * The looks the cats are wearing, composed when first worn and then kept.
 *
 * Composing reads a few dozen small files, so it happens once per look and in
 * the background, never per tick. Until a look is whole it has no frames, and a
 * cat with no frames to show keeps the ones it has: a change of coat arrives
 * all at once a moment later rather than flashing something in between.
 */
import { composeFrame, isStock, type Look, lookPaths } from "./looks.js";
import { FALLBACK_ANIMATION, type FrameTable } from "./sprites.js";

/** What composing needs from a platform. */
export interface LookIO<H> {
	/** The text of a committed sprite, by its path under the sprite root. */
	read(path: string): Promise<string>;
	/**
	 * Turn a composed SVG into something a view can show.
	 * @param key the look's key, unique to it and safe as a directory name.
	 * @param file the frame's own file name, like `walk_0.svg`.
	 */
	make(key: string, file: string, svg: string): Promise<H>;
}

interface Outfit<H> {
	look: Look;
	/** By animation; null while it is being made. */
	frames: Map<string, H[]> | null;
}

export class Wardrobe<H> {
	private readonly _stock: FrameTable<H>;
	private readonly _io: LookIO<H>;
	private readonly _onError: (error: unknown) => void;
	private readonly _outfits = new Map<string, Outfit<H>>();
	/** Files read for the looks being made now, which often share some. */
	private readonly _texts = new Map<string, Promise<string>>();
	private _making = 0;

	constructor(
		stock: FrameTable<H>,
		io: LookIO<H>,
		onError: (error: unknown) => void,
	) {
		this._stock = stock;
		this._io = io;
		this._onError = onError;
	}

	/** Start on any look that is new, and drop the ones nobody wears now. */
	wear(looks: readonly Look[]): void {
		const wanted = new Set(looks.map((look) => look.key));
		for (const key of [...this._outfits.keys()])
			if (!wanted.has(key)) this._outfits.delete(key);
		for (const look of looks) {
			if (isStock(look) || this._outfits.has(look.key)) continue;
			const outfit: Outfit<H> = { look, frames: null };
			this._outfits.set(look.key, outfit);
			void this._make(outfit);
		}
	}

	/** Frames for one animation of a look; empty while it is being made. */
	frames(key: string, animation: string): readonly H[] {
		const outfit = this._outfits.get(key);
		if (!outfit) return this._stock.frames(key, animation);
		return (
			outfit.frames?.get(animation) ??
			outfit.frames?.get(FALLBACK_ANIMATION) ??
			[]
		);
	}

	destroy(): void {
		this._outfits.clear();
		this._texts.clear();
	}

	private async _make(outfit: Outfit<H>): Promise<void> {
		const { look } = outfit;
		this._making++;
		try {
			outfit.frames = new Map(
				await Promise.all(
					Object.entries(this._stock.animations).map(
						async ([animation, count]): Promise<[string, H[]]> => [
							animation,
							await Promise.all(
								Array.from({ length: count }, (_, frame) =>
									this._makeFrame(look, animation, frame),
								),
							),
						],
					),
				),
			);
		} catch (e) {
			// Dropped or destroyed while it was being made: nobody is waiting.
			if (this._outfits.get(look.key) !== outfit) return;
			this._onError(e);
			// Undressed beats invisible.
			outfit.frames = new Map(
				Object.keys(this._stock.animations).map((animation) => [
					animation,
					[...this._stock.frames(look.palette, animation)],
				]),
			);
		} finally {
			if (--this._making === 0) this._texts.clear();
		}
	}

	private async _makeFrame(
		look: Look,
		animation: string,
		frame: number,
	): Promise<H> {
		const { base, layers } = lookPaths(look, animation, frame);
		const [fur, ...worn] = await Promise.all(
			[base, ...layers].map((path) => this._read(path)),
		);
		return this._io.make(
			look.key,
			`${animation}_${frame}.svg`,
			composeFrame(look, fur ?? "", worn),
		);
	}

	private _read(path: string): Promise<string> {
		let text = this._texts.get(path);
		if (!text) {
			text = this._io.read(path);
			this._texts.set(path, text);
		}
		return text;
	}
}
