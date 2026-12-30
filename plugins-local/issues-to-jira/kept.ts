// What the server read of a tracker, kept for a time, so that a page that opens again does not ask again.

import type { EpochMs } from "@earendil-works/pi-roam/v1";
import type { TrackerSettings } from "./config.ts";

/** What was read, and when it was asked for. */
type Entry<T> = { readonly at: EpochMs; readonly value: Promise<T>; readonly end: NodeJS.Timeout };

/**
 * Keeps each answer for `goodMs`: by the settings that it was read with, so others begin anew, and by a name. Two calls
 * at a time share one read, and a failed one is not kept.
 */
export class Kept<T> {
	readonly #goodMs: number;
	readonly #all = new WeakMap<TrackerSettings, Map<string, Entry<T>>>();

	constructor(goodMs: number) {
		this.#goodMs = goodMs;
	}

	/** What `read` answers, or answered in the last `goodMs`; `fresh`: only an answer of now. */
	async read(of: TrackerSettings, name: string, fresh: boolean, read: () => Promise<T>) {
		const entry = (fresh ? undefined : this.#entry(of, name)) ?? this.#keep(of, name, read());
		return { value: await entry.value, at: entry.at };
	}

	/** What is kept now; `undefined`: nothing, and nothing is read. */
	async now(of: TrackerSettings, name: string): Promise<T | undefined> {
		return this.#entry(of, name)?.value.catch(() => undefined);
	}

	/** Drops the answer with this name, also one that is still on its way: the next `read` asks. */
	forget(of: TrackerSettings, name: string): void {
		const entries = this.#all.get(of);
		clearTimeout(entries?.get(name)?.end);
		entries?.delete(name);
	}

	#entry(of: TrackerSettings, name: string): Entry<T> | undefined {
		const entry = this.#all.get(of)?.get(name);
		// The timer stands still while the computer sleeps, the clock does not.
		return entry !== undefined && Date.now() - entry.at <= this.#goodMs ? entry : undefined;
	}

	#keep(of: TrackerSettings, name: string, value: Promise<T>): Entry<T> {
		const entries = this.#all.get(of) ?? new Map<string, Entry<T>>();
		this.#all.set(of, entries);
		clearTimeout(entries.get(name)?.end);
		const drop = () => {
			clearTimeout(entry.end);
			if (entries.get(name) === entry) entries.delete(name);
		};
		// One timer for each answer, which ends with it: 1,000 long issues must not stay when nobody asks again.
		const entry: Entry<T> = { at: Date.now() as EpochMs, value, end: setTimeout(drop, this.#goodMs).unref() };
		entries.set(name, entry);
		value.catch(drop);
		return entry;
	}
}
