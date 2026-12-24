// Work that takes turns, so that no number of callers makes more than one run of the helper at a time.

/** Runs one piece of work at a time in each lane. */
export class Turns<T> {
	readonly #last = new Map<string, Promise<void>>();
	readonly #waiting = new Map<string, Promise<T>>();

	/**
	 * Runs `work` after what `lane` has to do already. A caller shares the work of `key` that still waits, never the one
	 * that runs: so its answer is from after its call.
	 */
	take(lane: string, key: string, work: () => Promise<T>): Promise<T> {
		const shared = this.#waiting.get(key);
		if (shared !== undefined) return shared;
		const before = this.#last.get(lane);
		const mine = (async () => {
			await before;
			this.#waiting.delete(key);
			return await work();
		})();
		this.#waiting.set(key, mine);
		const nothing = () => {};
		this.#last.set(lane, mine.then(nothing, nothing));
		return mine;
	}

	/** Whether work of `key` waits, so that what runs now is old when it ends. */
	waits(key: string): boolean {
		return this.#waiting.has(key);
	}
}
