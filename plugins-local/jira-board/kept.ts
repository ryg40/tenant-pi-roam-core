// What was read of Jira, kept for a time, so that a page that opens again does not ask again. No read runs two times at once.

import { Failure } from "./failure.ts";
import { untallied } from "./tally.ts";

/** How long an answer is good for. */
const GOOD_MS = 10 * 60_000;

/** How long a read may take that several can wait for: none of them ends it. */
export const SHARED_MS = 60_000;

/** Keeps each answer by a name, and no failure. */
export class Kept<T> {
	/** `at`: when the answer came; `undefined`: the read still runs. */
	readonly #all = new Map<string, { at: number | undefined; readonly value: Promise<T> }>();

	/**
	 * What `read` answers, or answered not long ago; `isFresh`: only an answer of now. All calls share a read that still
	 * runs, so no older answer can come after a newer one. So `read` has an end of its own (`SHARED_MS`), not that of one page.
	 * It belongs to no interaction, as many use its answer.
	 */
	read(name: string, isFresh: boolean, read: () => Promise<T>): Promise<T> {
		const last = this.#all.get(name);
		if (last !== undefined && (last.at === undefined || (!isFresh && Date.now() - last.at < GOOD_MS)))
			return last.value;
		const entry: { at: number | undefined; readonly value: Promise<T> } = {
			at: undefined,
			value: untallied(read),
		};
		this.#all.set(name, entry);
		entry.value.then(
			() => {
				entry.at = Date.now();
			},
			() => this.#all.delete(name),
		);
		return entry.value;
	}

	/** Reads it again next time. An answer that is still on its way is new enough. */
	forget(name: string): void {
		if (this.#all.get(name)?.at !== undefined) this.#all.delete(name);
	}
}

/** Waits for a shared read until `signal` ends. The read itself goes on for the others. */
export async function waitedFor<T>(shared: Promise<T>, signal: AbortSignal): Promise<T> {
	const { promise: ended, reject } = Promise.withResolvers<never>();
	const end = () => reject(new Failure("not-sent", "aborted"));
	if (signal.aborted) end();
	signal.addEventListener("abort", end, { once: true });
	try {
		return await Promise.race([shared, ended]);
	} finally {
		signal.removeEventListener("abort", end);
	}
}
