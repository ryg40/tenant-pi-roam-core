// The agent strip: watches `tenant.hc-agents`'s `followed` object when served and keeps at most 30 rows in group order.

import type { Context, Host, PiRoamPrincipal, Reference, RefState } from "@earendil-works/pi-roam/v1";
import { type HC_AGENT_GROUPS, type HcAgent, HcAgentsFollowed, type HcOverview } from "./joints.ts";
import { AGENTS_MAX, type AgentRow, sameAgentRows } from "./wire.ts";

/** Current state of the agent strip from `tenant.hc-agents`. */
export type AgentsSnapshot = {
	readonly kind: "absent" | "connecting" | "no_hc" | "live";
	readonly agents: readonly AgentRow[];
};

/** Live state reported by a watched `HcAgentsFollowed` reference. */
export type HcAgentsWatchState =
	| { readonly kind: "absent" | "connecting" | "no_hc" }
	| { readonly kind: "live"; readonly agents: readonly HcAgent[] };

const GROUP_RANK: Readonly<Record<(typeof HC_AGENT_GROUPS)[number], number>> = {
	"needs-you": 0,
	done: 1,
	working: 2,
	idle: 3,
};

/** Compares two agent strip snapshots by visible kind and rows. */
export const sameAgentsSnapshot = (a: AgentsSnapshot, b: AgentsSnapshot): boolean =>
	a.kind === b.kind && sameAgentRows(a.agents, b.agents);

/** Maps and sorts `hc-agents` rows in group order (`needs-you`, `done`, `working`, `idle`), capped at 30. */
export const agentStripOf = (agents: readonly HcAgent[]): readonly AgentRow[] =>
	[...agents]
		.sort((a, b) => GROUP_RANK[a.group] - GROUP_RANK[b.group])
		.slice(0, AGENTS_MAX)
		.map((a) => ({
			address: a.address,
			name: a.title || a.program || a.address,
			space: a.space,
			group: a.group,
			since: a.since ?? 0,
		}));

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

/** Follows `tenant.hc-agents` (`followed`) on `host` until `ctx` aborts without keeping stale agents across reload. */
export async function followHcAgents(
	host: Host<PiRoamPrincipal>,
	onChange: (snapshot: AgentsSnapshot) => void,
	ctx: Context,
): Promise<void> {
	if (ctx.abortSignal?.aborted) return;
	const ref = host.hold(HcAgentsFollowed, {}, ctx);
	let last: AgentsSnapshot | undefined;
	const emit = (next: AgentsSnapshot) => {
		if (ctx.abortSignal?.aborted || (last !== undefined && sameAgentsSnapshot(last, next))) return;
		last = next;
		onChange(next);
	};
	emit({ kind: "connecting", agents: [] });
	try {
		await watchHcAgentsRef(
			ref,
			(s) =>
				emit(s.kind === "live" ? { kind: "live", agents: agentStripOf(s.agents) } : { kind: s.kind, agents: [] }),
			ctx,
		);
	} finally {
		ref.release();
	}
}
