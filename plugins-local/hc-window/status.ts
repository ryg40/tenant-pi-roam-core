// Herdr's status rule: the group of an agent from its status word, its turn and the `herdr.seen` label, with the rule
// for an agent that has no such label.

import type { Group, Terminal } from "./own.ts";

/** Whether the server and the page can both keep the previous terminal row. */
export function sameTerminal(a: Terminal, b: Terminal): boolean {
	return (
		a.address === b.address &&
		a.name === b.name &&
		a.group === b.group &&
		a.failed === b.failed &&
		a.before?.address === b.before?.address &&
		a.before?.terminal === b.before?.terminal &&
		a.before?.name === b.before?.name &&
		a.resume?.program === b.resume?.program &&
		a.resume?.session === b.resume?.session &&
		a.pinned === b.pinned &&
		a.title === b.title &&
		a.program === b.program &&
		a.role === b.role &&
		a.folder === b.folder &&
		a.parent === b.parent &&
		a.created === b.created &&
		a.since === b.since &&
		a.turn === b.turn
	);
}

/** What decides an agent's group. */
export type StatusFacts = {
	/** The status word as hc gives it (`working`, `blocked`, `error`, `idle`, `done`, ...). */
	readonly word: string;
	/** The count of the turns that ended. */
	readonly turn: number;
	/** The `herdr.seen` label: the last turn somebody looked at. */
	readonly seen: number | undefined;
	/** Used without a label: whether the end of the work counts as looked at (`seenAfter`). */
	readonly ownSeen: boolean;
	/** A sub-agent without a pane of its own: nobody can look at it, so it is never `done`. */
	readonly nested: boolean;
};

/** The group of an agent. */
export function groupOf({ word, turn, seen, ownSeen, nested }: StatusFacts): Group {
	if (word === "working") return "working";
	if (word === "blocked" || word === "error") return "needs-you";
	if (nested) return "idle";
	return (seen === undefined ? ownSeen : turn <= seen) ? "idle" : "done";
}

/**
 * Whether the end of the work counts as looked at, once the word is `word`. The first sight of an agent does: what
 * ended before is not news. After `working` or `blocked`, the end is news until a label says otherwise.
 */
export function seenAfter(
	before: { readonly word: string | undefined; readonly ownSeen: boolean } | undefined,
	word: string | undefined,
): boolean {
	if (before === undefined) return true;
	if (before.word === word || word === undefined) return before.ownSeen;
	if (isBusy(word)) return true;
	return isBusy(before.word) ? false : before.ownSeen;
}

/** Whether a word says that work goes on, as Herdr reads it (`error` does not). */
function isBusy(word: string | undefined): boolean {
	return word === "working" || word === "blocked";
}

/** The turn in a `herdr.seen` label. Herdr reads a label that is no whole number as missing. */
export function seenTurn(label: string | undefined): number | undefined {
	return label !== undefined && /^\+?\d+$/.test(label) ? Number(label) : undefined;
}
