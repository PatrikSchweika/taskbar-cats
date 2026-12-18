/**
 * Things to do after a while, which must not happen once the cats have stopped.
 */
import type { After } from "../../core/rehoming.js";
import type { TickGuard } from "./guard.js";

export class Alarms {
	private readonly _start: After;
	private readonly _guard: TickGuard;
	/** What cancels each one that has yet to ring. */
	private readonly _pending = new Set<() => void>();

	/**
	 * @param start starts a timer. What it returns is called at most once, and
	 * never after the timer has fired.
	 */
	constructor(start: After, guard: TickGuard) {
		this._start = start;
		this._guard = guard;
	}

	/** Calls `fn` once, after `ms`, through the guard. */
	readonly after: After = (ms, fn) => {
		if (this._guard.stopped) return () => {};
		// Qt warns about a name used above its declaration, even in a callback.
		let stop = () => {};
		const cancel = () => {
			if (this._pending.delete(cancel)) stop();
		};
		stop = this._start(ms, () => {
			this._pending.delete(cancel);
			this._guard.once("a timer", fn);
		});
		this._pending.add(cancel);
		return cancel;
	};

	/** Cancel them all. */
	clear(): void {
		for (const cancel of [...this._pending]) cancel();
	}
}
