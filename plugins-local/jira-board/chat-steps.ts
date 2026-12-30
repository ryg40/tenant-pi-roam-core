// The proposed changes of an answer as the steps of a person: one for each ticket, one after the other, and how far
// each one is beside the board as it is now.

import { isThere, overNow, type TicketChange, wordsOf } from "./changes.ts";
import type { ChangeName, Sent, StepIs } from "./messages-chat.ts";
import type { Board, Ticket } from "./own.ts";
import type { Change, ChangeState, Part } from "./own-chat.ts";

/** One value of a ticket that changes. `at`: its place in the answer. */
export type Line = {
	readonly at: number;
	readonly change: TicketChange;
	/** The old and the new value in words, as they were when the answer came. */
	readonly was: string;
	readonly now: string;
};

/** What one press sends: all that changes of one ticket, its comment at the end, or a new ticket. */
export type Step =
	| { readonly kind: "ticket"; readonly key: string; readonly lines: readonly Line[] }
	| { readonly kind: "new"; readonly at: number; readonly change: Extract<Change, { kind: "new" }> };

/** How far the change at a place of the answer is. */
export type StateAt = (at: number) => ChangeState;

/** The steps of an answer, in its order. */
export function stepsOf(parts: readonly Part[]): readonly Step[] {
	const steps: Step[] = [];
	const lines = new Map<string, Line[]>();
	for (const [at, part] of parts.entries()) {
		if (part.kind !== "change") continue;
		const { change, was, now } = part;
		if (change.kind === "new") {
			steps.push({ kind: "new", at, change });
			continue;
		}
		const its = lines.get(change.key);
		if (its !== undefined) {
			// The one line that can't be taken back or sent again without a second one: it waits for all others.
			const comment = its.findIndex((line) => line.change.kind === "comment");
			its.splice(comment === -1 ? its.length : comment, 0, { at, change, was, now });
			continue;
		}
		const first = [{ at, change, was, now }];
		lines.set(change.key, first);
		steps.push({ kind: "ticket", key: change.key, lines: first });
	}
	return steps;
}

/** The ticket `key` as the board has it now. */
export const ticketOn = (board: Board, key: string): Ticket | undefined =>
	board.tickets.find((ticket) => ticket.key === key);

/** Whether a line waits for nothing any more: it was sent or skipped, or the ticket has it by now. */
export function isOver(line: Line, ticket: Ticket | undefined, stateAt: StateAt): boolean {
	const state = stateAt(line.at);
	return state === "done" || state === "skipped" || (ticket !== undefined && isThere(ticket, line.change));
}

/** Whether a move of `ticket` still waits. Only then is a way into its column of use. */
export const hasMove = (lines: readonly Line[], ticket: Ticket | undefined, stateAt: StateAt): boolean =>
	ticket !== undefined && lines.some((line) => line.change.kind === "move" && !isOver(line, ticket, stateAt));

/** What Jira has of `lines`, what nobody knows of, what waits and what the person skipped. */
export function sentOf(lines: readonly Line[], ticket: Ticket | undefined, stateAt: StateAt): Sent {
	const namesOf = (isIt: (state: ChangeState, isOver: boolean) => boolean) =>
		lines.filter((line) => isIt(stateAt(line.at), isOver(line, ticket, stateAt))).map(({ change }) => nameOf(change));
	return {
		done: namesOf((state, isOver) => state !== "skipped" && isOver),
		lost: namesOf((state, isOver) => state === "sent" && !isOver),
		left: namesOf((state, isOver) => state === "open" && !isOver),
		skipped: namesOf((state) => state === "skipped"),
	};
}

/** What `change` is about. */
export function nameOf(change: TicketChange): ChangeName {
	switch (change.kind) {
		case "move":
			return "column";
		case "comment":
			return "comment";
		case "edit":
			return change.edit.kind;
	}
}

/** How far each step is. The first one that is not over is the one of now. */
export function progressOf(steps: readonly Step[], board: Board, stateAt: StateAt): readonly StepIs[] {
	let hasNow = false;
	return steps.map((step): StepIs => {
		const places = step.kind === "new" ? [step.at] : step.lines.map(({ at }) => at);
		const ticket = step.kind === "new" ? undefined : ticketOn(board, step.key);
		const isDone =
			step.kind === "new"
				? stateAt(step.at) === "done" || stateAt(step.at) === "skipped"
				: step.lines.every((line) => isOver(line, ticket, stateAt));
		if (isDone) {
			const skipped = places.filter((at) => stateAt(at) === "skipped").length;
			return skipped === 0 ? "done" : skipped === places.length ? "skipped" : "part";
		}
		if (hasNow) return "waits";
		hasNow = true;
		// A new ticket is sent by its own form, which knows of a lost answer.
		return step.kind === "ticket" && sentOf(step.lines, ticket, stateAt).lost.length > 0 ? "unknown" : "now";
	});
}

/** A line whose old value is another one in Jira by now, with that one in words. */
export type Changed = { readonly line: Line; readonly is: string };

/** The lines of a ticket that somebody else changed since the answer came. */
export function changedOf(board: Board, ticket: Ticket, lines: readonly Line[], stateAt: StateAt): readonly Changed[] {
	return lines.flatMap((line) => {
		if (isOver(line, ticket, stateAt)) return [];
		const change = overNow(ticket, line.change);
		return change === line.change ? [] : [{ line, is: wordsOf(board, change).was ?? "" }];
	});
}
