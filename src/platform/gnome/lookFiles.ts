import Gio from "gi://Gio";
import GLib from "gi://GLib";

import type { LookIO } from "../../core/wardrobe.js";

/**
 * Reads the committed sprites and writes composed ones, without ever blocking
 * the shell.
 *
 * Composed frames go to files because St only renders an SVG at the size it is
 * shown when the icon is a file; handed the same SVG from memory it scales up a
 * 32px bitmap, and pixel art turns to mush. They live in the user's runtime
 * directory: private, in memory, and emptied at logout. A look taken off stays
 * there until then, a few hundred kilobytes for each colour tried on.
 *
 * @param root the directory holding the committed sprites.
 * @param cancellable stops everything still in flight.
 */
export function lookFiles(
	root: string,
	cancellable: Gio.Cancellable,
): LookIO<Gio.Icon> {
	const outDir = GLib.build_filenamev([
		GLib.get_user_runtime_dir(),
		"taskbar-cats",
	]);
	/**
	 * Directories being made now, shared by the frames waiting for them. Not
	 * remembered afterwards: one that failed, or was cleared away since, has to
	 * be made again for the next look.
	 */
	const making = new Map<string, Promise<void>>();
	const ensureDirectory = (path: string): Promise<void> => {
		let pending = making.get(path);
		if (!pending) {
			pending = makeDirectory(path, cancellable).finally(() =>
				making.delete(path),
			);
			making.set(path, pending);
		}
		return pending;
	};

	return {
		read: (path) => readText(GLib.build_filenamev([root, path]), cancellable),
		make: async (key, file, svg) => {
			const dir = GLib.build_filenamev([outDir, key]);
			await ensureDirectory(outDir);
			await ensureDirectory(dir);
			const target = Gio.File.new_for_path(GLib.build_filenamev([dir, file]));
			await writeText(target, svg, cancellable);
			return Gio.FileIcon.new(target);
		},
	};
}

function readText(path: string, cancellable: Gio.Cancellable): Promise<string> {
	const file = Gio.File.new_for_path(path);
	return new Promise((resolve, reject) => {
		file.load_contents_async(cancellable, (_file, result) => {
			try {
				const [, bytes] = file.load_contents_finish(result);
				resolve(new TextDecoder().decode(bytes));
			} catch (e) {
				reject(e);
			}
		});
	});
}

/** Replaces the file whole, so a reader never sees half of one. */
function writeText(
	file: Gio.File,
	text: string,
	cancellable: Gio.Cancellable,
): Promise<void> {
	return new Promise((resolve, reject) => {
		file.replace_contents_bytes_async(
			new GLib.Bytes(new TextEncoder().encode(text)),
			null,
			false,
			Gio.FileCreateFlags.REPLACE_DESTINATION,
			cancellable,
			(_file, result) => {
				try {
					file.replace_contents_finish(result);
					resolve();
				} catch (e) {
					reject(e);
				}
			},
		);
	});
}

/** Make one directory; one that is already there is as good. */
function makeDirectory(
	path: string,
	cancellable: Gio.Cancellable,
): Promise<void> {
	const dir = Gio.File.new_for_path(path);
	return new Promise((resolve, reject) => {
		dir.make_directory_async(
			GLib.PRIORITY_DEFAULT,
			cancellable,
			(_dir, result) => {
				try {
					dir.make_directory_finish(result);
					resolve();
				} catch (e) {
					if (
						e instanceof GLib.Error &&
						e.matches(Gio.io_error_quark(), Gio.IOErrorEnum.EXISTS)
					)
						resolve();
					else reject(e);
				}
			},
		);
	});
}
