// Tracks which waiting Walkr sessions arrived on a full read after a prior full read: never the first full read, never
// a session restored from the archive, never a transiently omitted session, never the first full read after a failure
// or incomplete read, and never the first full read after a machine left and returned. A session explicitly read on
// disk as not waiting leaves the known set so it toasts again when a later round waits.

import {
	NO_WALKR_ARRIVALS,
	WALKR_ARRIVALS_MAX,
	WALKR_SESSION_PATTERN,
	type WalkrArrival,
	type WalkrArrivals,
} from "./walkr-own.ts";

/** One snapshot returned by `waitingSnapshot` on the server. */
export type WalkrWaitingRead = {
	/** Identifier of the machine that answered (`""` for this computer, or the ssh `remote` name). */
	readonly machine: string;
	readonly count: number | null;
	readonly waiting: readonly { readonly id: string; readonly title: string; readonly repo: string }[];
	readonly notWaiting: readonly string[];
	readonly archived: readonly string[];
	readonly limited: boolean;
};

/** Tracks waiting reads on the server and yields `WalkrArrivals` updates for `WalkrWaiting`. */
export class WalkrArrivalTracker {
	/** Known session IDs per machine; an ID leaves only when explicitly read as not waiting, on failure, or on machine change. */
	#knownByMachine = new Map<string, Set<string>>();
	#seq = 0;

	/**
	 * Records one snapshot and returns the next `WalkrArrivals` value when a baseline is established, reset, or new
	 * waiting sessions arrived; returns `undefined` when nothing new arrived after an established baseline.
	 */
	onRead(read: WalkrWaitingRead, now = Date.now()): WalkrArrivals | undefined {
		for (const key of this.#knownByMachine.keys()) {
			if (key !== read.machine) this.#knownByMachine.delete(key);
		}
		if (read.count === null || read.limited) {
			this.#knownByMachine.delete(read.machine);
			return NO_WALKR_ARRIVALS;
		}
		const known = this.#knownByMachine.get(read.machine);
		if (known === undefined) {
			const nextKnown = new Set<string>();
			for (const item of read.waiting) nextKnown.add(item.id);
			for (const id of read.archived) nextKnown.add(id);
			this.#knownByMachine.set(read.machine, nextKnown);
			this.#seq = Math.max(this.#seq + 1, now);
			return { seq: this.#seq, items: [] };
		}
		for (const id of read.notWaiting) known.delete(id);
		for (const id of read.archived) known.add(id);
		const items: WalkrArrival[] = [];
		for (const item of read.waiting) {
			const seen = known.has(item.id);
			known.add(item.id);
			if (seen || items.length >= WALKR_ARRIVALS_MAX) continue;
			if (!WALKR_SESSION_PATTERN.test(item.id)) continue;
			items.push({ id: item.id, title: item.title, repo: item.repo });
		}
		if (items.length === 0) return undefined;
		this.#seq = Math.max(this.#seq + 1, now);
		return { seq: this.#seq, items };
	}

	/** Resets every machine's baseline after a failed read so the next full read acts as a first one again. */
	onFailure(): WalkrArrivals {
		this.#knownByMachine.clear();
		return NO_WALKR_ARRIVALS;
	}
}
