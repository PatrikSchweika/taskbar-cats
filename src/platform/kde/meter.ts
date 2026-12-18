/**
 * What a debug build measures: how long ticks take, and how long KWin was kept
 * from everything else. A line in the log every few seconds.
 *
 * A tick's own time does not tell the second. Qt runs promises apart from the
 * call that resolves them, so most of the work of dressing is in no call of
 * ours. A timer that wants to run all the time notices whenever it could not.
 *
 * While something in QML is animated, as when the settings scroll, Qt lets such
 * timers run once a frame. It then says 17 to 36 ms, over and over, though
 * nothing was held. `tools/test-plasma.sh held` asks KWin from outside instead.
 */

const REPORT_MS = 5000;
/** One frame at 60 a second. Held up for longer, KWin drops one. */
const FRAME_MS = 16;

/**
 * The longest time between two beats, and how often it was over a frame. That is
 * never less than a beat, and at most a beat more than KWin was really held.
 */
class Held {
	private _longest = 0;
	private _frames = 0;

	add(ms: number): void {
		this._longest = Math.max(this._longest, ms);
		if (ms > FRAME_MS) this._frames++;
	}

	toString(): string {
		return `${this._longest} ms at most, ${this._frames} times over ${FRAME_MS} ms`;
	}
}

export class Meter {
	/** How often {@link beat} has to be called, in milliseconds. */
	static readonly BEAT_MS = 5;

	private readonly _log: (text: string) => void;
	private readonly _now: () => number;
	private _since: number;
	private _lastBeat: number;
	private _ticks = 0;
	private _spent = 0;
	private _longest = 0;
	private _dressing = new Held();
	private _otherwise = new Held();

	/** @param now in milliseconds. */
	constructor(log: (text: string) => void, now: () => number) {
		this._log = log;
		this._now = now;
		this._since = now();
		this._lastBeat = this._since;
	}

	/** Run a tick, and time it. */
	time(tick: () => void): void {
		const start = this._now();
		tick();
		const ms = this._now() - start;
		this._ticks++;
		this._spent += ms;
		this._longest = Math.max(this._longest, ms);
	}

	/** @param dressing whether cats are being dressed. */
	beat(dressing: boolean): void {
		const now = this._now();
		(dressing ? this._dressing : this._otherwise).add(now - this._lastBeat);
		this._lastBeat = now;
		if (now - this._since >= REPORT_MS) this._report(now);
	}

	private _report(now: number): void {
		// The clock counts whole milliseconds, which over many ticks averages out.
		const average = this._ticks ? this._spent / this._ticks : 0;
		this._log(
			`${this._ticks} ticks, ${average.toFixed(2)} ms on average, ${this._longest} ms at most; ` +
				`KWin held while dressing: ${this._dressing}; otherwise: ${this._otherwise}`,
		);
		this._since = now;
		this._ticks = 0;
		this._spent = 0;
		this._longest = 0;
		this._dressing = new Held();
		this._otherwise = new Held();
	}
}
