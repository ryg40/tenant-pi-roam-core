// What an interaction with Jira takes on its way: its requests and their bytes. The client adds each request to the tally
// of the work that it is sent for, so no call has to carry a counter along.

import { AsyncLocalStorage } from "node:async_hooks";

/** The requests of one interaction. `sent` and `received`: the bytes of their bodies, all of them together. */
export type Tally = { requests: number; sent: number; received: number };

const tallies = new AsyncLocalStorage<Tally>();

/** Runs `run`, and adds each request that it sends to `tally`. */
export const tallied = <T>(tally: Tally, run: () => Promise<T>): Promise<T> => tallies.run(tally, run);

/** Runs `run`, whose requests belong to no interaction: the clock, and what is kept for all who ask later. */
export const untallied = <T>(run: () => Promise<T>): Promise<T> => tallies.exit(run);

/** Adds a request with these bytes to the work that it was sent for. */
export function addRequest(sent: number, received: number): void {
	const tally = tallies.getStore();
	if (tally === undefined) return;
	tally.requests += 1;
	tally.sent += sent;
	tally.received += received;
}
