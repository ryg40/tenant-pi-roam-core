// The board as the model of the chat reads it: one line for each ticket, and the names by which an answer means a column,
// a person, an epic, a type or a priority. All of it is text of other people, so it is cleaned before it goes in.

import { dueBadgeOf } from "./board-logic.ts";
import { collectPeopleOptions, collectTypeOptions, NO_EPIC_KEY, UNASSIGNED_ID } from "./filter.ts";
import type { Board, Column, Epic, Person, Priority, Ticket, TicketType } from "./own.ts";
import type { View } from "./own-chat.ts";
import { withoutSignIn } from "./private.ts";

/** What the model writes for nobody, and for no epic. */
export const NONE = "-";

/** Things by the name that the model reads. Two with the same name get a number, so that each name means one. */
export class Names<T> {
	readonly #byName = new Map<string, T>();
	readonly #nameOf = new Map<string, string>();

	constructor(things: readonly T[], idOf: (thing: T) => string, wordsOf: (thing: T) => string) {
		for (const thing of things) {
			const words = cleaned(wordsOf(thing)) || idOf(thing);
			let name = words;
			for (let at = 2; name === NONE || this.#byName.has(name.toLowerCase()); at++) name = `${words} (${at})`;
			this.#byName.set(name.toLowerCase(), thing);
			this.#nameOf.set(idOf(thing), name);
		}
	}

	/** What `name` means; `undefined`: nothing here. */
	find(name: string): T | undefined {
		return this.#byName.get(name.trim().toLowerCase());
	}

	/** The name of the thing with `id`. */
	of(id: string): string {
		return this.#nameOf.get(id) ?? cleaned(id);
	}

	get all(): readonly string[] {
		return [...this.#nameOf.values()];
	}
}

/** The board with the names that go along with a question, and the tickets that do. */
export type Sight = {
	readonly board: Board;
	readonly tickets: ReadonlyMap<string, Ticket>;
	readonly columns: Names<Column>;
	readonly people: Names<Person>;
	readonly epics: Names<Epic>;
	readonly types: Names<TicketType>;
	readonly priorities: Names<Priority>;
};

/** What a question about `board` sees of it. `tickets`: those that go along. */
export function sightOf(board: Board, tickets: readonly Ticket[]): Sight {
	const people = collectPeopleOptions(board.tickets).flatMap(({ person }) => (person === null ? [] : [person]));
	const isKnown = people.some(({ id }) => id === board.me?.id);
	const byId = ({ id }: { readonly id: string }) => id;
	const byName = ({ name }: { readonly name: string }) => name;
	return {
		board,
		tickets: new Map(tickets.map((ticket) => [ticket.key, ticket])),
		columns: new Names(board.columns, byId, byName),
		people: new Names(board.me === null || isKnown ? people : [...people, board.me], byId, byName),
		epics: new Names(board.epics, ({ key }) => key, byName),
		types: new Names(collectTypeOptions(board), byId, byName),
		priorities: new Names(board.priorities, byId, byName),
	};
}

/** The moment of a question. `today`: the day where the person is, as `2026-12-31`. */
type When = { readonly now: number; readonly today: string };

/** The line of each ticket, by its key. */
export function linesOf(sight: Sight, { now, today }: When): ReadonlyMap<string, string> {
	const { columns, people, epics, types, priorities } = sight;
	const lineOf = (ticket: Ticket) => {
		const { key, type, priority, assignee, points, epic, labels, due, since, flagged, summary } = ticket;
		const near = dueBadgeOf(due, ticket.status.stage, Date.parse(`${today}T00:00`))?.kind;
		return [
			key,
			types.of(type.id),
			columns.of(ticket.column),
			priority === null ? "" : priorities.find(priority.name) ? priorities.of(priority.id) : cleaned(priority.name),
			assignee === null ? NONE : people.of(assignee.id),
			points ?? "",
			epic === null ? "" : epics.of(epic),
			labels.map(cleaned).join(","),
			due === null ? "" : near === "late" || near === "today" ? `${due} ${near}` : due,
			`${Math.max(0, Math.floor((now - since) / DAY_MS))}d`,
			flagged ? "flag" : "",
			titled(summary),
		].join("|");
	};
	return new Map([...sight.tickets.values()].map((ticket) => [ticket.key, lineOf(ticket)]));
}

const DAY_MS = 24 * 60 * 60_000;

const HEAD = "key|type|column|priority|person|points|epic|labels|due|days in status|flag|title";

/**
 * The part of a message about the board. `before`: the lines that this session has already; then only what changed goes
 * along.
 */
export function tableOf(
	sight: Sight,
	view: View,
	open: string | null,
	when: When,
	before: ReadonlyMap<string, string> | undefined,
): { readonly text: string; readonly lines: ReadonlyMap<string, string> } {
	const { board, columns, people, epics, types, priorities } = sight;
	const lines = linesOf(sight, when);
	const isNew = (key: string, line: string) => before?.get(key) !== line;
	const rows = [...lines].flatMap(([key, line]) => (isNew(key, line) ? [line] : []));
	const gone = [...(before?.keys() ?? [])].filter((key) => !lines.has(key));
	const list = (name: string, all: readonly string[]) => (all.length === 0 ? [] : [`${name}: ${all.join(", ")}`]);
	const kept =
		before === undefined
			? []
			: [
					rows.length === 0
						? "No ticket changed since the last table: that one still counts."
						: "Only the tickets that changed since the last table. For all others that one still counts.",
					...list("No longer in the table", gone),
				];
	return {
		lines,
		text: [
			"<board>",
			`Today: ${when.today}. Board: ${cleaned(board.name)}`,
			...list("Columns", columns.all),
			...list("People", people.all),
			...list("Epics", epics.all),
			...list("Types", types.all),
			...(board.can.priority ? list("Priorities", priorities.all) : ["This board has no priorities."]),
			...(board.can.points ? [] : ["This board has no points."]),
			...(board.me === null ? [] : [`The person: ${people.of(board.me.id)}`]),
			`Shown now: ${shownIn(sight, view)}. Open ticket: ${open ?? "none"}`,
			...kept,
			...(rows.length === 0 ? [] : [HEAD, ...rows]),
			"</board>",
		].join("\n"),
	};
}

/** The view in the words that an answer uses for it. */
function shownIn({ columns, people, epics, types }: Sight, view: View): string {
	const names = (name: string, ids: readonly string[], nameOf: (id: string) => string) =>
		ids.length === 0 ? [] : [`${name} ${JSON.stringify(ids.map(nameOf))}`];
	return [
		...(view.query.trim() === "" ? [] : [`query ${JSON.stringify(cleaned(view.query))}`]),
		...names("people", view.people, (id) => (id === UNASSIGNED_ID ? NONE : people.of(id))),
		...names("epics", view.epics, (key) => (key === NO_EPIC_KEY ? NONE : epics.of(key))),
		...names("types", view.types, (id) => types.of(id)),
		...names("only", view.only, (key) => cleaned(key)),
		...names("hide", view.hidden, (id) => columns.of(id)),
		`lanes ${view.lanes}`,
	].join(", ");
}

/** A name or a title as one piece of a line: it can end neither its cell, nor its line, nor the table. */
export const cleaned = (text: string): string =>
	withoutSignIn(text)
		.replace(/[\s|]+/g, " ")
		.replaceAll("<", "‹")
		.trim();

/** A title as the last cell of its line. A proposal can repeat it, so only what would end the table is another sign. */
const titled = (text: string): string =>
	withoutSignIn(text)
		.replace(/\s+/g, " ")
		.replace(/<(?=\s?\/\s?board)/gi, "‹")
		.trim();
