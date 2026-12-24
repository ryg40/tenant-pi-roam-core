// The inbox: the bridge's list, read on open and then on a timer or when a page asks, in the order of the page.

import { type Context, type EpochMs, sleep } from "@earendil-works/pi-roam/v1";
import { ask, BridgeError } from "./bridge.ts";
import { type Agent, type ChangeTime, type Inbox, isAddress, type State } from "./own.ts";
import { type Fields, listFrom, textOf, timeOf, wordOf } from "./wire.ts";

/** The wait between two reads. One read starts several commands of hc, so this is no live view. */
const EVERY_MS = 30_000;

/** The states as the inbox sorts them: who needs the owner first. */
const ORDER: readonly State[] = ["blocked", "error", "working", "done", "idle", "unknown"];

type ListInbox = Extract<Inbox, { kind: "list" }>;

/** What ends the wait for the next read. During a read it does nothing: that list is new enough. */
export type Waker = { wake: (() => void) | undefined };

/** Reads the list again and again until `ctx` ends. A failed read keeps the last list with its time and the problem. */
export async function followInbox(
	show: (inbox: Inbox) => void,
	showTimes: (times: ChangeTime[]) => void,
	waker: Waker,
	ctx: Context,
): Promise<void> {
	let last: ListInbox | undefined;
	while (!ctx.abortSignal?.aborted) {
		try {
			const { agents, times } = await readAgents(ctx);
			last = { kind: "list", at: Date.now() as EpochMs, agents, problem: null };
			show(last);
			showTimes(times);
		} catch (error) {
			if (ctx.abortSignal?.aborted) return;
			if (!(error instanceof BridgeError)) throw error;
			show(last === undefined ? { kind: "failed", problem: error.problem } : { ...last, problem: error.problem });
		}
		await nextRead(waker, ctx);
	}
}

/** Waits for the time of the next read, or for `waker`. */
async function nextRead(waker: Waker, ctx: Context): Promise<void> {
	const woken = new Promise<void>((resolve) => {
		waker.wake = resolve;
	});
	try {
		await Promise.race([sleep(EVERY_MS, ctx), woken]);
	} finally {
		waker.wake = undefined;
	}
}

/** The agents now, in the order of the page, and when the chat of each one changed last. */
async function readAgents(ctx: Context): Promise<{ readonly agents: Agent[]; readonly times: ChangeTime[] }> {
	const { terminals } = await ask(["list"], ctx);
	// A terminal with no agent is a plain shell, and one with a bad address cannot be opened.
	const lines = listFrom(terminals).filter(({ address, agent }) => isAddress(textOf(address)) && textOf(agent) !== "");
	const times = lines.flatMap(({ address, updated_at }) => {
		const at = timeOf(updated_at);
		return at === null ? [] : [{ address: textOf(address), at }];
	});
	return { agents: ordered(lines.map(agentOf)), times };
}

/** The spaces with a blocked agent first, then by name, and in a space the blocked ones first. */
function ordered(agents: Agent[]): Agent[] {
	const waiting = new Set(agents.filter(({ state }) => state === "blocked").map(({ space }) => space));
	return agents.sort(
		(a, b) =>
			Number(waiting.has(b.space)) - Number(waiting.has(a.space)) ||
			Number(a.space === "") - Number(b.space === "") ||
			a.space.localeCompare(b.space) ||
			ORDER.indexOf(a.state) - ORDER.indexOf(b.state) ||
			a.address.localeCompare(b.address, undefined, { numeric: true }),
	);
}

function agentOf(fields: Fields): Agent {
	return {
		address: textOf(fields.address),
		name: textOf(fields.name),
		title: textOf(fields.title),
		role: textOf(fields.role),
		space: textOf(fields.space),
		machine: textOf(fields.machine),
		program: textOf(fields.agent),
		state: wordOf(fields.state, ORDER, "unknown"),
		waitsFor: wordOf(fields.kind, ["question", "permission", "auth", ""], ""),
	};
}
