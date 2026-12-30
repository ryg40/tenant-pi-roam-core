// The Coding rail's project rows: one per space whose coordinator hc still knows. In a space without roles, as without
// the kit, the agent in the oldest terminal leads.

import { withCommandrFirst } from "./commandr.ts";
import type { Ended, Live, Space, Terminal } from "./own.ts";
import { machineOf } from "./pages.ts";
import { inCharge, runningOf, TEAM_TABS, teamOf } from "./team.ts";

/** The agent in charge, its direct predecessor and the other agents folded below it. */
export type Project = {
	readonly space: Space;
	readonly inCharge: Terminal | Ended;
	readonly before?: Terminal["before"];
	readonly agents: readonly Terminal[];
	readonly mark: "needs-you" | "failed" | "working" | "done" | "waits" | "endedState" | null;
};

/** Projects in the window's order, Commandr first. */
export function projectsOf(live: Live): readonly Project[] {
	const projects: Project[] = [];
	const running = runningOf(live.terminals);
	const ended = Map.groupBy(live.ended, (one) => one.space);
	// The window leaves out spaces with no live tab. Only Coding needs those last coordinators.
	const spaces = new Map(live.spaces.map((space) => [space.id, space]));
	for (const [id, [last]] of ended) {
		if (!id || !last || spaces.has(id)) continue;
		const machine = machineOf(last.address);
		if (machine && !live.machines.some((m) => m.name === machine && m.state === "connected")) continue;
		spaces.set(id, { id, name: last.project, machine: machine ?? "", kind: "space", tabs: [] });
	}
	for (const space of withCommandrFirst({ ...live, spaces: [...spaces.values()] }).spaces) {
		if (space.kind === "loose") continue;
		const team = teamOf(space, live.terminals);
		// A role without a tab of its own counts too. `ended` holds only coordinators.
		const hasRole = ended.has(space.id) || TEAM_TABS.some((tab) => team[tab].some(({ role }) => role !== ""));
		const leader = hasRole
			? inCharge(team, running)
			: team.other.find(({ group, parent }) => group !== null && parent === "");
		const agents = TEAM_TABS.flatMap((tab) => team[tab]).filter((one) => one !== leader && one.group !== null);
		if (!leader) {
			// A retired agent is still running during the gap before a handoff or a rollback.
			if (team.coordinator.some((one) => one.group !== null)) continue;
			const shell = team.coordinator.at(-1);
			const closed = ended.get(space.id)?.[0];
			const last = !closed || (shell && shell.created > closed.created) ? shell : closed;
			if (last?.resume) projects.push({ space, inCharge: last, agents, mark: "endedState" });
			continue;
		}
		projects.push({
			space,
			inCharge: leader,
			agents,
			mark: markOf(leader, agents),
			before: leader.before,
		});
	}
	return projects;
}

function markOf(leader: Terminal, agents: readonly Terminal[]): Project["mark"] {
	const needsOwner = (one: Terminal) => one.group === "needs-you" && !one.failed;
	if (needsOwner(leader) || agents.some(needsOwner)) return "needs-you";
	if (leader.failed || agents.some((one) => one.failed)) return "failed";
	if (leader.group === "working" || leader.group === "done") return leader.group;
	return agents.some((one) => one.group === "working") ? "waits" : null;
}
