// A proposed change beside the ticket as it is now: whether it is there already, whether somebody changed the same thing
// meanwhile, and the same change over the value of now.

import type { Board, FieldEdit, Ticket } from "./own.ts";
import type { Change } from "./own-chat.ts";

/** A change of a ticket that is there. */
export type TicketChange = Exclude<Change, { kind: "new" }>;

/** Whether `ticket` has what `change` would bring. A comment never is there: nobody can tell from the ticket. */
export function isThere(ticket: Ticket, change: TicketChange): boolean {
	switch (change.kind) {
		case "move":
			return ticket.column === change.column;
		case "edit":
			return isSame(change.edit.now, valueIn(ticket, change.edit.kind));
		case "comment":
			return false;
	}
}

/** `change` with the value that `ticket` has now as the old one; the same object when that did not change. */
export function overNow(ticket: Ticket, change: TicketChange): TicketChange {
	switch (change.kind) {
		case "move":
			return ticket.status.id === change.seen ? change : { ...change, seen: ticket.status.id };
		case "edit": {
			const edit = editOverNow(ticket, change.edit);
			return edit === change.edit ? change : { ...change, edit };
		}
		case "comment":
			return change;
	}
}

function editOverNow(ticket: Ticket, edit: FieldEdit): FieldEdit {
	if (isSame(edit.was, valueIn(ticket, edit.kind))) return edit;
	switch (edit.kind) {
		case "summary":
			return { ...edit, was: ticket.summary };
		case "labels": {
			// What the proposal adds and takes away, over the labels of now.
			const kept = ticket.labels.filter((label) => !edit.was.includes(label) || edit.now.includes(label));
			const added = edit.now.filter((label) => !edit.was.includes(label) && !kept.includes(label));
			return { ...edit, was: ticket.labels, now: [...kept, ...added] };
		}
		case "priority":
			return { ...edit, was: ticket.priority?.id ?? null };
		case "assignee":
			return { ...edit, was: ticket.assignee?.id ?? null };
		case "points":
			return { ...edit, was: ticket.points };
		case "due":
			return { ...edit, was: ticket.due };
	}
}

type Value = string | number | null | readonly string[];

function valueIn(ticket: Ticket, kind: FieldEdit["kind"]): Value {
	switch (kind) {
		case "summary":
			return ticket.summary;
		case "labels":
			return ticket.labels;
		case "priority":
			return ticket.priority?.id ?? null;
		case "assignee":
			return ticket.assignee?.id ?? null;
		case "points":
			return ticket.points;
		case "due":
			return ticket.due;
	}
}

const isList = (value: Value): value is readonly string[] => Array.isArray(value);

/** Labels have no order. */
function isSame(a: Value, b: Value): boolean {
	if (!isList(a) || !isList(b)) return a === b;
	return a.length === b.length && a.every((label) => b.includes(label));
}

/** The old and the new value of `change` in words; `undefined` for an id that `board` does not name any more. */
export function wordsOf(
	board: Board,
	change: TicketChange,
): { readonly was: string | undefined; readonly now: string | undefined } {
	switch (change.kind) {
		case "move":
			return {
				was: board.columns.find(({ statuses }) => statuses.some(({ id }) => id === change.seen))?.name,
				now: board.columns.find(({ id }) => id === change.column)?.name,
			};
		case "comment":
			return { was: "", now: change.text };
		case "edit":
			return { was: editWords(board, change.edit, "was"), now: editWords(board, change.edit, "now") };
	}
}

function editWords({ tickets, priorities, me }: Board, edit: FieldEdit, side: "was" | "now"): string | undefined {
	switch (edit.kind) {
		case "summary":
			return edit[side];
		case "labels":
			return edit[side].join(", ");
		case "priority": {
			const id = edit[side];
			const its = tickets.find(({ priority }) => priority?.id === id)?.priority;
			return id === null ? "" : (priorities.find((one) => one.id === id) ?? its)?.name;
		}
		case "assignee": {
			const id = edit[side];
			const its = tickets.find(({ assignee }) => assignee?.id === id)?.assignee;
			return id === null ? "" : (its ?? (me?.id === id ? me : undefined))?.name;
		}
		case "points":
			return String(edit[side] ?? "");
		case "due":
			return edit[side] ?? "";
	}
}
