// The mode `list`: each terminal that runs, with its agent and when the chat of that agent changed last.
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

import { allTerminals } from "./hc.mjs";
import { stopPrograms } from "./programs.mjs";
import { sessionTimes } from "./session.mjs";
import { spaceName, spaceNames } from "./spaces.mjs";
import { agentName, isCoordinator, isLive, roleOf, shownState, splitAddress, targetOf } from "./terminals.mjs";

/** The whole list takes at most this long: a name that is not there then stays `null`. */
const LIST_MS = 4_000;

/** The times come from the start of their reads within this long, or stay `null`: a slow machine does not hold the list. */
const TIMES_MS = 1_000;

/** The document of the mode `list`. Rejects with the reason of `stop` when it aborts. */
export async function listDocument(stop) {
	stop.throwIfAborted();
	const late = AbortSignal.timeout(LIST_MS);
	const signal = AbortSignal.any([late, stop]);
	const ended = aborted(signal);
	const { names, done } = spaceNames(signal);
	try {
		const terminals = (await allTerminals(stop)).filter(isLive);
		const times = new Map();
		// A read of another machine costs more: only its coordinators get a time.
		const near = terminals.filter(
			(terminal) => splitAddress(terminal.address).machine === null || isCoordinator(terminal),
		);
		const targets = near.map(targetOf).filter((target) => target !== null && target.session !== null);
		const reads = [...Map.groupBy(targets, ({ machine }) => machine).values()].map(async (group) => {
			for (const [address, time] of await sessionTimes(group, TIMES_MS)) times.set(address, time);
		});
		await Promise.race([Promise.all(reads), aborted(AbortSignal.timeout(TIMES_MS)), ended]);
		const known = (await Promise.race([names, ended])) ?? new Map();
		stop.throwIfAborted();
		return { v: 1, terminals: terminals.map((terminal) => entryOf(terminal, known, times)) };
	} finally {
		await stopPrograms();
		await Promise.race([done, ended]);
	}
}

/** Settles with `null` when `signal` aborts. */
const aborted = (signal) =>
	new Promise((resolve) => signal.addEventListener("abort", () => resolve(null), { once: true }));

function entryOf(terminal, names, times) {
	const { status, address } = terminal;
	return {
		address,
		name: terminal.name || null,
		title: terminal.title || null,
		role: roleOf(terminal),
		space: spaceName(terminal, names),
		machine: splitAddress(address).machine,
		agent: agentName(terminal),
		state: shownState(terminal),
		kind: status?.kind ?? null,
		updated_at: times.get(address) ?? null,
	};
}
