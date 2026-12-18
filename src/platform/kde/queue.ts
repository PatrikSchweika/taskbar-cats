/**
 * Work that is done a little at a time.
 *
 * Our code runs inside the program that draws every window, so a job that takes
 * a second freezes the desktop for a second. Anything that adds up goes in here
 * instead, and a timer does a few of them per frame. All of it is in one queue,
 * so that however much there is, a frame never gets more than its share.
 */

interface Job {
	/** @returns whether it was done, and did not fail. */
	run(): boolean;
	drop(): void;
}

export class WorkQueue {
	private _jobs: Job[] = [];
	private _later: Job[] = [];

	/**
	 * The promise settles once the job has had its turn.
	 *
	 * @param later only when there is nothing else to do.
	 */
	add<T>(job: () => T, later = false): Promise<T> {
		return new Promise((resolve, reject) => {
			(later ? this._later : this._jobs).push({
				run() {
					try {
						resolve(job());
						return true;
					} catch (e) {
						reject(e);
						return false;
					}
				},
				drop: () => reject(new Error("the work was dropped")),
			});
		});
	}

	/**
	 * Do this many of them, or fewer if that takes too long. One that fails does
	 * not count: mostly that is for a look nobody wears any more, and they would
	 * hold up the one that was picked since.
	 *
	 * @param ms after which no other is started. The first always is, or work
	 * that is slow would never get done.
	 * @param now in milliseconds.
	 * @returns whether there are more.
	 */
	run(jobs: number, ms = Infinity, now: () => number = () => 0): boolean {
		const end = now() + ms;
		let done = 0;
		for (let started = 0; done < jobs; started++) {
			if (started > 0 && now() >= end) break;
			const job = this._jobs.shift() ?? this._later.shift();
			if (!job) break;
			if (job.run()) done++;
		}
		return this._jobs.length + this._later.length > 0;
	}

	/** Give up on what could wait. Its promises are rejected. */
	dropLater(): void {
		for (const job of this._later.splice(0)) job.drop();
	}

	/** Forget them all. Their promises never settle. */
	clear(): void {
		this._jobs = [];
		this._later = [];
	}
}
