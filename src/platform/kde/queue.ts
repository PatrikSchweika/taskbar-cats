/**
 * Work that is done a little at a time.
 *
 * Our code runs inside the program that draws every window, so a job that takes
 * a second freezes the desktop for a second. Anything that adds up goes in here
 * instead, and a timer does a few of them per frame.
 */

export class WorkQueue {
	private _jobs: (() => void)[] = [];

	/** The promise settles once the job has had its turn. */
	add<T>(job: () => T): Promise<T> {
		return new Promise((resolve, reject) => {
			this._jobs.push(() => {
				try {
					resolve(job());
				} catch (e) {
					reject(e);
				}
			});
		});
	}

	/**
	 * Do this many of them, or fewer if that takes too long.
	 *
	 * @param ms after which no other is started. The first always is, or work
	 * that is slow would never get done.
	 * @param now in milliseconds.
	 * @returns whether there are more.
	 */
	run(jobs: number, ms = Infinity, now: () => number = () => 0): boolean {
		const end = now() + ms;
		for (let done = 0; done < jobs; done++) {
			if (done > 0 && now() >= end) break;
			const job = this._jobs.shift();
			if (!job) break;
			job();
		}
		return this._jobs.length > 0;
	}

	/** Forget them all. Their promises never settle. */
	clear(): void {
		this._jobs = [];
	}
}
