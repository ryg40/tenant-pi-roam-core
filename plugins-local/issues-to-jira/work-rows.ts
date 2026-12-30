// What the list "By work" shows: the workstreams of Travelr with their issues as rows of the list, and for a finished one
// the row of its story, with the issues that go into it and those that stay out.

import type { EpochMs } from "@earendil-works/pi-roam/v1";
import type { Listed, OutOfStory, Row } from "./issue-rows.ts";
import { keysIn } from "./issue-text.ts";
import type { Issue, Story } from "./own.ts";
import { type Initiative, isFinished, repositoryAt, type Workstream } from "./travelr.ts";

/** A workstream in the list. */
export type WorkRow = {
	readonly stream: Workstream;
	readonly issues: readonly Row[];
	/** The key of its story at the Jira of now. */
	readonly ticket: string | undefined;
	/** What makes its story; `undefined`: it is not finished, or it has one. */
	readonly story: Row | undefined;
};

/** An initiative in the list. */
export type InitiativeRow = { readonly id: string; readonly name: string; readonly streams: readonly WorkRow[] };

/**
 * The workstreams where something can be done: the finished ones, and those with an issue. An issue without the address
 * of a tracker is left out: a pair needs that address.
 */
export function workOf(initiatives: readonly Initiative[]): readonly Initiative[] {
	return initiatives
		.map((one) => ({
			...one,
			workstreams: one.workstreams
				.map((stream) => ({
					...stream,
					issues: stream.issues.filter(({ href }) => repositoryAt(href) !== undefined),
				}))
				.filter((stream) => isFinished(stream) || stream.issues.length > 0),
		}))
		.filter(({ workstreams }) => workstreams.length > 0);
}

/**
 * The issues of `initiatives` as a list has them, each repository for itself. `read`: those that their trackers gave. Of
 * the others only Travelr is known, so they have no labels and no times, and the keys of tickets in their titles only. A
 * list is never whole: Travelr has a part.
 */
export function listsOf(initiatives: readonly Initiative[], read: ReadonlyMap<string, Issue>): readonly Listed[] {
	const all = new Map<string, { readonly repository: string; readonly issue: Issue }>();
	for (const { workstreams } of initiatives)
		for (const { number, title, href: url, state } of workstreams.flatMap(({ issues }) => issues)) {
			const known = { number, title, url, labels: [], at: NO_TIME, keys: keysIn(title) };
			const issue = read.get(url) ?? { ...known, closed: state === "closed" ? NO_TIME : null };
			all.set(url, { repository: repositoryAt(url) ?? "", issue });
		}
	const byRepository = Map.groupBy(all.values(), ({ repository }) => repository);
	return [...byRepository].map(([repository, its]) => ({
		repository,
		issues: its.map(({ issue }) => issue),
		...{ cut: true, error: undefined, at: NO_TIME },
	}));
}

/** A time that is not known: the page leaves it out. */
const NO_TIME = 0 as EpochMs;

/** `initiatives` with the rows of their issues, in the order of Travelr. `site`: the Jira of now, `null` for none. */
export function workRowsOf(
	initiatives: readonly Initiative[],
	rows: readonly Row[],
	stories: readonly Story[],
	site: string | null,
): readonly InitiativeRow[] {
	const byIssue = new Map(rows.map((row) => [row.issue.url, row]));
	const tickets = new Map(
		stories.filter((story) => site === null || story.site === site).map((story) => [story.workstream, story.ticket]),
	);
	return initiatives.map(({ id, name, isUnsorted, workstreams }) => ({
		...{ id, name },
		streams: workstreams.map((stream): WorkRow => {
			const epicOf = isUnsorted ? `work:${stream.id}` : id;
			const issues = stream.issues.flatMap(({ href }) => {
				const row = byIssue.get(href);
				return row === undefined ? [] : { ...row, epicOf };
			});
			const ticket = tickets.get(stream.id);
			const hasNone = isFinished(stream) && ticket === undefined;
			return { stream, issues, ticket, story: hasNone ? storyRow(stream, issues, epicOf) : undefined };
		}),
	}));
}

/** The row that makes the story of `stream` as a new ticket. `linkedRow` gives the one for a ticket that is there. */
function storyRow({ id, title }: Workstream, issues: readonly Row[], epicOf: string): Row {
	const free = issues.filter(({ issue, pair }) => issue.closed !== null && pair === undefined);
	const [first] = free;
	// Jira has the same ticket for each of them: that is most likely the story, made from another Pi.
	const isOne = first?.proposed !== undefined && free.every(({ proposed }) => proposed?.key === first.proposed?.key);
	const out = issues.flatMap((row): OutOfStory[] => {
		if (row.pair !== undefined) return [{ row, why: "pair", ticket: row.pair.ticket }];
		if (row.issue.closed === null) return [{ row, why: "open", ticket: "" }];
		return row.proposed === undefined ? [] : [{ row, why: "jira", ticket: row.proposed.key }];
	});
	const its = free.filter((row) => !out.some((one) => one.row === row));
	return {
		repository: "",
		issue: { number: 0, title, url: `work:${id}`, labels: [], at: NO_TIME, closed: NO_TIME, keys: [] },
		story: { work: id, issues: its, out },
		epicOf,
		pair: undefined,
		there: undefined,
		proposed: isOne ? first?.proposed : undefined,
		isLooked: free.every(({ isLooked }) => isLooked),
		differs: undefined,
	};
}
