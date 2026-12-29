// The team of a space: the tab of each terminal by its role, the coordinators in the order in which they started, and
// how the tiles of a tab are arranged. Pure functions. The roles are those that the herdr skill writes into the label
// `skill.role`.

import type { Box } from "./neighbours.ts";
import type { Ended, Live, Space, Terminal } from "./own.ts";

/** The tabs, in their order. `other` holds each terminal without one of the known roles. */
export const TEAM_TABS = ["coordinator", "scouts", "workers", "reviewers", "other"] as const;

/** One of the tabs. */
export type TeamTab = (typeof TEAM_TABS)[number];

/** The role of a coordinator that handed its work over. */
const RETIRED = "retired-coordinator";

/** The tab of a terminal with this role. */
export function teamTabOf(role: string): TeamTab {
	switch (role) {
		case "coordinator":
		case RETIRED:
			return "coordinator";
		case "scout":
		case "researcher":
			return "scouts";
		case "worker":
			return "workers";
		case "reviewer":
			return "reviewers";
		default:
			return "other";
	}
}

/** What a tile shows: a terminal of now, or a coordinator that ended. */
export type Member = ({ readonly kind: "live" } & Terminal) | ({ readonly kind: "ended" } & Ended);

/** The live terminals of `space` by tab. */
export type Team = Readonly<Record<TeamTab, readonly Terminal[]>>;

/** The team of `space`. In each tab the order is that of the starts, so no tile changes its place when one comes. */
export function teamOf(space: Space, terminals: readonly Terminal[]): Team {
	const inside = new Set(space.tabs.flatMap(({ nodes }) => nodes.map(({ address }) => address)));
	const team: Record<TeamTab, Terminal[]> = { coordinator: [], scouts: [], workers: [], reviewers: [], other: [] };
	for (const terminal of terminals) if (inside.has(terminal.address)) team[teamTabOf(terminal.role)].push(terminal);
	for (const tab of TEAM_TABS) team[tab].sort(byStart);
	return team;
}

/** The members of a tab: its live terminals, and for the coordinators also those that ended. */
export function membersOf(team: Team, tab: TeamTab, space: Space, { ended }: Live): readonly Member[] {
	const now = team[tab].map((terminal): Member => ({ kind: "live", ...terminal }));
	if (tab !== "coordinator") return now;
	const before = ended.filter((one) => one.space === space.id).map((one): Member => ({ kind: "ended", ...one }));
	return [...before, ...now].sort(byStart);
}

/** Whether a live terminal with this role is a coordinator that did not hand its work over. */
export function isLeading(role: string): boolean {
	return teamTabOf(role) === "coordinator" && role !== RETIRED;
}

/** The coordinator of the space, by Herdr's rule: the newest one with the role that runs an agent, else the newest. */
export function activeCoordinator(team: Team): string | undefined {
	const candidates = team.coordinator.filter(({ role }) => isLeading(role));
	return (candidates.findLast(({ group }) => group !== null) ?? candidates.at(-1))?.address;
}

/** A parent such as Commandr can run outside the project that it started. */
export function runningOf(terminals: readonly Terminal[]): ReadonlySet<string> {
	return new Set(terminals.filter(({ role }) => role !== RETIRED).map(({ address }) => address));
}

/** The newest successor wins even between two independent lines in one space; otherwise use the oldest candidate. */
export function inCharge(team: Team, running: ReadonlySet<string>): Terminal | undefined {
	const candidates = team.coordinator.filter(({ role, group }) => isLeading(role) && group !== null);
	return candidates.findLast(({ parent }) => parent !== "" && !running.has(parent)) ?? candidates[0];
}

/** One end of a start of one coordinator by another. `handed`: the older one gave its work away. */
export type Handover = { readonly name: string; readonly handed: boolean };

/** Who started `member` and whom it started among the coordinators `all`: hc names the parent, a label the handover. */
export function handoversOf(
	member: Member,
	all: readonly Member[],
): { readonly from: Handover | undefined; readonly to: Handover | undefined } {
	const from = all.find(({ address }) => address === member.parent);
	const to = all.findLast(({ parent }) => parent === member.address);
	return {
		from: from && { name: nameOf(from), handed: from.role === RETIRED },
		to: to && { name: nameOf(to), handed: member.role === RETIRED },
	};
}

/** The name of a member: the one in hc, by which the herdr skill calls it, else its title. */
export function nameOf(member: { readonly name: string; readonly title?: string; readonly address: string }): string {
	return member.name || member.title || member.address;
}

/**
 * The columns and rows of `count` tiles. As many columns as the smallest square needs that holds them all: 1, 2 for up
 * to 4, 3 for up to 9. A terminal cell is about twice as high as wide and a page wider than high, so equal numbers of
 * columns and rows give each terminal the best of both: at 1440 px, three columns still have some 55 characters.
 */
export function gridOfTiles(count: number): { readonly columns: number; readonly rows: number } {
	const columns = Math.max(1, Math.ceil(Math.sqrt(count)));
	return { columns, rows: Math.max(1, Math.ceil(count / columns)) };
}

/** Where the tiles of `addresses` are when none of them is large. */
export function boxesOfTiles(addresses: readonly string[]): Box[] {
	const { columns, rows } = gridOfTiles(addresses.length);
	const inLast = addresses.length % columns || columns;
	return addresses.map((address, index) => {
		const inRow = index < addresses.length - inLast ? columns : inLast;
		const [width, height] = [1 / inRow, 1 / rows];
		return { address, x: (index % columns) * width, y: Math.floor(index / columns) * height, width, height };
	});
}

/** Where the open terminals of `addresses` are that stand below each other: their heights do not matter. */
export function boxesInStack(addresses: readonly string[]): Box[] {
	return addresses.map((address, index) => ({ address, x: 0, y: index, width: 1, height: 1 }));
}

/** hc counts its addresses in base 36: of two with the same start time, the shorter or smaller one is older. */
function byStart(a: Ended | Terminal, b: Ended | Terminal): number {
	return a.created - b.created || a.address.length - b.address.length || (a.address < b.address ? -1 : 1);
}
