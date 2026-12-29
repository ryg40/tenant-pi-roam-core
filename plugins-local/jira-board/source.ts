// What the desk asks of a Jira. Two things answer it: the client of a real one (`jira.ts`) and the demo (`demo.ts`).

import type { Board, BoardRef, Details, Edit, Fresh, Move, Outcome, Person, Ticket } from "./own.ts";

/** The board, and whether some of its pages could not be read. */
export type BoardRead = { readonly board: Board; readonly partial: boolean };

/**
 * A Jira. A read throws a `Failure`. A write throws one only when a read before it fails, so that nothing was written. For
 * what Jira says to it, or for a lost answer, its `Outcome` says it, and it is sent at most one time.
 */
export type Source = {
	boards(signal: AbortSignal): Promise<readonly BoardRef[]>;
	/** The whole board. */
	board(id: string, signal: AbortSignal): Promise<BoardRead>;
	/**
	 * The board after `last`, with only what changed since `since` read again; `undefined`: read it whole. An unchanged
	 * ticket stays the same object.
	 */
	changes(last: Board, since: number, signal: AbortSignal): Promise<Board | undefined>;
	/** One card as it is now; `undefined`: it is not on this board any more. */
	ticket(board: Board, key: string, signal: AbortSignal): Promise<Ticket | undefined>;
	/** `session` of the answer is `null`: the desk knows it. */
	details(board: Board, key: string, signal: AbortSignal): Promise<Details>;
	people(board: Board, text: string, signal: AbortSignal): Promise<readonly Person[]>;
	move(board: Board, move: Move): Promise<Outcome>;
	edit(board: Board, key: string, edit: Edit): Promise<Outcome>;
	comment(key: string, text: string): Promise<Outcome>;
	/** `key`: the new ticket, `""` when it is not known. */
	create(board: Board, fresh: Fresh): Promise<{ readonly outcome: Outcome; readonly key: string }>;
};
