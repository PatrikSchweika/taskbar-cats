import { readFileSync } from "node:fs";

type SettingsHandler = (settings: unknown, key: string) => void;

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

/** The "result" is just the cancellable: a cancelled call throws, as in GIO. */
type AsyncResult = Cancellable | null;
type AsyncReady = (file: File, result: AsyncResult) => void;

/** Reads and writes in flight. GIO never calls back before returning to the main loop. */
let pendingIO: (() => void)[] = [];

export class File {
	path: string;
	constructor(path: string) {
		this.path = path;
	}
	static new_for_path(path: string): File {
		return new File(path);
	}
	private _start(cancellable: AsyncResult, done: AsyncReady): void {
		pendingIO.push(() => done(this, cancellable));
	}
	private _throwIfCancelled(result: AsyncResult): void {
		if (result?.is_cancelled()) throw new Error("Operation was cancelled");
	}
	load_contents_async(cancellable: AsyncResult, done: AsyncReady): void {
		this._start(cancellable, done);
	}
	load_contents_finish(result: AsyncResult): [boolean, Uint8Array, string] {
		this._throwIfCancelled(result);
		return [true, new Uint8Array(readFileSync(this.path)), ""];
	}
	private _writing = "";
	replace_contents_bytes_async(
		bytes: { data: Uint8Array },
		_etag: string | null,
		_backup: boolean,
		_flags: number,
		cancellable: AsyncResult,
		done: AsyncReady,
	): void {
		this._writing = new TextDecoder().decode(bytes.data);
		this._start(cancellable, done);
	}
	replace_contents_finish(result: AsyncResult): void {
		this._throwIfCancelled(result);
		written.set(this.path, this._writing);
	}
	make_directory_async(
		_priority: number,
		cancellable: AsyncResult,
		done: AsyncReady,
	): void {
		this._start(cancellable, done);
	}
	make_directory_finish(result: AsyncResult): void {
		this._throwIfCancelled(result);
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
	set_strv(key: string, value: string[]): boolean {
		this.__change(key, value);
		return true;
	}
	/** Just enough GLib.Variant to `deepUnpack()` an array key. */
	get_value(key: string): { deepUnpack<T>(): T } {
		const value = this.values[key] ?? [];
		return { deepUnpack: <T>() => value as T };
	}
	/** Everything in `values` counts as changed by the user. */
	get_user_value(key: string): { deepUnpack<T>(): T } | null {
		return key in this.values ? this.get_value(key) : null;
	}
	readonly settings_schema = { list_keys: () => Object.keys(this.values) };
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

/** Test control: finish everything in flight, as the main loop would. */
export function __finishReads(): void {
	const pending = pendingIO;
	pendingIO = [];
	for (const finish of pending) finish();
}
/** Test control: the same, and whatever that starts in turn, until it is quiet. */
export async function __finishIO(): Promise<void> {
	do {
		__finishReads();
		await new Promise((resolve) => setImmediate(resolve));
	} while (pendingIO.length > 0);
}
/** Test control: forget reads and writes left over from an earlier test. */
export function __reset(): void {
	pendingIO = [];
	written.clear();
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
	__finishReads,
	__reset,
};
