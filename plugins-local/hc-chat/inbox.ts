// The inbox: the bridge's list, read on open and then on a timer or when a page asks, with bridge-list relative order,
// wait start times, coordinator links, and open spool questions. And the terminals behind it, read when a page wants to
// know which of them ended.

import { type Context, type EpochMs, sleep } from "@earendil-works/pi-roam/v1";
import { ask, BridgeError } from "./bridge.ts";
import { offersChat } from "./harnesses.ts";
import {
	type Agent,
	type ChangeTime,
	type InboxQuestion,
	isAddress,
	type ListedAgent,
	ListedAgentOrder,
	type Problem,
	type State,
	type Terminal,
} from "./own.ts";
import { countOf, type Fields, fieldsOf, listFrom, questionsOf, textOf, timeOf, wordOf } from "./wire.ts";

/** The wait between two reads. One read starts several commands of hc, so this is no live view. */
const EVERY_MS = 30_000;

/** The states as legacy `HcInbox` sorts them: who needs the owner first. */
const ORDER: readonly State[] = ["blocked", "error", "working", "done", "idle", "unknown"];

/** Spacing between fresh `order` values so insertions fit without shifting unchanged rows. */
const ORDER_STEP = 1024;
const ORDER_LIMIT = 1_000_000_000;

/** What ends the wait for the next read. `pending` is set only after an inbox answer while a read runs. */
export type Waker = { wake: (() => void) | undefined; pending: boolean };

/** One read of the inbox list, or its failure. */
export type ListUpdate =
	| {
			readonly kind: "list";
			readonly at: EpochMs;
			/** Sorted by address (`ListedAgentOrder`) so `sortedSplices` sends only entries whose fields changed. */
			readonly rows: ListedAgent[];
			/** Sorted in legacy `HcInbox` order, for plugins such as `todos`, which open the chat: only agents that get one. */
			readonly agents: Agent[];
			readonly times: ChangeTime[];
	  }
	| { readonly kind: "failed"; readonly problem: Problem };

/** Reads the list again and again until `ctx` ends, tracking bridge order and per-agent wait start times. */
export async function followInbox(show: (update: ListUpdate) => void, waker: Waker, ctx: Context): Promise<void> {
	let seenOrder = new Map<string, number>();
	let waitingSince = new Map<string, EpochMs | null>();
	let first = true;
	while (!ctx.abortSignal?.aborted) {
		try {
			// Before the read: a terminal that starts during it can have the address of another one in this list.
			const at = Date.now() as EpochMs;
			const lines = await readLines(ctx);
			const now = Date.now() as EpochMs;
			const parsed = lines.map((fields) => ({ fields, agent: agentOf(fields) }));
			seenOrder = assignOrders(
				parsed.map(({ agent }) => agent.address),
				seenOrder,
			);
			const nextWaiting = new Map<string, EpochMs | null>();
			const rows: ListedAgent[] = [];
			const agents: Agent[] = [];
			const times: ChangeTime[] = [];
			for (const { fields, agent } of parsed) {
				const { address } = agent;
				const order = seenOrder.get(address) ?? 0;
				const updatedAt = timeOf(fields.updated_at);
				if (updatedAt !== null) times.push({ address, at: updatedAt });
				let since: EpochMs | null = null;
				if (agent.state === "blocked") {
					// Already waiting on the first read: use last change time (`null` sorts last); newly waiting: `now`.
					since = waitingSince.has(address) ? (waitingSince.get(address) ?? null) : first ? updatedAt : now;
					nextWaiting.set(address, since);
				}
				const rawCoord = textOf(fields.coordinator);
				const coordinator = isAddress(rawCoord) ? rawCoord : "";
				const question =
					agent.state === "blocked" && agent.waitsFor === "question" ? questionOf(fields.question) : null;
				rows.push({
					...agent,
					takesText: fields.takes_text === true,
					order,
					updatedAt,
					waitingSince: since,
					coordinator,
					question,
				});
				if (offersChat(agent.program)) agents.push(agent);
			}
			waitingSince = nextWaiting;
			first = false;
			rows.sort((a, b) => ListedAgentOrder.compare(a, b));
			show({ kind: "list", at, rows, agents: ordered(agents), times });
		} catch (error) {
			if (ctx.abortSignal?.aborted) return;
			if (!(error instanceof BridgeError)) throw error;
			show({ kind: "failed", problem: error.problem });
		}
		await nextRead(waker, ctx);
	}
}

/**
 * Assigns strictly increasing `order` values matching `addresses`, keeping existing values for the longest subsequence
 * whose relative order did not change so unchanged polls send no row diffs while reordered rows do.
 */
