/**
 * Stops the cats before they can harm the desktop.
 *
 * A script's error costs KWin little, but thirty a second, or a tick that holds
 * up every window, is a broken desktop. So the cats leave when it goes on. A
 * tick that never ends is beyond this: nothing can interrupt one.
 *
 * Everything QML asks of our code goes through here: {@link TickGuard.run} for
 * what a timer repeats for ever, {@link TickGuard.once} for a click, a shortcut
 * and anything else that happens now and then. {@link TickGuard.start} is for
 * making the App: if that fails, there are no cats, and it stops right away.
 */

/** Failures in a row after which the cats stop. */
const MAX_FAILED = 3;
/** Slow ones in a row after which they stop, and how long is slow. */
const MAX_SLOW = 10;
const SLOW_MS = 50;
/**
 * Different errors logged, for each thing that can fail. One that is never the
 * same must not fill the log, nor keep the others out of it.
 */
const MAX_LOGGED = 10;

export class TickGuard {
	private readonly _log: (text: string) => void;
	private readonly _now: () => number;
	private readonly _onStop: () => void;
	/** What was logged, by what was being done. */
	private readonly _seen = new Map<string, Set<string>>();
	/** In a row, by what was being done: a good tick excuses no bad dressing. */
	private readonly _counts = new Map<
		string,
		{ failed: number; slow: number }
	>();
	private _stopped = false;

	/**
	 * @param now in milliseconds.
	 * @param onStop has to take away everything there is. Called once.
	 */
	constructor(
		log: (text: string) => void,
		now: () => number,
		onStop: () => void = () => {},
	) {
		this._log = log;
		this._now = now;
		this._onStop = onStop;
	}

	/** For good: only loading the script again starts them. */
	get stopped(): boolean {
		return this._stopped;
	}

	/**
	 * Do what everything else needs. If it fails there is nothing to go on with,
	 * which counts as stopped.
	 */
	start<T>(job: () => T): T | undefined {
		const result = this._try(job, "starting");
		if (!result.ok) this._stop("starting failed");
		return result.value;
	}

	/**
	 * Do something that is done over and over, unless stopped. Never throws.
	 *
	 * @param what it is, for the log. Each is counted by itself.
	 * @returns what the job did, or undefined if it failed or did not run.
	 */
	run<T>(job: () => T, what = "a tick"): T | undefined {
		if (this._stopped) return undefined;
		const start = this._now();
		const result = this._try(job, what);
		const slow = this._now() - start > SLOW_MS;

		const before = this._counts.get(what) ?? { failed: 0, slow: 0 };
		const count = {
			failed: result.ok ? 0 : before.failed + 1,
			slow: slow ? before.slow + 1 : 0,
		};
		this._counts.set(what, count);
		if (count.failed >= MAX_FAILED)
			this._stop(`${what} failed ${MAX_FAILED} times in a row`);
		else if (count.slow >= MAX_SLOW)
			this._stop(`${what} took over ${SLOW_MS} ms ${MAX_SLOW} times in a row`);
		return result.value;
	}

	/**
	 * The same for something that happens now and then. A failure is logged and
	 * otherwise forgotten: one bad button is no reason to lose the cats.
	 */
	once<T>(what: string, job: () => T): T | undefined {
		return this._stopped ? undefined : this._try(job, what).value;
	}

	private _try<T>(job: () => T, what: string): { ok: boolean; value?: T } {
		try {
			return { ok: true, value: job() };
		} catch (e) {
			this._report(what, e);
			return { ok: false };
		}
	}

	private _stop(why: string): void {
		this._stopped = true;
		this._log(
			`stopped, because ${why}. The cats are back when the script is next loaded.`,
		);
		this._try(this._onStop, "stopping");
	}

	private _report(what: string, error: unknown): void {
		const text = `${what} failed${describe(error)}`;
		const seen = this._seen.get(what) ?? new Set();
		if (seen.has(text) || seen.size >= MAX_LOGGED) return;
		this._seen.set(what, seen.add(text));
		this._log(text);
	}
}

/** The error and its stack, which in Qt does not repeat the message. */
function describe(error: unknown): string {
	if (error instanceof Error) return `: ${error}\n${error.stack ?? ""}`;
	try {
		return `: ${error}`;
	} catch {
		// Not everything has a text: an object without a prototype does not.
		return "";
	}
}
