import Gio from "gi://Gio";
import GLib from "gi://GLib";

import type { Look } from "../../core/looks.js";
import {
	FrameTable,
	parseManifest,
	type SpriteManifest,
} from "../../core/sprites.js";
import type { SpriteSource } from "../../core/types.js";
import { Wardrobe } from "../../core/wardrobe.js";
import { lookFiles } from "./lookFiles.js";

/**
 * Loads the generated sprite frames and hands out Gio.FileIcons.
 *
 * Gio.FileIcon objects are created once at enable time; St's texture cache
 * dedupes the pixel data behind them, which makes advancing a frame just a
 * property assignment. Which frames exist, and which animation an unknown
 * state falls back to, is core logic — this class only does the I/O.
 */
export class SpriteSet implements SpriteSource {
	private readonly _table: FrameTable<Gio.Icon>;
	private readonly _wardrobe: Wardrobe<Gio.Icon>;
	private readonly _composing = new Gio.Cancellable();

	/**
	 * Read the manifest without blocking the shell, then hand over the sprites.
	 *
	 * `done` is never called once `cancellable` is cancelled, nor if the
	 * manifest cannot be read, which is logged instead.
	 */
	static load(
		extensionPath: string,
		cancellable: Gio.Cancellable,
		done: (sprites: SpriteSet) => void,
	): void {
		const root = GLib.build_filenamev([extensionPath, "assets", "cats"]);
		const manifestPath = GLib.build_filenamev([root, "manifest.json"]);
		const file = Gio.File.new_for_path(manifestPath);
		file.load_contents_async(cancellable, (_file, result) => {
			if (cancellable.is_cancelled()) return;
			let sprites: SpriteSet;
			try {
				const [, bytes] = file.load_contents_finish(result);
				const text = new TextDecoder().decode(bytes);
				sprites = new SpriteSet(root, parseManifest(text, manifestPath));
			} catch (e) {
				logError(e as Error, `taskbar-cats: cannot load ${manifestPath}`);
				return;
			}
			done(sprites);
		});
	}

	private constructor(root: string, manifest: SpriteManifest) {
		this._table = new FrameTable(manifest, (relative) =>
			Gio.FileIcon.new(
				Gio.File.new_for_path(GLib.build_filenamev([root, relative])),
			),
		);
		this._wardrobe = new Wardrobe(
			this._table,
			lookFiles(root, this._composing),
			(e) => logError(e as Error, "taskbar-cats: cannot dress a cat"),
		);
	}

	get palettes(): readonly string[] {
		return this._table.palettes;
	}

	get animations(): Record<string, number> {
		return this._table.animations;
	}

	wear(looks: readonly Look[]): void {
		this._wardrobe.wear(looks);
	}

	frames(look: string, animation: string): readonly Gio.Icon[] {
		return this._wardrobe.frames(look, animation);
	}

	propFrames(name: string): readonly Gio.Icon[] {
		return this._table.propFrames(name);
	}

	destroy(): void {
		this._wardrobe.destroy();
		this._composing.cancel();
		this._table.destroy();
	}
}
