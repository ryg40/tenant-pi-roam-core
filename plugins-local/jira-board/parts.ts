// The answer of the model, a flat list of parts, checked against the board. It counts whole or not at all: one part, key
// or name that is not known refuses all of it. What comes out holds the ids and the old values of the board.

import {
	arr,
	checkValue,
	lit,
	nullable,
	num,
	obj,
	oneOf,
	opt,
	type Schema,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { cleaned, type Names, NONE, type Sight } from "./board-table.ts";
import { isThere, type TicketChange, wordsOf } from "./changes.ts";
import { NO_EPIC_KEY, UNASSIGNED_ID } from "./filter.ts";
import type { FieldEdit, Ticket } from "./own.ts";
import { type Answer, Change, type Part, type ViewChange } from "./own-chat.ts";
import { at, listAt, parsed } from "./request.ts";

/** The most tickets that one `Read` asks for. */
export const READ_MAX = 10;

const part = { id: opt(str({ max: 200 })) };
const keys = arr(str({ max: 100 }), { max: 300 });
const names = arr(str({ max: 500 }), { max: 300 });

const Text = obj({ ...part, component: lit("Text"), text: str({ min: 1, max: 4_000 }) });
const Tickets = obj({ ...part, component: lit("Tickets"), keys });
const View = obj({
	...part,
	component: lit("View"),
	only: opt(keys),
	query: opt(str({ max: 500 })),
	people: opt(names),
	epics: opt(names),
	types: opt(names),
	lanes: opt(oneOf("none", "epic", "person")),
	hide: opt(names),
});
const Move = obj({ ...part, component: lit("Move"), key: str(), column: str() });
const EditPart = obj({
	...part,
	component: lit("Edit"),
	key: str(),
	field: oneOf("title", "priority", "person", "points", "due", "add_label", "remove_label"),
	value: nullable(union([str({ max: 1_000 }), num()])),
});
const Comment = obj({ ...part, component: lit("Comment"), key: str(), text: str({ min: 1, max: 10_000 }) });
const NewTicket = obj({
	...part,
	component: lit("NewTicket"),
	type: str(),
	title: str({ min: 1, max: 255 }),
	text: str({ max: 10_000 }),
	epic: opt(nullable(str())),
});
const Read = obj({ ...part, component: lit("Read"), keys: arr(str(), { min: 1, max: READ_MAX }) });

/** The schema of each part, by its name. */
const PARTS: ReadonlyMap<unknown, Schema> = new Map(
	Object.entries({ Text, Tickets, View, Move, Edit: EditPart, Comment, NewTicket, Read }),
);

type Said = Static<
	| typeof Text
	| typeof Tickets
	| typeof View
	| typeof Move
	| typeof EditPart
	| typeof Comment
	| typeof NewTicket
	| typeof Read
>;

/** What an answer comes to. `unfit`: refused whole, with the reason for the model. */
export type Checked =
	| { readonly kind: "answer"; readonly answer: Pick<Answer, "parts" | "dropped"> }
	| { readonly kind: "read"; readonly keys: readonly string[] }
	| { readonly kind: "unfit"; readonly why: string };

/** Why an answer is refused. */
class Unfit extends Error {}

/** Checks `text`, what the model said, against what it saw. */
export function checkedAnswer(text: string, sight: Sight): Checked {
	try {
		const said = saidIn(text);
		const read = said.find((one) => one.component === "Read");
		if (read !== undefined && said.some((one) => one !== read && one.component !== "Text"))
			throw new Unfit("Read comes one time, and with no other part but Text.");
		if (read !== undefined)
			return { kind: "read", keys: [...new Set(read.keys.map((key) => ticketOf(sight, key).key))] };
		return { kind: "answer", answer: answerOf(said, sight) };
	} catch (error) {
		if (error instanceof Unfit) return { kind: "unfit", why: error.message };
		throw error;
	}
}

/** The parts by their form only. */
function saidIn(text: string): readonly Said[] {
	const value = parsed(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
	const list = listAt(value, "components");
	if (list === undefined || list.length === 0 || Object.keys(value as object).length !== 1)
		throw new Unfit('It has to be one JSON object {"components": [...]} with at least one part.');
	return list.map((one, index) => {
		const name = at(one, "component");
		const schema = PARTS.get(name);
		if (schema === undefined) throw new Unfit(`Part ${index + 1}: there is no component ${JSON.stringify(name)}.`);
		const wrong = checkValue(schema, one);
		if (wrong !== undefined) throw new Unfit(`Part ${index + 1} (${String(name)}): ${wrong}`);
		return one as Said;
	});
}

function answerOf(said: readonly Said[], sight: Sight): Pick<Answer, "parts" | "dropped"> {
	const parts: Part[] = [];
	let dropped = 0;
	/** What an answer changes already: a second change of the same thing would undo the first. */
	const changed = new Set<string>();
	const once = (what: string) => {
		if (changed.has(what)) throw new Unfit(`Two parts change the same thing: ${what}.`);
		changed.add(what);
	};
	const propose = (ticket: Ticket, change: TicketChange) => {
		if (isThere(ticket, change)) dropped += 1;
		else {
			// Jira's limits, such as the most labels: the model can keep to them at its second try.
			const wrong = checkValue(Change, change);
			if (wrong !== undefined) throw new Unfit(`${ticket.key} can't get this: ${wrong}`);
			const { was = "", now = "" } = wordsOf(sight.board, change);
			parts.push({ kind: "change", change, was, now, state: "open", revision: 0 });
		}
	};
	const labels = labelEdits(said, sight);
	for (const one of said) {
		switch (one.component) {
			case "Text":
				parts.push({ kind: "text", text: one.text });
				break;
			case "Tickets":
				parts.push({ kind: "tickets", keys: one.keys.map((key) => ticketOf(sight, key).key) });
				break;
			case "View":
				once("the view");
				parts.push({ kind: "view", view: viewOf(one, sight) });
				break;
			case "Move": {
				const ticket = ticketOf(sight, one.key);
				once(`the column of ${ticket.key}`);
				const column = named(sight.columns, one.column, "column").id;
				propose(ticket, { kind: "move", key: ticket.key, column, seen: ticket.status.id });
				break;
			}
			case "Edit": {
				const ticket = ticketOf(sight, one.key);
				if (one.field === "add_label" || one.field === "remove_label") {
					const edit = labels.get(ticket.key);
					labels.delete(ticket.key);
					if (edit !== undefined) propose(ticket, { kind: "edit", key: ticket.key, edit });
					break;
				}
				once(`${one.field} of ${ticket.key}`);
				propose(ticket, { kind: "edit", key: ticket.key, edit: editOf(ticket, one.field, one.value, sight) });
				break;
			}
			case "Comment": {
				const { key } = ticketOf(sight, one.key);
				once(`the comment on ${key}`);
				parts.push({
					kind: "change",
					change: { kind: "comment", key, text: one.text },
					was: "",
					now: one.text,
					state: "open",
					revision: 0,
				});
				break;
			}
			case "NewTicket":
				parts.push({
					kind: "change",
					change: freshOf(one, sight),
					was: "",
					now: one.title,
					state: "open",
					revision: 0,
				});
				break;
			case "Read":
				break;
			default:
				one satisfies never;
		}
	}
	return { parts, dropped };
}

/** All labels that an answer adds to a ticket or takes from it, as one edit for each ticket. */
function labelEdits(said: readonly Said[], sight: Sight): Map<string, Extract<FieldEdit, { kind: "labels" }>> {
	const edits = new Map<string, Extract<FieldEdit, { kind: "labels" }>>();
	for (const one of said) {
		if (one.component !== "Edit" || (one.field !== "add_label" && one.field !== "remove_label")) continue;
		const { key, labels } = ticketOf(sight, one.key);
		const name = String(one.value ?? "").trim();
		const known = edits.get(key)?.now ?? labels;
		// The table can show a label with other signs than it has in Jira, and two of them as the same word.
		// The exact name counts also when it was taken off before: the same removal again is not about the other label.
		const isExact = known.includes(name) || labels.includes(name);
		const alike = isExact ? [name] : known.filter((other) => cleaned(other) === name);
		if (alike.length > 1) throw new Unfit(`${key} has more than one label that reads ${JSON.stringify(name)}.`);
		const [label = name] = alike;
		if (!/^\S{1,255}$/.test(label)) throw new Unfit(`${JSON.stringify(one.value)} is no label: it is one word.`);
		const now = known.filter((other) => other !== label);
		edits.set(key, { kind: "labels", was: labels, now: one.field === "add_label" ? [...now, label] : now });
	}
	return edits;
}

function editOf(
	{ key, summary, priority, assignee, points, due }: Ticket,
	field: Exclude<Static<typeof EditPart>["field"], "add_label" | "remove_label">,
	value: string | number | null,
	{ board, people, priorities }: Sight,
): FieldEdit {
	const wrong = (what: string) => new Unfit(`${JSON.stringify(value)} is no ${what} for ${key}.`);
	const text = value === null ? "" : String(value).trim();
	const isNone = text === "" || text === NONE;
	switch (field) {
		case "title":
			if (text === "" || text.length > 255 || /[\r\n]/.test(text)) throw wrong("title");
			return { kind: "summary", was: summary, now: text };
		case "priority":
			if (!board.can.priority) throw new Unfit("This board has no priorities.");
			return { kind: "priority", was: priority?.id ?? null, now: named(priorities, text, "priority").id };
		case "person":
			return { kind: "assignee", was: assignee?.id ?? null, now: isNone ? null : named(people, text, "person").id };
		case "points": {
			if (!board.can.points) throw new Unfit("This board has no points.");
			const now = isNone ? null : Number(text);
			if (now !== null && !(now >= 0 && now <= 1_000)) throw wrong("number of points");
			return { kind: "points", was: points, now };
		}
		case "due":
			if (!isNone && !isDay(text)) throw wrong("day (2026-12-31)");
			return { kind: "due", was: due, now: isNone ? null : text };
	}
}

/** Whether `text` is a day that there is, as `2026-12-31`. */
function isDay(text: string): boolean {
	const date = new Date(`${text}T00:00:00Z`);
	return /^\d{4}-\d\d-\d\d$/.test(text) && !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}

function freshOf({ type, title, text, epic }: Static<typeof NewTicket>, sight: Sight): Change {
	const its = named(sight.types, type, "type");
	const canBeNew = sight.board.types.some(({ id }) => id === its.id) && its.mark !== "epic" && its.mark !== "subtask";
	if (!canBeNew) throw new Unfit(`No new ticket can have the type ${JSON.stringify(type)}.`);
	if (title.trim() === "") throw new Unfit("A new ticket needs a title.");
	const isNone = epic === undefined || epic === null || epic === "" || epic === NONE;
	return {
		kind: "new",
		type: its.id,
		title: title.replace(/\s+/g, " ").trim(),
		text,
		epic: isNone ? null : named(sight.epics, epic, "epic").key,
	};
}

function viewOf({ only, query, people, epics, types, lanes, hide }: Static<typeof View>, sight: Sight): ViewChange {
	const ids = <T>(all: Names<T>, what: string, idOf: (thing: T) => string, none?: string) => {
		return (name: string) => (name === NONE && none !== undefined ? none : idOf(named(all, name, what)));
	};
	const hidden = hide?.map(ids(sight.columns, "column", ({ id }) => id));
	if (hidden !== undefined && new Set(hidden).size >= sight.board.columns.length)
		throw new Unfit("A view can't hide all columns.");
	return {
		...(only && { only: only.map((key) => ticketOf(sight, key).key) }),
		...(query !== undefined && { query }),
		...(people && { people: people.map(ids(sight.people, "person", ({ id }) => id, UNASSIGNED_ID)) }),
		...(epics && { epics: epics.map(ids(sight.epics, "epic", ({ key }) => key, NO_EPIC_KEY)) }),
		...(types && { types: types.map(ids(sight.types, "type", ({ id }) => id)) }),
		...(lanes && { lanes }),
		...(hidden && { hidden }),
	};
}

function ticketOf({ tickets }: Sight, key: string): Ticket {
	const ticket = tickets.get(key);
	if (ticket === undefined) throw new Unfit(`The table has no ticket ${JSON.stringify(key)}.`);
	return ticket;
}

function named<T>(all: Names<T>, name: string, what: string): T {
	const found = all.find(name);
	if (found === undefined) throw new Unfit(`There is no ${what} ${JSON.stringify(name)} on this board.`);
	return found;
}
