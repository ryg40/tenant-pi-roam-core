// Pure filter, lane grouping, option extraction, and localStorage persistence for the board view.

import type { ColumnGroup } from "./board-logic.ts";
import type { Board, Epic, Person, Ticket, TicketType } from "./own.ts";
import type { View, ViewChange } from "./own-chat.ts";

/** Sentinel id for unassigned tickets in the people filter (Jira ids are non-empty). */
export const UNASSIGNED_ID = "";

/** Sentinel key for tickets without an epic in the epic filter (Jira keys are non-empty). */
export const NO_EPIC_KEY = "";

/** How cards are grouped into horizontal swimlanes. */
export type LaneMode = "none" | "epic" | "person";

/** Active client-side filters. OR within one field, AND across fields. */
export type BoardFilter = {
	readonly query: string;
	readonly people: readonly string[];
	readonly epics: readonly string[];
	readonly types: readonly string[];
	/** Only these tickets, by key; empty: all. The chat sets it. */
	readonly only: readonly string[];
};

/** Persisted toolbar state per board. */
export type BoardViewPrefs = {
	readonly filter: BoardFilter;
	readonly lanes: LaneMode;
	readonly folded: readonly string[];
	/** The columns that do not show, by id. */
	readonly hidden: readonly string[];
};

/** One selectable person entry in the toolbar face strip. */
export type PersonOption = {
	readonly id: string;
	readonly person: Person | null;
};

/** One selectable epic entry in the epic filter menu. */
export type EpicOption = {
	readonly key: string;
	readonly epic: Epic | null;
	readonly count: number;
};

/** One horizontal swimlane row over the board's columns. */
export type LaneGroup = {
	readonly id: string;
	readonly kind: "epic" | "person";
	readonly epic: Epic | null;
	readonly epicKey: string;
	readonly person: Person | null;
	readonly cells: readonly (readonly Ticket[])[];
	readonly count: number;
	readonly totalCount: number;
};

/** An empty filter with nothing active. */
export const EMPTY_FILTER: BoardFilter = {
	query: "",
	people: [],
	epics: [],
	types: [],
	only: [],
};

/** Default toolbar state before anything is saved. */
export const DEFAULT_PREFS: BoardViewPrefs = {
	filter: EMPTY_FILTER,
	lanes: "none",
	folded: [],
	hidden: [],
};

const STORAGE_PREFIX = "tenant.jira-board:view:";

/** Whether any search word or filter selection is currently active. */
export function hasActiveFilter(filter: BoardFilter): boolean {
	const { query, people, epics, types, only } = filter;
	return query.trim() !== "" || [people, epics, types, only].some((list) => list.length > 0);
}

