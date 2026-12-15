/**
 * Sprite loading for the overlay window.
 *
 * The frames are the same SVG files the GNOME extension uses, loaded as <img>
 * elements from the bundle scheme main serves the overlay from. The manifest
 * listing them arrives over IPC, already parsed and already validated.
 *
 * A composed look has no file: its frames are data: URLs, which both documents'
 * CSP allows for images and nothing else.
 */

import type { Look } from "../../../core/looks.js";
import type { SpriteManifest } from "../../../core/sprites.js";
import { FrameTable } from "../../../core/sprites.js";
import type { SpriteSource } from "../../../core/types.js";
import { type LookIO, Wardrobe } from "../../../core/wardrobe.js";

/** Where the frames sit relative to the overlay document. */
const ASSET_ROOT = "../../../assets/cats";

const LOOK_IO: LookIO<HTMLImageElement> = {
	read: async (path) => {
		const response = await fetch(`${ASSET_ROOT}/${path}`);
		if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
		return response.text();
	},
	make: async (_key, _file, svg) => {
		const image = new Image();
		image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
		await image.decode();
		return image;
	},
};

export class WebSpriteSet implements SpriteSource {
	private readonly _table: FrameTable<HTMLImageElement>;
	private readonly _wardrobe: Wardrobe<HTMLImageElement>;

	private constructor(table: FrameTable<HTMLImageElement>) {
		this._table = table;
		this._wardrobe = new Wardrobe(table, LOOK_IO, (e) =>
			console.error("taskbar-cats: cannot dress a cat", e),
		);
	}

	static async load(manifest: SpriteManifest): Promise<WebSpriteSet> {
		const table = new FrameTable(manifest, (relative) => {
			const image = new Image();
			image.src = `${ASSET_ROOT}/${relative}`;
			return image;
		});

		// Wait for the frames to decode. Without this the first few ticks would
		// assign a src that is not in cache yet and the cats would flicker in.
		const decoded = (images: readonly HTMLImageElement[]) =>
			Promise.all(
				images.map((image) =>
					image.decode().catch(() => {
						// A frame that will not decode is a broken install, not a
						// reason to show nothing.
					}),
				),
			);
		await Promise.all([
			...manifest.palettes.flatMap((palette) =>
				Object.keys(manifest.animations).map((animation) =>
					decoded(table.frames(palette, animation)),
				),
			),
			...Object.keys(manifest.props ?? {}).map((name) =>
				decoded(table.propFrames(name)),
			),
		]);

		return new WebSpriteSet(table);
	}

	get palettes(): readonly string[] {
		return this._table.palettes;
	}

	wear(looks: readonly Look[]): void {
		this._wardrobe.wear(looks);
	}

	frames(look: string, animation: string): readonly HTMLImageElement[] {
		return this._wardrobe.frames(look, animation);
	}

	propFrames(name: string): readonly HTMLImageElement[] {
		return this._table.propFrames(name);
	}
}
