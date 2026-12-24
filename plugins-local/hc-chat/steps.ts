// The steps between the texts of an answer: each run of tool calls and thoughts is one line that unfolds.

import { type Row, turnOf } from "./own.ts";

/** What the thread shows, in its order: the line of a run of steps, or a row. */
export type Entry =
	| {
			readonly kind: "steps";
			readonly key: string;
			readonly rows: readonly Row[];
			readonly open: boolean;
			/** How long the run took, or `null` when the thread does not have the times. */
			readonly ms: number | null;
	  }
	| {
			readonly kind: "row";
			readonly row: Row;
			/** It belongs to the run above it. */
			readonly step: boolean;
			/** It goes behind the line of its run when the person folds it. */
			readonly leaves: boolean;
	  };

/**
 * `rows` (the oldest first) with each run of steps behind its line. A run is open when one of its rows is in `opened`:
 * its first row changes when older rows come, and its last one while the agent works. `unfolded`: the steps that the
 * person reads, which show also in a folded run. `more`: older rows are not here.
 */
export function entriesOf(
	rows: readonly Row[],
	opened: ReadonlySet<string>,
	unfolded: ReadonlySet<string>,
	more: boolean,
): Entry[] {
	const entries: Entry[] = [];
	for (let at = 0; at < rows.length; ) {
		const row = rows[at];
		if (row === undefined) break;
		if (!isStep(row)) {
			entries.push({ kind: "row", row, step: false, leaves: false });
			at++;
			continue;
		}
		let end = at + 1;
		for (let next = rows[end]; next !== undefined && isStep(next); next = rows[end]) end++;
		const run = rows.slice(at, end);
		const open = run.some(({ key }) => opened.has(key));
		if (!run.every(staysOut)) {
			// The start of the first run can be in the rows that are not here.
			const ms = at === 0 && more ? null : spanOf(row, rows[end]);
			entries.push({ kind: "steps", key: row.key, rows: run, open, ms });
		}
		for (const step of run) {
			const stays = open || staysOut(step);
			if (stays || unfolded.has(step.key)) entries.push({ kind: "row", row: step, step: true, leaves: !stays });
		}
		at = end;
	}
	return entries;
}

function isStep({ item }: Row): boolean {
	return item.kind === "tool" || item.kind === "thinking";
}

/** Whether a step shows also while its run and itself are folded: one that failed or still runs. */
function staysOut({ item }: Row): boolean {
	return item.kind === "tool" && (item.status === "error" || item.status === "running");
}

/** The time from the first step to the text that follows the run in the same turn. */
function spanOf(first: Row, next: Row | undefined): number | null {
	if (next?.item.kind !== "message" || turnOf(next.key) !== turnOf(first.key)) return null;
	return first.at === null || next.at === null || next.at < first.at ? null : next.at - first.at;
}
