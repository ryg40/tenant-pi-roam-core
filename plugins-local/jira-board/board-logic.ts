// Pure board calculations: column grouping with optimistic moves, sprint rail geometry, reachability, and ages.

import type { Board, Column, Details, Epic, Move, Ticket, Transition } from "./own.ts";

/** One day in milliseconds. */
const DAY_MS = 24 * 60 * 60_000;

/** An optimistic card move laid over the server's tickets until Jira answers or the user chooses a way. */
export type CardOverlay =
	| {
			readonly kind: "pending";
			readonly seq: number;
			readonly toColumn: string;
			readonly beside: Move["beside"];
			readonly seen: string;
	  }
	| {
			readonly kind: "choose";
			readonly seq: number;
			readonly toColumn: string;
			readonly beside: Move["beside"];
			readonly seen: string;
			readonly ways: readonly Transition[];
	  };

/** One column with its ordered tickets and aggregated points. */
export type ColumnGroup = {
	readonly column: Column;
	readonly tickets: readonly Ticket[];
	readonly points: number;
};

/** One segment of the sprint rail's work track. */
export type RailSegment = {
	readonly column: Column;
	readonly value: number;
	readonly share: number;
	readonly points: number;
	readonly count: number;
};

/** Geometry of the sprint rail. */
export type SprintRail = {
	readonly byPoints: boolean;
	readonly totalWork: number;
	readonly segments: readonly RailSegment[];
	readonly time: {
		readonly days: number;
		readonly elapsedRatio: number;
		readonly daysLeft: number;
	} | null;
};

/** How close a ticket's due day is. */
export type DueBadge =
	| { readonly kind: "late"; readonly days: number }
	| { readonly kind: "today" }
	| { readonly kind: "soon"; readonly days: number };

/** Groups `board.tickets` into columns with active client overlays applied; unchanged ticket objects stay identical. */
export function groupBoardColumns(board: Board, overlays: ReadonlyMap<string, CardOverlay>): ColumnGroup[] {
	const lists = new Map<string, Ticket[]>();
	for (const column of board.columns) lists.set(column.id, []);
	const overlaid = new Map<string, { ticket: Ticket; overlay: CardOverlay }>();
	for (const ticket of board.tickets) {
		const overlay = overlays.get(ticket.key);
		if (overlay !== undefined) {
			overlaid.set(ticket.key, { ticket, overlay });
			continue;
		}
		lists.get(ticket.column)?.push(ticket);
	}
	// Apply overlays in sequence order so two overlapping drops targeting each other behave predictably.
	const ordered = [...overlaid.values()].sort((a, b) => a.overlay.seq - b.overlay.seq);
	for (const { ticket, overlay } of ordered) {
		const target = lists.get(overlay.toColumn) ?? lists.get(ticket.column);
		if (target === undefined) continue;
		const beside = overlay.beside;
		if (beside === null) {
			target.push(ticket);
			continue;
		}
		const at = target.findIndex((item) => item.key === beside.key);
		if (at < 0) target.push(ticket);
		else target.splice(beside.side === "before" ? at : at + 1, 0, ticket);
	}
	return board.columns.map((column) => {
		const tickets = lists.get(column.id) ?? [];
		let points = 0;
		for (const ticket of tickets) points += ticket.points ?? 0;
		return { column, tickets, points };
	});
}

/** Builds a lookup map of epics by key. */
export function epicsByKey(epics: readonly Epic[]): ReadonlyMap<string, Epic> {
	const map = new Map<string, Epic>();
	for (const epic of epics) map.set(epic.key, epic);
	return map;
}

/**
 * The columns that a card with the status `seen` can go to from `fromColumn`, which always is one of them. `null`: not
 * known, for the ticket has another status by now. A move then ends as `changed`, and the card says why.
 */
export function allowedColumnsFor(
	board: Board,
	fromColumn: string,
	seen: string,
	{ ticket, transitions }: Details,
): ReadonlySet<string> | null {
	if (ticket.status.id !== seen) return null;
	const allowed = new Set<string>([fromColumn]);
	const reachable = new Set<string>();
	for (const transition of transitions) reachable.add(transition.status.id);
	for (const column of board.columns) {
		if (column.statuses.some((status) => reachable.has(status.id))) allowed.add(column.id);
	}
	return allowed;
}

/** Computes the sprint rail tracks: done segments at the left end, then remaining columns closest-to-done first. */
export function sprintRailOf(board: Board, groups: readonly ColumnGroup[], now: number): SprintRail {
	let sumPoints = 0;
	let sumCount = 0;
	for (const group of groups) {
		sumPoints += group.points;
		sumCount += group.tickets.length;
	}
	const byPoints = sumPoints > 0;
	const totalWork = byPoints ? sumPoints : sumCount;
	// Done sits at the left end so its right edge compares directly against the time track's "today" line.
	const done = groups.filter((group) => group.column.stage === "done");
	const rest = groups.filter((group) => group.column.stage !== "done").toReversed();
	const ordered = [...done, ...rest];
	const segments: RailSegment[] = ordered.map((group) => {
		const value = byPoints ? group.points : group.tickets.length;
		return {
			column: group.column,
			value,
			share: totalWork === 0 ? 0 : value / totalWork,
			points: group.points,
			count: group.tickets.length,
		};
	});
	const sprint = board.sprint;
	if (sprint === null || sprint.start === null || sprint.end === null || sprint.end <= sprint.start) {
		return { byPoints, totalWork, segments, time: null };
	}
	const span = sprint.end - sprint.start;
	const days = Math.max(1, Math.round(span / DAY_MS));
	const elapsedRatio = Math.min(1, Math.max(0, (now - sprint.start) / span));
	const daysLeft = calendarDays(now, sprint.end);
	return { byPoints, totalWork, segments, time: { days, elapsedRatio, daysLeft } };
}

/** The last midnight in the time zone of this computer. */
export function dayStart(now: number): number {
	return new Date(now).setHours(0, 0, 0, 0);
}

/** How many midnights lie between two times in the time zone of this computer; below 0 when `to` is on an earlier day. */
export function calendarDays(from: number, to: number): number {
	// Rounded: a day on which the clocks change has 23 or 25 hours.
	return Math.round((dayStart(to) - dayStart(from)) / DAY_MS);
}

/** Whole days a ticket has stayed in its current status (0 or more). */
export function ageDaysOf(since: number, now: number): number {
	return Math.max(0, Math.floor((now - since) / DAY_MS));
}

/** Near or late due badge; returns null for done cards, no due date, or dates more than 3 days away. */
export function dueBadgeOf(due: string | null, stage: Column["stage"], now: number): DueBadge | null {
	if (due === null || stage === "done") return null;
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(due);
	if (match === null) return null;
	const diff = calendarDays(now, new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).getTime());
	if (diff < 0) return { kind: "late", days: Math.abs(diff) };
	if (diff === 0) return { kind: "today" };
	if (diff <= 3) return { kind: "soon", days: diff };
	return null;
}

/** Computes the `beside` anchor for inserting at `index` inside `keys` (excluding the moving card). */
export function besideAt(keys: readonly string[], index: number): Move["beside"] {
	if (keys.length === 0) return null;
	if (index < keys.length) {
		const next = keys[index];
		return next === undefined ? null : { side: "before", key: next };
	}
	const prev = keys.at(-1);
	return prev === undefined ? null : { side: "after", key: prev };
}
