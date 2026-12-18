/**
 * The looks the cats are wearing, composed when first worn and then kept.
 *
 * Composing reads a few dozen small files, so it happens once per look and in
 * the background, never per tick. Until a look is whole it has no frames, and a
 * cat with no frames to show keeps the ones it has: a change of coat arrives
 * all at once a moment later rather than flashing something in between.
 */
import { composeFrame, type Look, lookPaths } from "./looks.js";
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
	/**
	 * Compose one frame when there is time for it, for a platform that must not
	 * be held up by many at once. Without this, each is composed as soon as its
	 * files are read.
	 */
	run?<T>(job: () => T): Promise<T>;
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
			if (this._outfits.has(look.key)) continue;
			const outfit: Outfit<H> = { look, frames: null };
			this._outfits.set(look.key, outfit);
			void this._make(outfit);
		}
	}

	/**
	 * Frames for one animation of a look; empty while it is being made, and for
	 * a look nobody wears.
	 */
	frames(key: string, animation: string): readonly H[] {
		const frames = this._outfits.get(key)?.frames;
		return frames?.get(animation) ?? frames?.get(FALLBACK_ANIMATION) ?? [];
	}

	destroy(): void {
		this._outfits.clear();
		this._texts.clear();
	}

	// No async functions here or in what this calls: in Qt 6.10 they crash KDE's
	// window manager. See usesGenerators() in tools/kde.ts.
	private _make(outfit: Outfit<H>): Promise<void> {
		this._making++;
		const done = () => {
			if (--this._making === 0) this._texts.clear();
		};
		return Promise.all(
			Object.entries(this._stock.animations).map(([animation, count]) =>
				Promise.all(
					Array.from({ length: count }, (_, frame) =>
						this._makeFrame(outfit, animation, frame),
					),
				).then((frames): [string, H[]] => [animation, frames]),
			),
		)
			.then((frames) => {
				outfit.frames = new Map(frames);
			})
			.catch((e) => {
				// Dropped or destroyed while it was being made: nobody is waiting.
				if (!this._isWorn(outfit)) return;
				this._onError(e);
				// A plain cat beats an invisible one.
				outfit.frames = new Map(
					Object.keys(this._stock.animations).map((animation) => [
						animation,
						[...this._stock.frames(animation)],
					]),
				);
			})
			.then(done, (e) => {
				done();
				throw e;
			});
	}

	private _makeFrame(
		outfit: Outfit<H>,
		animation: string,
		frame: number,
	): Promise<H> {
		const { look } = outfit;
		// In here, anything thrown while starting on it fails the promise.
		const texts = new Promise<string[]>((resolve) => {
			const { base, layers } = lookPaths(look, animation, frame);
			resolve(Promise.all([base, ...layers].map((path) => this._read(path))));
		});
		return texts
			.then(([fur, ...worn]) => {
				const compose = () => composeFrame(look, fur ?? "", worn);
				if (!this._io.run) return compose();
				return this._io.run(() => {
					// It may have been taken off while this waited for its turn.
					if (!this._isWorn(outfit)) throw new Error("nobody wears it");
					return compose();
				});
			})
			.then((svg) => this._io.make(look.key, `${animation}_${frame}.svg`, svg));
	}

	private _isWorn(outfit: Outfit<H>): boolean {
		return this._outfits.get(outfit.look.key) === outfit;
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
