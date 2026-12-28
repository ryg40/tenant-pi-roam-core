// Groups listed agents into servr's block order (`chat_front.py` `inbox_layout`): named local spaces first, then
// checked remote coordinators by machine, then local agents without a space ("Other"). Within each local block, task
// workers stand directly below their coordinator (in the coordinator's space) and each cluster sorts by servr state
// priority (blocked, working, idle, then the rest), breaking ties by the present bridge list order (`agent.order`).

import type { ListedAgent } from "./own.ts";

/** One rendered row inside a block, with whether it is indented below a coordinator. */
export type ListedEntry = {
	readonly agent: ListedAgent;
	readonly linked: boolean;
};

/** One space or remote machine block in the rail and in the inbox stage. */
export type AgentBlock = {
	readonly key: string;
	readonly label: string;
	readonly machine: string | null;
	readonly other: boolean;
	readonly waiting: number;
	readonly entries: readonly ListedEntry[];
};

const REMOTE_MACHINE = /^[a-z0-9][a-z0-9-]{0,31}$/;
const REMOTE_ADDRESS = /^([a-z0-9][a-z0-9-]{0,31})\/t[0-9a-z]+$/;

function isLocalTerminal(agent: ListedAgent): boolean {
	return agent.machine === "" && !agent.address.includes("/");
}

/** Matches servr `chat_front.py` `is_remote_coordinator`: non-local, role `coordinator`, valid `<machine>/t[0-9a-z]+`. */
function isRemoteCoordinator(agent: ListedAgent): boolean {
	if (isLocalTerminal(agent) || agent.role !== "coordinator") return false;
	if (!REMOTE_MACHINE.test(agent.machine) || agent.address.length > 128) return false;
	const match = REMOTE_ADDRESS.exec(agent.address);
	return match?.[1] === agent.machine;
}

/** ServR's page state rank (`chat_front.py` `STATE_RANK`): blocked, working, idle, then everything else. */
function rankOf(agent: ListedAgent): number {
	switch (agent.state) {
		case "blocked":
			return 0;
		case "working":
			return 1;
		case "idle":
			return 2;
		default:
			return 3;
	}
}

const byUrgency = (a: ListedAgent, b: ListedAgent) => rankOf(a) - rankOf(b) || a.order - b.order;

type Cluster = {
	readonly rank: number;
	readonly order: number;
	readonly entries: readonly ListedEntry[];
};

/** Groups `agents` into servr's blocks: local spaces with coordinator-worker clustering, then remote coordinators. */
export function blocksOf(agents: readonly ListedAgent[], otherLabel: string): readonly AgentBlock[] {
	const localAgents = agents.filter(isLocalTerminal);
	const remoteAgents = agents.filter(isRemoteCoordinator);

	const coordinators = new Map<string, ListedAgent>();
	for (const agent of localAgents) {
		if (agent.role === "coordinator") coordinators.set(agent.address, agent);
	}
	const tasksByCoordinator = new Map<string, ListedAgent[]>();
	const linkedAddresses = new Set<string>();
	for (const agent of localAgents) {
		if (agent.role === "coordinator" || agent.coordinator === "") continue;
		const coord = coordinators.get(agent.coordinator);
		if (coord === undefined) continue;
		linkedAddresses.add(agent.address);
		const list = tasksByCoordinator.get(coord.address);
		if (list === undefined) tasksByCoordinator.set(coord.address, [agent]);
		else list.push(agent);
	}

	const local = new Map<string, Cluster[]>();
	for (const agent of localAgents) {
		if (linkedAddresses.has(agent.address)) continue;
		const children = (tasksByCoordinator.get(agent.address) ?? []).toSorted(byUrgency);
		const entries: ListedEntry[] = [
			{ agent, linked: false },
			...children.map((child): ListedEntry => ({ agent: child, linked: true })),
		];
		let rank = rankOf(agent);
		let order = agent.order;
		for (const child of children) {
			const childRank = rankOf(child);
			if (childRank < rank) rank = childRank;
			if (child.order < order) order = child.order;
		}
		const cluster: Cluster = { rank, order, entries };
		const bucket = local.get(agent.space);
		if (bucket === undefined) local.set(agent.space, [cluster]);
		else bucket.push(cluster);
	}

	const remote = new Map<string, Cluster[]>();
	for (const agent of remoteAgents) {
		const cluster: Cluster = {
			rank: rankOf(agent),
			order: agent.order,
			entries: [{ agent, linked: false }],
		};
		const bucket = remote.get(agent.machine);
		if (bucket === undefined) remote.set(agent.machine, [cluster]);
		else bucket.push(cluster);
	}

	const buildBlock = (
		key: string,
		label: string,
		machine: string | null,
		other: boolean,
		clusters: Cluster[],
	): { readonly block: AgentBlock; readonly order: number } => {
		clusters.sort((a, b) => a.rank - b.rank || a.order - b.order);
		const entries = clusters.flatMap((cluster) => cluster.entries);
		let minOrder = Number.POSITIVE_INFINITY;
		let waiting = 0;
		for (const { agent } of entries) {
			if (agent.order < minOrder) minOrder = agent.order;
			if (agent.state === "blocked") waiting += 1;
		}
		return { block: { key, label, machine, other, waiting, entries }, order: minOrder };
	};
	const byBlockOrder = (
		a: { readonly block: AgentBlock; readonly order: number },
		b: { readonly block: AgentBlock; readonly order: number },
	) => Number(b.block.waiting > 0) - Number(a.block.waiting > 0) || a.order - b.order;

	const named = [...local.entries()]
		.filter(([space]) => space !== "")
		.map(([space, clusters]) => buildBlock(`space:${space}`, space, null, false, clusters))
		.sort(byBlockOrder)
		.map(({ block }) => block);
	const machines = [...remote.entries()]
		.map(([machine, clusters]) => buildBlock(`machine:${machine}`, machine, machine, false, clusters))
		.sort(byBlockOrder)
		.map(({ block }) => block);
	const none = local.get("");
	const other = none === undefined ? [] : [buildBlock("other", otherLabel, null, true, none).block];
	return [...named, ...machines, ...other];
}
