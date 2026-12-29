// A card in the hand, by pointer or by keys: what was taken, where it would land, and the move that a drop sends.

import { besideAt } from "./board-logic.ts";
import type { Board, Move, Ticket } from "./own.ts";

/** A card from the pickup to the end of the gesture. */
export type Carried = {
	readonly key: string;
	/** The status that the card had when it was taken: it goes to Jira with the move. */
	readonly seen: string;
	readonly fromColumn: string;
	readonly laneId: string | null;
	/** The board of the pickup. It stays on the page while the card is in the hand, so no other card moves under it. */
	readonly board: Board;
};

/** Where the card would land: a column, and the place among its other cards. */
export type Landing = { readonly column: string; readonly index: number };

/** A move that a person made. */
export type MoveRequest = Move & {
	/** Where the card was let go, for its flight into the place. */
	readonly releaseRect?: DOMRect;
};

/** `ticket` taken from its card. */
export const carriedOf = (board: Board, ticket: Ticket, fromColumn: string, laneId: string | null): Carried => ({
	key: ticket.key,
	seen: ticket.status.id,
	fromColumn,
	laneId,
	board,
});

/** The move of a drop at `landing`, beside the other cards `others` of that column. */
export const dropped = (
	{ key, seen }: Carried,
	{ column, index }: Landing,
	others: readonly { readonly key: string }[],
	releaseRect: DOMRect,
): MoveRequest => ({
	key,
	column,
	seen,
	way: null,
	beside: besideAt(
		others.map((one) => one.key),
		index,
	),
	releaseRect,
});
