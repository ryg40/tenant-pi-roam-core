// The words of a title, to find the tickets that are like an issue.

import type { FoundTicket } from "./jira-board.ts";

/** Words that say little. */
const COMMON = new Set(
	"about after and are but can does for from has have into not that the then this when with".split(" "),
);

function wordsOf(text: string): readonly string[] {
	return [...new Set((text.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []).filter((word) => !COMMON.has(word)))];
}

/** `found` with the most words of `title` first; one that has less than half of them goes. */
export function nearest(title: string, found: readonly FoundTicket[]): readonly FoundTicket[] {
	const words = new Set(wordsOf(title));
	return found
		.map((ticket) => ({ ticket, shared: wordsOf(ticket.title).filter((word) => words.has(word)).length }))
		.filter(({ shared }) => shared > 0 && shared * 2 >= words.size)
		.sort((a, b) => b.shared - a.shared)
		.map(({ ticket }) => ticket);
}
