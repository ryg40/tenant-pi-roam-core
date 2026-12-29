// The agent strip: watches `tenant.hc-agents`'s `followed` object when served, enriches role and clean space names from
// `tenant.hc-window`'s `followed` object when available, and keeps up to `AGENTS_MAX` rows in group order. Commandr,
// waiting agents, and coordinators are kept before other agents.

import {
	type Context,
	type Host,
	type PiRoamPrincipal,
	type Reference,
	type RefState,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import {
	type HC_AGENT_GROUPS,
	type HcAgent,
	HcAgentsFollowed,
	type HcOverview,
	HcWindowFollowed,
	type HcWindowLive,
	type HcWindowOverview,
} from "./joints.ts";
import { AGENTS_MAX, type AgentRow, sameAgentRows } from "./wire.ts";

/** Current state of the agent strip from `tenant.hc-agents`. */
export type AgentsSnapshot = {
	readonly kind: "absent" | "connecting" | "no_hc" | "live";
	readonly agents: readonly AgentRow[];
	/** How many agents run, also those that `agents` leaves out. */
	readonly total: number;
};

/** Live state reported by a watched `HcAgentsFollowed` reference. */
export type HcAgentsWatchState =
	| { readonly kind: "absent" | "connecting" | "no_hc" }
	| { readonly kind: "live"; readonly agents: readonly HcAgent[] };

/** Per-terminal role and space metadata read from `tenant.hc-window`. */
export type WindowAgentMeta = {
	readonly role: string;
	readonly space: string;
	readonly spaceId: string;
	readonly machine: string;
	readonly commandrSpace: boolean;
	readonly created: number;
};

/** Terminal metadata from `tenant.hc-window`, keyed by terminal address. */
export type WindowMeta = ReadonlyMap<string, WindowAgentMeta>;

const GROUP_RANK: Readonly<Record<(typeof HC_AGENT_GROUPS)[number], number>> = {
	"needs-you": 0,
	done: 1,
	working: 2,
	idle: 3,
};

// Matches `hc-agents/commandr.ts` and `hc-window/commandr.ts`.
const LEADING_EMOJI = /^\p{RGI_Emoji}(?:[\uFE0F\p{Emoji_Modifier}]|\u200D\p{Extended_Pictographic})*/v;
const WINDOW_RETRY_MS = 1_000;

/** Compares two agent strip snapshots by visible kind and rows. */
export const sameAgentsSnapshot = (a: AgentsSnapshot, b: AgentsSnapshot): boolean =>
	a.kind === b.kind && a.total === b.total && sameAgentRows(a.agents, b.agents);

/** The space name in Herdr's `where` label (`<space> / <tab>`), only to group rows here; it never goes on the wire. */
export function spaceNameOfWhere(where: string): string {
	const trimmed = where.trim();
	const sep = trimmed.lastIndexOf(" / ");
	return sep > 0 ? trimmed.slice(0, sep).trim() : trimmed;
}

/** Whether a space name is Commandr (ignoring outer spaces, case, and leading emoji). */
export function isCommandrSpaceName(name: string): boolean {
	return name.trim().replace(LEADING_EMOJI, "").trim().toLowerCase() === "commandr";
}

/** Same start order as `hc-window/team.ts` (`byStart`): older first by created time, then base-36 address order. */
function compareByStart(
	a: { readonly created: number; readonly address: string },
	b: { readonly created: number; readonly address: string },
): number {
	return (
		a.created - b.created ||
		a.address.length - b.address.length ||
		(a.address < b.address ? -1 : a.address > b.address ? 1 : 0)
	);
}

/** Extracts role and space metadata for every live terminal in a `tenant.hc-window` snapshot. */
export function windowMetaOf(live: HcWindowLive): WindowMeta {
	const placeByAddress = new Map<
		string,
		{ readonly space: string; readonly spaceId: string; readonly machine: string; readonly commandrSpace: boolean }
	>();
	for (const space of live.spaces) {
		const isLoose = space.kind === "loose";
		const name = isLoose ? "" : space.name;
		const spaceId = isLoose ? "" : space.id;
		const commandrSpace = !isLoose && isCommandrSpaceName(name);
		for (const tab of space.tabs) {
			for (const node of tab.nodes) {
				if (node.kind === "pane" && node.address !== "" && !placeByAddress.has(node.address)) {
					placeByAddress.set(node.address, { space: name, spaceId, machine: space.machine, commandrSpace });
				}
			}
		}
	}
	const meta = new Map<string, WindowAgentMeta>();
	for (const t of live.terminals) {
		const place = placeByAddress.get(t.address);
		meta.set(t.address, {
			role: t.role,
			space: place?.space ?? "",
			spaceId: place?.spaceId ?? "",
			machine: place?.machine ?? "",
			commandrSpace: place?.commandrSpace ?? false,
			created: t.created,
		});
	}
	return meta;
}

/**
 * Maps and sorts `hc-agents` rows in group order (`needs-you`, `done`, `working`, `idle`), capped at `AGENTS_MAX`.
 * Enriches `role`, `spaceId`, `lead`, and clean space names from `windowMeta` when available; a row without metadata
 * keeps the whole label of `hc-agents` (`<space> / <tab>`). Selects each space's active coordinator before urgency
 * sorting (newest live coordinator running an agent, matching `hc-window/team.ts`).
 */
export const agentStripOf = (agents: readonly HcAgent[], windowMeta?: WindowMeta): readonly AgentRow[] => {
	const rawEntries = agents.map((a, index) => {
		const win = windowMeta?.get(a.address);
		// Without an id the label goes out as Herdr wrote it: the app cuts " / <tab>", and a second cut would take a name apart.
		const fallbackSpace = a.space.trim() || (a.commandr ? (a.folder.split("/").findLast((p) => p !== "") ?? "") : "");
		const space = win !== undefined ? win.space : fallbackSpace;
		const spaceId = win !== undefined ? win.spaceId : "";
		// `hc-agents` sets `commandr` only from `labels["skill.role"] === "coordinator"`, never from terminal name.
		const role = win !== undefined ? win.role : a.commandr ? "coordinator" : "";
		const commandr = a.commandr || (win?.commandrSpace === true && win.role === "coordinator");
		const machine = a.machine || win?.machine || "";
		const slash = a.address.lastIndexOf("/");
		const machineKey = slash < 0 ? "L" : `R:${a.address.slice(0, slash).trim() || machine.trim()}`;
		const isLoose = spaceId === "" && space === "" && !commandr;
		const spaceBucket = isLoose
			? ""
			: spaceId !== ""
				? `${machineKey}\0I:${spaceId}`
				: `${machineKey}\0N:${spaceNameOfWhere(space) || (commandr ? "Commandr" : "")}`;
		return {
			address: a.address,
			name: a.title || a.program || a.address,
			space,
			spaceId,
			group: a.group,
			since: a.since ?? 0,
			machine,
			commandr,
			role,
			created: win?.created ?? 0,
			spaceBucket,
			index,
		};
	});

	// Decide each space's leading coordinator before truncation and urgency sorting (`hc-window/team.ts` activeCoordinator).
	const leadBySpace = new Map<string, (typeof rawEntries)[number]>();
	for (const entry of rawEntries) {
		if (entry.spaceBucket === "" || entry.role !== "coordinator") continue;
		const prev = leadBySpace.get(entry.spaceBucket);
		if (prev === undefined || compareByStart(prev, entry) < 0) {
			leadBySpace.set(entry.spaceBucket, entry);
		}
	}
	const leadAddresses = new Set<string>();
	for (const winner of leadBySpace.values()) leadAddresses.add(winner.address);

	const entries = rawEntries.map((e) => {
		const lead = leadAddresses.has(e.address);
		const row: AgentRow = {
			address: e.address,
			name: e.name,
			space: e.space,
			...(e.spaceId !== "" ? { spaceId: e.spaceId } : {}),
			group: e.group,
			since: e.since,
			machine: e.machine,
			commandr: e.commandr,
			...(e.role !== "" ? { role: e.role } : {}),
			...(lead ? { lead: true } : {}),
		};
		return { row, created: e.created, index: e.index };
	});

	const keepTier = (row: AgentRow): number => {
		if (row.commandr) return 0;
		if (row.group === "needs-you") return 1;
		if (row.lead) return 2;
		if (row.role === "coordinator") return 3;
		return 3 + GROUP_RANK[row.group];
	};
	const kept = new Set(
		[...entries]
			.sort(
				(a, b) =>
					keepTier(a.row) - keepTier(b.row) ||
					GROUP_RANK[a.row.group] - GROUP_RANK[b.row.group] ||
					compareByStart(
						{ created: b.created, address: b.row.address },
						{ created: a.created, address: a.row.address },
					) ||
					a.index - b.index,
			)
			.slice(0, AGENTS_MAX),
	);
	return entries
		.filter((e) => kept.has(e))
		.sort(
			(a, b) =>
				GROUP_RANK[a.row.group] - GROUP_RANK[b.row.group] ||
				Number(b.row.lead === true) - Number(a.row.lead === true) ||
				Number(b.row.role === "coordinator") - Number(a.row.role === "coordinator") ||
				(a.row.role === "coordinator" && b.row.role === "coordinator"
					? compareByStart(
							{ created: b.created, address: b.row.address },
							{ created: a.created, address: a.row.address },
						)
					: 0) ||
				a.index - b.index,
		)
		.map((e) => e.row);
};

/** Watches one `HcAgentsFollowed` reference's state and overview until the reference ends or `ctx` aborts. */
export async function watchHcAgentsRef(
	ref: Reference<typeof HcAgentsFollowed>,
	onUpdate: (state: HcAgentsWatchState) => void,
	ctx: Context,
): Promise<void> {
	let stateWatch: Awaited<ReturnType<typeof ref.state.watch>> | undefined;
	let overviewWatch: Awaited<ReturnType<typeof ref.overview.watch>> | undefined;
	let gen = 0;
	const ended = Promise.withResolvers<void>();
	const emitOverview = (ov: HcOverview) => {
		if (!ctx.abortSignal?.aborted)
			onUpdate(
				ov.kind === "live"
					? { kind: "live", agents: ov.agents }
					: { kind: ov.kind === "lost" ? "no_hc" : "connecting" },
			);
	};
	const stopOverview = () => {
		gen++;
		void overviewWatch?.stop().catch(() => {});
		overviewWatch = undefined;
	};
	const drop = () => {
		if (!ctx.abortSignal?.aborted) onUpdate({ kind: "connecting" });
		ended.resolve();
	};
	const openOverview = async (myGen: number) => {
		try {
			const watch = await ref.overview.watch(ctx);
			if (myGen !== gen || ctx.abortSignal?.aborted) return void watch.stop().catch(() => {});
			overviewWatch = watch;
			emitOverview(watch.value);
			watch.start(async (call) => {
				if (myGen !== gen || ctx.abortSignal?.aborted) return;
				if (call.kind === "value") emitOverview(call.value);
				else drop();
			});
		} catch {
			if (myGen === gen) drop();
		}
	};
	const onState = (state: RefState) => {
		stopOverview();
		if (state.kind === "ended") return drop();
		if (state.kind === "failed") {
			onUpdate({ kind: state.cause.kind === "transient" ? "connecting" : "absent" });
			return;
		}
		onUpdate({ kind: "connecting" });
		if (state.kind === "live") void openOverview(gen);
	};
	const onAbort = () => ended.resolve();
	ctx.abortSignal?.addEventListener("abort", onAbort, { once: true });
	try {
		stateWatch = await ref.state.watch(ctx);
		onState(stateWatch.value);
		stateWatch.start(async (call) => {
			if (ctx.abortSignal?.aborted) return;
			if (call.kind === "value") onState(call.value);
			else drop();
		});
		await ended.promise;
	} finally {
		ctx.abortSignal?.removeEventListener("abort", onAbort);
		stopOverview();
		void stateWatch?.stop().catch(() => {});
	}
}

/** Watches one `HcWindowFollowed` reference for role and space metadata until it ends or `ctx` aborts. */
async function watchHcWindowRef(
	ref: Reference<typeof HcWindowFollowed>,
	onMeta: (meta: WindowMeta | undefined) => void,
	ctx: Context,
): Promise<void> {
	let stateWatch: Awaited<ReturnType<typeof ref.state.watch>> | undefined;
	let overviewWatch: Awaited<ReturnType<typeof ref.overview.watch>> | undefined;
	let gen = 0;
	const ended = Promise.withResolvers<void>();
	const emitOverview = (ov: HcWindowOverview) => {
		if (!ctx.abortSignal?.aborted) onMeta(ov.kind === "live" ? windowMetaOf(ov) : undefined);
	};
	const stopOverview = () => {
		gen++;
		void overviewWatch?.stop().catch(() => {});
		overviewWatch = undefined;
	};
	const drop = () => {
		if (!ctx.abortSignal?.aborted) onMeta(undefined);
		ended.resolve();
	};
	const openOverview = async (myGen: number) => {
		try {
			const watch = await ref.overview.watch(ctx);
			if (myGen !== gen || ctx.abortSignal?.aborted) return void watch.stop().catch(() => {});
			overviewWatch = watch;
			emitOverview(watch.value);
			watch.start(async (call) => {
				if (myGen !== gen || ctx.abortSignal?.aborted) return;
				if (call.kind === "value") emitOverview(call.value);
				else drop();
			});
		} catch {
			if (myGen === gen) drop();
		}
	};
	const onState = (state: RefState) => {
		stopOverview();
		if (state.kind === "ended") return drop();
		onMeta(undefined);
		if (state.kind === "live") void openOverview(gen);
	};
	const onAbort = () => ended.resolve();
	ctx.abortSignal?.addEventListener("abort", onAbort, { once: true });
	try {
		stateWatch = await ref.state.watch(ctx);
		onState(stateWatch.value);
		stateWatch.start(async (call) => {
			if (ctx.abortSignal?.aborted) return;
			if (call.kind === "value") onState(call.value);
			else drop();
		});
		await ended.promise;
	} finally {
		ctx.abortSignal?.removeEventListener("abort", onAbort);
		stopOverview();
		void stateWatch?.stop().catch(() => {});
	}
}

async function followHcWindowMeta(
	host: Host<PiRoamPrincipal>,
	onMeta: (meta: WindowMeta | undefined) => void,
	ctx: Context,
): Promise<void> {
	const signal = ctx.abortSignal;
	while (!signal?.aborted) {
		const ref = host.hold(HcWindowFollowed, {}, ctx);
		try {
			await watchHcWindowRef(ref, onMeta, ctx);
		} catch {
			if (!signal?.aborted) onMeta(undefined);
		} finally {
			ref.release();
		}
		if (signal?.aborted) return;
		await new Promise<void>((resolve) => {
			const finish = () => {
				clearTimeout(timer);
				signal?.removeEventListener("abort", finish);
				resolve();
			};
			const timer = setTimeout(finish, WINDOW_RETRY_MS);
			signal?.addEventListener("abort", finish, { once: true });
		});
	}
}

/**
 * Follows `tenant.hc-agents` (`followed`) on `host` until `ctx` aborts without keeping stale agents across reload,
 * enriching `role` and space names from `tenant.hc-window` (`followed`) when installed.
 */
export async function followHcAgents(
	host: Host<PiRoamPrincipal>,
	onChange: (snapshot: AgentsSnapshot) => void,
	ctx: Context,
): Promise<void> {
	if (ctx.abortSignal?.aborted) return;
	const ref = host.hold(HcAgentsFollowed, {}, ctx);
	const localStop = new AbortController();
	const onParentAbort = () => localStop.abort();
	ctx.abortSignal?.addEventListener("abort", onParentAbort, { once: true });
	const subCtx = withAbortSignal(localStop.signal, ctx);
	let last: AgentsSnapshot | undefined;
	let agentsState: HcAgentsWatchState = { kind: "connecting" };
	let windowMeta: WindowMeta | undefined;
	const emit = () => {
		if (ctx.abortSignal?.aborted) return;
		const next: AgentsSnapshot =
			agentsState.kind === "live"
				? { kind: "live", agents: agentStripOf(agentsState.agents, windowMeta), total: agentsState.agents.length }
				: { kind: agentsState.kind, agents: [], total: 0 };
		if (last !== undefined && sameAgentsSnapshot(last, next)) return;
		last = next;
		onChange(next);
	};
	emit();
	const winDone = followHcWindowMeta(
		host,
		(nextMeta) => {
			windowMeta = nextMeta;
			if (agentsState.kind === "live") emit();
		},
		subCtx,
	);
	try {
		await watchHcAgentsRef(
			ref,
			(s) => {
				agentsState = s;
				emit();
			},
			ctx,
		);
	} finally {
		localStop.abort();
		ctx.abortSignal?.removeEventListener("abort", onParentAbort);
		ref.release();
		await winDone;
	}
}