/** Toggles `value` inside an immutable string list. */
export function toggleValue(list: readonly string[], value: string): readonly string[] {
	return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

/** Filters each column group in place of its tickets without changing unchanged ticket object identities. */
export function filterColumnGroups(groups: readonly ColumnGroup[], filter: BoardFilter): ColumnGroup[] {
	if (!hasActiveFilter(filter)) return groups as ColumnGroup[];
	const words = filter.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
	const people = filter.people.length > 0 ? new Set(filter.people) : null;
	const epics = filter.epics.length > 0 ? new Set(filter.epics) : null;
	const types = filter.types.length > 0 ? new Set(filter.types) : null;
	const only = filter.only.length > 0 ? new Set(filter.only) : null;

	return groups.map((group) => {
		const tickets: Ticket[] = [];
		let points = 0;
		for (const ticket of group.tickets) {
			if (only !== null && !only.has(ticket.key)) continue;
			if (!matchesTicket(ticket, words, people, epics, types)) continue;
			tickets.push(ticket);
			points += ticket.points ?? 0;
		}
		return { column: group.column, tickets, points };
	});
}

function matchesTicket(
	ticket: Ticket,
	words: readonly string[],
	people: ReadonlySet<string> | null,
	epics: ReadonlySet<string> | null,
	types: ReadonlySet<string> | null,
): boolean {
	if (people !== null && !people.has(ticket.assignee?.id ?? UNASSIGNED_ID)) return false;
	if (epics !== null && !epics.has(ticket.epic ?? NO_EPIC_KEY)) return false;
	if (types !== null && !types.has(ticket.type.id)) return false;
	if (words.length === 0) return true;
	const key = ticket.key.toLowerCase();
	const summary = ticket.summary.toLowerCase();
	const labels = ticket.labels.map((label) => label.toLowerCase());
	for (const word of words) {
		if (key.includes(word) || summary.includes(word)) continue;
		if (!labels.some((label) => label.includes(word))) return false;
	}
	return true;
}

/** The columns of `groups` that show. All of them when `hidden` names each: a board without a column shows nothing. */
export function withoutHidden(groups: readonly ColumnGroup[], hidden: readonly string[]): readonly ColumnGroup[] {
	if (hidden.length === 0) return groups;
	const shown = groups.filter(({ column }) => !hidden.includes(column.id));
	return shown.length === 0 ? groups : shown;
}

/** What `prefs` shows, as the chat gets it. */
export function viewOf({ filter, lanes, hidden }: BoardViewPrefs): View {
	const { query, people, epics, types, only } = filter;
	const lists = { people: [...people], epics: [...epics], types: [...types], only: [...only], hidden: [...hidden] };
	return { query: query.slice(0, 500), lanes, ...lists };
}

/** `prefs` with a change by the chat. */
export function withView(prefs: BoardViewPrefs, change: ViewChange): BoardViewPrefs {
	const { lanes = prefs.lanes, hidden = prefs.hidden, ...filter } = change;
	return { ...prefs, lanes, hidden, filter: { ...prefs.filter, ...filter } };
}

/** `prefs` on a board with `types`: a saved type that the board does not have filters nothing. */
export function withTypesOf(prefs: BoardViewPrefs, types: readonly TicketType[]): BoardViewPrefs {
	const { filter } = prefs;
	const there = filter.types.filter((id) => types.some((type) => type.id === id));
	return there.length === filter.types.length ? prefs : { ...prefs, filter: { ...filter, types: there } };
}

/** Counts visible tickets across column groups. */
export function countGroupTickets(groups: readonly ColumnGroup[]): number {
	let total = 0;
	for (const group of groups) total += group.tickets.length;
	return total;
}

/** Collects unique people on the board sorted by name, followed by Nobody when any card is unassigned. */
export function collectPeopleOptions(tickets: readonly Ticket[]): PersonOption[] {
	const seen = new Map<string, Person>();
	let hasUnassigned = false;
	for (const ticket of tickets) {
		if (ticket.assignee === null) hasUnassigned = true;
		else if (!seen.has(ticket.assignee.id)) seen.set(ticket.assignee.id, ticket.assignee);
	}
	const sorted = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
	const options: PersonOption[] = sorted.map((person) => ({ id: person.id, person }));
	if (hasUnassigned) options.push({ id: UNASSIGNED_ID, person: null });
	return options;
}

/** Collects epics in board order, plus No epic when any card has no epic. */
export function collectEpicOptions(board: Board): EpicOption[] {
	const counts = new Map<string, number>();
	let noEpic = 0;
	for (const ticket of board.tickets) {
		if (ticket.epic === null) noEpic += 1;
		else counts.set(ticket.epic, (counts.get(ticket.epic) ?? 0) + 1);
	}
	const options: EpicOption[] = board.epics.map((epic) => ({
		key: epic.key,
		epic,
		count: counts.get(epic.key) ?? epic.all,
	}));
	if (noEpic > 0) options.push({ key: NO_EPIC_KEY, epic: null, count: noEpic });
	return options;
}

/** Collects board types plus any extra type present on tickets on the board. */
export function collectTypeOptions(board: Board): TicketType[] {
	const seen = new Map<string, TicketType>();
	for (const type of board.types) seen.set(type.id, type);
	for (const ticket of board.tickets) {
		if (!seen.has(ticket.type.id)) seen.set(ticket.type.id, ticket.type);
	}
	return [...seen.values()];
}

/** Builds ordered swimlanes from all and filtered column groups, keeping cards identical for memoization. */
export function buildLanes(
	board: Board,
	allGroups: readonly ColumnGroup[],
	filteredGroups: readonly ColumnGroup[],
	mode: "epic" | "person",
	filtered: boolean,
): LaneGroup[] {
	const colCount = allGroups.length;
	const entries = mode === "epic" ? epicLaneOrder(board) : personLaneOrder(board);
	const byId = new Map<string, LaneDraft>();
	const ensure = (entry: LaneSeed): LaneDraft => {
		let draft = byId.get(entry.id);
		if (draft === undefined) {
			draft = {
				...entry,
				cells: Array.from({ length: colCount }, () => []),
				count: 0,
				totalCount: 0,
			};
			byId.set(entry.id, draft);
		}
		return draft;
	};
	for (const entry of entries) ensure(entry);

	for (const group of allGroups) {
		for (const ticket of group.tickets) {
			const id = laneIdOf(ticket, mode);
			const draft = ensure(seedForTicket(ticket, mode, id));
			draft.totalCount += 1;
		}
	}
	for (let col = 0; col < filteredGroups.length; col += 1) {
		const group = filteredGroups[col];
		if (group === undefined) continue;
		for (const ticket of group.tickets) {
			const id = laneIdOf(ticket, mode);
			const draft = ensure(seedForTicket(ticket, mode, id));
			draft.cells[col]?.push(ticket);
			draft.count += 1;
		}
	}

	const result: LaneGroup[] = [];
	for (const draft of byId.values()) {
		if (filtered && draft.count === 0) continue;
		result.push(draft);
	}
	return result;
}

type LaneSeed = {
	readonly id: string;
	readonly kind: "epic" | "person";
	readonly epic: Epic | null;
	readonly epicKey: string;
	readonly person: Person | null;
};

type LaneDraft = LaneSeed & {
	readonly cells: Ticket[][];
	count: number;
	totalCount: number;
};

function laneIdOf(ticket: Ticket, mode: "epic" | "person"): string {
	return mode === "epic" ? `epic:${ticket.epic ?? NO_EPIC_KEY}` : `person:${ticket.assignee?.id ?? UNASSIGNED_ID}`;
}

function seedForTicket(ticket: Ticket, mode: "epic" | "person", id: string): LaneSeed {
	if (mode === "epic") {
		return { id, kind: "epic", epic: null, epicKey: ticket.epic ?? NO_EPIC_KEY, person: null };
	}
	return { id, kind: "person", epic: null, epicKey: "", person: ticket.assignee };
}

function epicLaneOrder(board: Board): LaneSeed[] {
	const seeds: LaneSeed[] = board.epics.map((epic) => ({
		id: `epic:${epic.key}`,
		kind: "epic",
		epic,
		epicKey: epic.key,
		person: null,
	}));
	const known = new Set(board.epics.map((epic) => epic.key));
	let hasNoEpic = false;
	for (const ticket of board.tickets) {
		if (ticket.epic === null) hasNoEpic = true;
		else if (!known.has(ticket.epic)) {
			known.add(ticket.epic);
			seeds.push({ id: `epic:${ticket.epic}`, kind: "epic", epic: null, epicKey: ticket.epic, person: null });
		}
	}
	if (hasNoEpic) {
		seeds.push({ id: `epic:${NO_EPIC_KEY}`, kind: "epic", epic: null, epicKey: NO_EPIC_KEY, person: null });
	}
	return seeds;
}

function personLaneOrder(board: Board): LaneSeed[] {
	const options = collectPeopleOptions(board.tickets);
	return options.map((option) => ({
		id: `person:${option.id}`,
		kind: "person",
		epic: null,
		epicKey: "",
		person: option.person,
	}));
}

/** Reads saved filter, lanes, folded lanes, and hidden columns for `boardId` once from `localStorage`. */
export function readBoardPrefs(boardId: string): BoardViewPrefs {
	try {
		const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${boardId}`);
		if (raw === null) return DEFAULT_PREFS;
		return prefsIn(JSON.parse(raw));
	} catch {
		return DEFAULT_PREFS;
	}
}

/** Prefs out of `value`, which this browser kept: untyped data from outside, also of a version before this one. */
export function prefsIn(value: unknown): BoardViewPrefs {
	if (typeof value !== "object" || value === null) return DEFAULT_PREFS;
	const record = value as Record<string, unknown>;
	const filter =
		typeof record.filter === "object" && record.filter !== null ? (record.filter as Record<string, unknown>) : {};
	return {
		filter: {
			query: typeof filter.query === "string" ? filter.query : "",
			people: stringArray(filter.people),
			epics: stringArray(filter.epics),
			types: stringArray(filter.types),
			only: stringArray(filter.only),
		},
		lanes: record.lanes === "epic" || record.lanes === "person" ? record.lanes : "none",
		folded: stringArray(record.folded),
		hidden: stringArray(record.hidden),
	};
}

/** Saves filter, lanes, folded lanes, and hidden columns for `boardId` in `localStorage`. */
export function writeBoardPrefs(boardId: string, prefs: BoardViewPrefs): void {
	try {
		window.localStorage.setItem(`${STORAGE_PREFIX}${boardId}`, JSON.stringify(prefs));
	} catch {
		// Private browsing or quota errors are non-fatal; prefs stay in memory for this session.
	}
}

function stringArray(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	return value.filter((item): item is string => typeof item === "string");
}
