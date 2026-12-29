// The steps between the texts of an answer: a run of tool calls and thoughts is one line that unfolds; a step alone is
// that line itself.

import { type ChatRow as Row, turnOf } from "./own.ts";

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
			/** As for a run, of a step alone. */
			readonly ms: number | null;
	  };

/** What a tool does, for the words and the icon of its step. */
export type Action = "edit" | "run" | "read" | "search" | "other";

/** How many steps of one kind a run has. Of `edit` and `read` it is the number of files. */
export type Work = { readonly action: Action | "think"; readonly count: number };

/**
 * `rows` (the oldest first) with each run of steps behind its line. A run is open when one of its rows is in `opened`:
 * its first row changes when older rows come, and its last one while the agent works. `unfolded`: the steps that the
 * person reads, which show also in a folded run. `more`: older rows are not here. The line of a folded run also names
 * the step that runs: a row of its own would move all that is below when it goes.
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
			entries.push({ kind: "row", row, step: false, leaves: false, ms: null });
			at++;
			continue;
		}
		let end = at + 1;
		for (let next = rows[end]; next !== undefined && isStep(next); next = rows[end]) end++;
		const run = rows.slice(at, end);
		// The start of the first run can be in the rows that are not here.
		const cut = at === 0 && more;
		at = end;
		const ms = cut ? null : spanOf(row, rows[end]);
		if (run.length === 1 && !cut) {
			entries.push({ kind: "row", row, step: false, leaves: false, ms });
			continue;
		}
		const open = run.some(({ key }) => opened.has(key));
		entries.push({ kind: "steps", key: row.key, rows: run, open, ms });
		for (const step of run) {
			const stays = open || (step.item.kind === "tool" && step.item.status === "error");
			if (stays || unfolded.has(step.key))
				entries.push({ kind: "row", row: step, step: true, leaves: !stays, ms: null });
		}
	}
	return entries;
}

const ACTIONS: ReadonlyMap<string, Action> = new Map([
	...["edit", "multiedit", "notebookedit", "write"].map((tool) => [tool, "edit"] as const),
	...["bash", "shell", "exec", "sh", "zsh"].map((tool) => [tool, "run"] as const),
	...["read", "read_file"].map((tool) => [tool, "read"] as const),
	...["grep", "glob", "find"].map((tool) => [tool, "search"] as const),
]);

/** What `tool` does, by its name in the programs of the agents. */
export function actionOf(tool: string): Action {
	return ACTIONS.get(tool.toLowerCase()) ?? "other";
}

/**
 * What the steps `rows` did, the weightiest first. A step that runs is left out, and so is an edit or a read that failed
 * or has no result: it changed or read no file that we know of. Thoughts count only in a run of nothing else.
 */
export function workOf(rows: readonly Row[]): readonly Work[] {
	const files = { edit: new Set<string>(), read: new Set<string>() };
	const counts = { run: 0, search: 0, other: 0 };
	for (const { item } of rows) {
		if (item.kind !== "tool" || item.status === "running") continue;
		const action = actionOf(item.tool);
		if (action !== "edit" && action !== "read") counts[action]++;
		else if (item.status === "ok") files[action].add(item.arg);
	}
	const work: Work[] = [
		{ action: "edit", count: files.edit.size },
		{ action: "run", count: counts.run },
		{ action: "read", count: files.read.size },
		{ action: "search", count: counts.search },
		{ action: "other", count: counts.other },
	];
	const done = work.filter(({ count }) => count > 0);
	return rows.every(({ item }) => item.kind === "thinking") ? [{ action: "think", count: rows.length }] : done;
}

function isStep({ item }: Row): boolean {
	return item.kind === "tool" || item.kind === "thinking";
}

/** The time from the first step to the text that follows the run in the same turn. */
function spanOf(first: Row, next: Row | undefined): number | null {
	if (next?.item.kind !== "message" || turnOf(next.key) !== turnOf(first.key)) return null;
	return first.at === null || next.at === null || next.at < first.at ? null : next.at - first.at;
}
