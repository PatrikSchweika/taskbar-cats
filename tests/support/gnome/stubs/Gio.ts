import { readFileSync } from "node:fs";

type SettingsHandler = (settings: unknown, key: string) => void;

type AsyncReady = (source: File, result: () => unknown) => void;

/** Every file written through the stub, by path: nothing reaches the disk. */
const written = new Map<string, string>();
export function __written(): Map<string, string> {
	return written;
}

export const FileCreateFlags = { REPLACE_DESTINATION: 2 };
export const IOErrorEnum = { EXISTS: 2, CANCELLED: 19 };
export function io_error_quark(): number {
	return 1;
}

export class Cancellable {
	private _cancelled = false;
	cancel(): void {
		this._cancelled = true;
	}
	is_cancelled(): boolean {
		return this._cancelled;
	}
}

/**
 * The async calls finish on a later turn of the loop, as they do in GLib, and
 * `_finish` throws whatever went wrong. The result is the outcome itself.
 */
export class File {
	path: string;
	constructor(path: string) {
		this.path = path;
	}
	static new_for_path(path: string): File {
		return new File(path);
	}
	private _later<T>(
		cancellable: Cancellable | null,
		done: AsyncReady,
		work: () => T,
	): void {
		setImmediate(() =>
			done(this, () => {
				if (cancellable?.is_cancelled()) throw new Error("cancelled");
				return work();
			}),
		);
	}
	load_contents_async(cancellable: Cancellable | null, done: AsyncReady): void {
		this._later(cancellable, done, () => readFileSync(this.path));
	}
	load_contents_finish(result: () => Uint8Array): [boolean, Uint8Array] {
		return [true, new Uint8Array(result())];
	}
	replace_contents_bytes_async(
		bytes: { data: Uint8Array },
		_etag: string | null,
		_backup: boolean,
		_flags: number,
		cancellable: Cancellable | null,
		done: AsyncReady,
	): void {
		this._later(cancellable, done, () => {
			written.set(this.path, new TextDecoder().decode(bytes.data));
		});
	}
	replace_contents_finish(result: () => void): void {
		result();
	}
	make_directory_async(
		_priority: number,
		cancellable: Cancellable | null,
		done: AsyncReady,
	): void {
		this._later(cancellable, done, () => {});
	}
	make_directory_finish(result: () => void): void {
		result();
	}
}

/** Carries the path so tests can assert which frame was selected. */
export class FileIcon {
	file: File;
	constructor(file: File) {
		this.file = file;
	}
	static new(file: File): FileIcon {
		return new FileIcon(file);
	}
	get path(): string {
		return this.file.path;
	}
}

export const SettingsBindFlags = {
	DEFAULT: 0,
	GET: 1,
	NO_SENSITIVITY: 4,
};

/** A Gio.Settings good enough for reading a fixed dictionary of values. */
export class Settings {
	private _handlers = new Map<number, SettingsHandler>();
	private _nextId = 1;
	values: Record<string, unknown>;
	constructor(values: Record<string, unknown> = {}) {
		this.values = values;
	}
	get_int(key: string): number {
		return Number(this.values[key] ?? 0);
	}
	get_string(key: string): string {
		return String(this.values[key] ?? "");
	}
	get_boolean(key: string): boolean {
		return Boolean(this.values[key]);
	}
	get_strv(key: string): string[] {
		return (this.values[key] as string[]) ?? [];
	}
	set_strv(key: string, value: string[]): void {
		this.values[key] = value;
	}
	/** Just enough GLib.Variant to `deepUnpack()` an array key. */
	get_value(key: string): { deepUnpack<T>(): T } {
		const value = this.values[key] ?? [];
		return { deepUnpack: <T>() => value as T };
	}
	/** Writes notify listeners, as they do in GSettings. */
	set_value(key: string, value: { deepUnpack<T>(): T }): boolean {
		this.__change(key, value.deepUnpack());
		return true;
	}
	set_boolean(key: string, value: boolean): boolean {
		this.__change(key, value);
		return true;
	}
	connect(_signal: string, cb: SettingsHandler): number {
		const id = this._nextId++;
		this._handlers.set(id, cb);
		return id;
	}
	disconnect(id: number): void {
		if (!this._handlers.delete(id))
			throw new Error(`no settings handler ${id}`);
	}
	bind(): void {}
	/** Test control: change a key and notify listeners, as GSettings would. */
	__change(key: string, value: unknown): void {
		this.values[key] = value;
		for (const cb of [...this._handlers.values()]) cb(this, key);
	}
	__handlerCount(): number {
		return this._handlers.size;
	}
}

export default {
	Cancellable,
	File,
	FileCreateFlags,
	FileIcon,
	IOErrorEnum,
	Settings,
	SettingsBindFlags,
	io_error_quark,
};
