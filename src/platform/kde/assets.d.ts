/**
 * The art, as one module: QML may not read local files.
 *
 * There is no assets.ts. tools/kde.ts writes the real module while building, so
 * only kde.ts may import it. Everything else is given the art, or the tests
 * could not load it on plain Node.
 */
import type { SpriteManifest } from "../../core/sprites.js";

export const manifest: SpriteManifest;

/** Every picture's SVG text, by its path in assets/cats: `fur/walk_0.svg`. */
export const svgs: Readonly<Record<string, string>>;