function assignOrders(addresses: readonly string[], previous: ReadonlyMap<string, number>): Map<string, number> {
	const kept = longestIncreasing(addresses, previous);
	const values = new Array<number>(addresses.length);
	const anchors: number[] = [];
	for (let i = 0; i < addresses.length; i += 1) {
		if (!kept.has(i)) continue;
		values[i] = previous.get(addresses[i]!)!;
		anchors.push(i);
	}
	let overflow = false;
	if (anchors.length === 0) {
		for (let i = 0; i < addresses.length; i += 1) values[i] = (i + 1) * ORDER_STEP;
	} else {
		const firstAnchor = anchors[0]!;
		for (let i = firstAnchor - 1; i >= 0; i -= 1) {
			values[i] = values[i + 1]! - ORDER_STEP;
			if (Math.abs(values[i]!) > ORDER_LIMIT) overflow = true;
		}
		for (let k = 0; k < anchors.length - 1 && !overflow; k += 1) {
			const left = anchors[k]!;
			const right = anchors[k + 1]!;
			const gap = right - left - 1;
			if (gap === 0) continue;
			const low = values[left]!;
			const high = values[right]!;
			if (high - low <= gap) {
				overflow = true;
				break;
			}
			for (let j = 1; j <= gap; j += 1) {
				values[left + j] = low + Math.floor(((high - low) * j) / (gap + 1));
			}
		}
		const lastAnchor = anchors.at(-1)!;
		for (let i = lastAnchor + 1; i < addresses.length && !overflow; i += 1) {
			values[i] = values[i - 1]! + ORDER_STEP;
			if (Math.abs(values[i]!) > ORDER_LIMIT) overflow = true;
		}
	}
	if (overflow) {
		for (let i = 0; i < addresses.length; i += 1) values[i] = (i + 1) * ORDER_STEP;
	}
	const result = new Map<string, number>();
	for (let i = 0; i < addresses.length; i += 1) result.set(addresses[i]!, values[i]!);
	return result;
}

/** Indices of the longest strictly increasing subsequence of previous `order` values in `addresses`. */
function longestIncreasing(addresses: readonly string[], previous: ReadonlyMap<string, number>): Set<number> {
	const indices: number[] = [];
	const vals: number[] = [];
	for (let i = 0; i < addresses.length; i += 1) {
		const order = previous.get(addresses[i]!);
		if (order !== undefined) {
			indices.push(i);
			vals.push(order);
		}
	}
	if (vals.length === 0) return new Set();
	const tails: number[] = [];
	const prev = new Array<number>(vals.length).fill(-1);
	for (let k = 0; k < vals.length; k += 1) {
		const value = vals[k]!;
		let lo = 0;
		let hi = tails.length;
		while (lo < hi) {
			const mid = (lo + hi) >> 1;
			if (vals[tails[mid]!]! < value) lo = mid + 1;
			else hi = mid;
		}
		if (lo > 0) prev[k] = tails[lo - 1]!;
		tails[lo] = k;
	}
	const kept = new Set<number>();
	for (let k = tails.at(-1)!; k !== -1; k = prev[k]!) kept.add(indices[k]!);
	return kept;
}

/** Whether two `ChangeTime` arrays hold the exact same addresses and timestamps. */
export function sameTimes(a: readonly ChangeTime[], b: readonly ChangeTime[]): boolean {
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i += 1) {
		if (a[i]?.address !== b[i]?.address || a[i]?.at !== b[i]?.at) return false;
	}
	return true;
}

/** Waits for the time of the next read, or for `waker`. */
async function nextRead(waker: Waker, ctx: Context): Promise<void> {
	if (waker.pending) {
		waker.pending = false;
		return;
	}
	const woken = new Promise<void>((resolve) => {
		waker.wake = resolve;
	});
	try {
		await Promise.race([sleep(EVERY_MS, ctx), woken]);
	} finally {
		waker.wake = undefined;
		waker.pending = false;
	}
}

/** The raw agent lines from `engine/list.mjs`, filtered to valid addresses running an agent. */
async function readLines(ctx: Context): Promise<readonly Fields[]> {
	const { terminals } = await ask(["list"], ctx);
	// A terminal with no agent is a plain shell, and one with a bad address cannot be opened.
	return listFrom(terminals).filter(({ address, agent }) => isAddress(textOf(address)) && textOf(agent) !== "");
}

/** Every terminal that hc knows now, or `null` when the bridge cannot read them. */
export async function readTerminals(ctx: Context): Promise<Terminal[] | null> {
	try {
		const { terminals } = await ask(["terminals"], ctx);
		return listFrom(terminals).map(({ address, created_ms, ended }) => ({
			address: textOf(address),
			terminal: `${countOf(created_ms) ?? ""}`,
			ended: ended === true,
		}));
	} catch (error) {
		if (error instanceof BridgeError) return null;
		throw error;
	}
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

function questionOf(value: unknown): InboxQuestion | null {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
	const fields = fieldsOf(value);
	const id = textOf(fields.id);
	const session = textOf(fields.session);
	const digest = textOf(fields.digest);
	const questions = questionsOf(fields.questions);
	if (id === "" || session === "" || digest === "" || questions.length === 0) return null;
	return {
		id,
		session,
		digest,
		summary: textOf(fields.summary),
		questions,
		freeText: fields.free_text === true,
	};
}
