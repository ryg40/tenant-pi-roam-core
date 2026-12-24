// The machines as hc tells them, with what runs on each. One answer of hc has both, so they fit together.

import type { EpochMs } from "@earendil-works/pi-roam/v1";
import { type Call, type Json, json, list, text } from "./core.ts";
import type { Counts, Machine, Overview } from "./own.ts";

/** The list of a core that answers. */
export type LiveOverview = Extract<Overview, { readonly kind: "live" }>;

/** Reads the machines and counts their live terminals. */
export async function readOverview(call: Call): Promise<LiveOverview> {
	const { core, version } = await call("hello", {});
	const { terminals, machines } = await call("terminal.list", {});
	const counts = countsOf(list(terminals).map(json));
	return {
		kind: "live",
		here: { name: text(json(core).name), version: text(version), counts: counts.get("") ?? NONE },
		machines: list(machines)
			.map((one) => machineOf(json(one), counts))
			.sort((a, b) => (a.name < b.name ? -1 : 1)),
	};
}

const NONE: Counts = { terminals: 0, agents: 0 };

/** What runs on each machine, by its name; `""` is this computer. */
function countsOf(terminals: readonly Json[]): ReadonlyMap<string, Counts> {
	const counts = new Map<string, Counts>();
	for (const { address, state, status } of terminals) {
		if (state !== "live") continue;
		const at = text(address);
		const machine = at.slice(0, Math.max(0, at.lastIndexOf("/")));
		const { terminals: all, agents } = counts.get(machine) ?? NONE;
		// A terminal without a status is a plain shell, as in Herdr.
		const agent = text(json(status).state) === "" ? 0 : 1;
		counts.set(machine, { terminals: all + 1, agents: agents + agent });
	}
	return counts;
}

function machineOf(record: Json, counts: ReadonlyMap<string, Counts>): Machine {
	const { id, name, target, via, session, state, since_ms: since, why, version } = record;
	const now = stateOf(text(state));
	const connected = now === "connected";
	return {
		id: text(id),
		name: text(name),
		target: text(target),
		via: via === true,
		session: text(session),
		state: now,
		since: connected || typeof since !== "number" ? null : (since as EpochMs),
		cause: causeOf(text(why)),
		detail: connected ? "" : text(why),
		version: text(version),
		counts: connected ? (counts.get(text(name)) ?? NONE) : null,
	};
}

/** hc's word in the page's; a word that is not known is no sign of a working link. */
function stateOf(state: string): Machine["state"] {
	switch (state) {
		case "connected":
		case "connecting":
			return state;
		case "needs_login":
			return "needs-login";
		default:
			return "unreachable";
	}
}

/** The cause in hc's words. hc has no kind of its own for a host key: it passes on what ssh said last. */
export function causeOf(words: string): Machine["cause"] {
	if (/host key/i.test(words)) return "host-key";
	return words.startsWith("hc is not installed") ? "hc-missing" : "other";
}

/** `now`, with each machine that did not change as the same object: a page is sent only what changed. */
export function keptOverview(before: Overview, now: LiveOverview): LiveOverview {
	if (before.kind !== "live") return now;
	const old = new Map(before.machines.map((machine) => [machine.id, machine]));
	const machines = now.machines.map((machine) => {
		const last = old.get(machine.id);
		return last !== undefined && sameMachine(last, machine) ? last : machine;
	});
	const sameHere =
		before.here.name === now.here.name &&
		before.here.version === now.here.version &&
		sameCounts(before.here.counts, now.here.counts);
	const sameList =
		machines.length === before.machines.length && machines.every((one, at) => one === before.machines[at]);
	if (sameHere && sameList) return before;
	return { kind: "live", here: sameHere ? before.here : now.here, machines: sameList ? before.machines : machines };
}

function sameMachine(a: Machine, b: Machine): boolean {
	return (
		a.name === b.name &&
		a.target === b.target &&
		a.via === b.via &&
		a.session === b.session &&
		a.state === b.state &&
		a.since === b.since &&
		a.detail === b.detail &&
		a.version === b.version &&
		sameCounts(a.counts, b.counts)
	);
}

function sameCounts(a: Counts | null, b: Counts | null): boolean {
	return a?.terminals === b?.terminals && a?.agents === b?.agents;
}
