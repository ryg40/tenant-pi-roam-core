// What the list shows for each issue: its pair, its ticket in Jira, the ticket that is proposed for it, and whether the
// issue and its ticket say the same.

import type { EpochMs } from "@earendil-works/pi-roam/v1";
import type { Looking } from "./hold.ts";
import type { FoundTicket, UnderKey } from "./jira-board.ts";
import type { Issue, Link, Owner, Subject } from "./own.ts";

/** What was read of one repository; `error`: it could not be read. */
export type Listed = {
	readonly repository: string;
	readonly issues: readonly Issue[];
	readonly cut: boolean;
	readonly error: string | undefined;
	/** When it was asked for. */
	readonly at: EpochMs;
};

/** What Jira has for the issues. */
export type Known = {
	/** The issues without a pair of which Jira has said now what it has: only of these it is known that there is none. */
	readonly issues: ReadonlySet<string>;
	/** The ticket that has a web link to an issue, by the address of the issue. */
	readonly linked: ReadonlyMap<string, FoundTicket>;
	/** What stands under a key, by the key that a pair or an issue names: a ticket that moved has another one now. */
	readonly tickets: ReadonlyMap<string, UnderKey>;
};

/** An issue that stays out of the story of its workstream, and the ticket that it has by a pair or in Jira. */
export type OutOfStory = {
	readonly row: Row;
	readonly why: "open" | "pair" | "jira";
	readonly ticket: string;
};

/** The story of a finished workstream as a new ticket: the finished issues that go into it, and the others. */
export type StoryOf = {
	readonly work: string;
	readonly issues: readonly Row[];
	readonly out: readonly OutOfStory[];
};

/** An issue in the list, or a finished workstream that can get a story. */
export type Row = {
	readonly repository: string;
	/** For a story the title of its workstream, and `work:<id>` in place of an address. */
	readonly issue: Issue;
	readonly story?: StoryOf;
	/** What the epic is kept for: its initiative of Travelr, or its workstream without one. Only in the list "By work". */
	readonly epicOf?: string;
	readonly pair: Link | undefined;
	/** What Jira has under the key of the pair; `undefined`: not known. */
	readonly there: UnderKey | undefined;
	/** A ticket that is most likely the one of an issue without a pair. */
	readonly proposed: FoundTicket | undefined;
	/** Whether Jira has said now if it has a ticket of the issue, or a pair says it. */
	readonly isLooked: boolean;
	/** `finished`: all issues of the ticket are finished, and it is not done; `open`: the other way round. */
	readonly differs: "finished" | "open" | undefined;
};

/** The rows of `lists`, the newest first: a finished issue by the day when it was finished. */
export function rowsOf(
	lists: readonly Listed[],
	pairs: readonly Link[],
	{ issues: looked, linked, tickets }: Known,
): readonly Row[] {
	const byIssue = new Map(pairs.map((pair) => [pair.issue, pair]));
	const isOpen = openIn(lists);
	/** The address of a ticket now: two pairs can have it under an old key and a new one. */
	const placeOf = ({ ticket, url }: Link) => {
		const now = tickets.get(ticket);
		return now?.kind === "ticket" ? now.ticket.href : url || ticket;
	};
	const ofTicket = Map.groupBy(pairs, placeOf);
	const rows = lists.flatMap(({ repository, issues }) =>
		issues.map((issue): Row => {
			const pair = byIssue.get(issue.url);
			if (pair === undefined) {
				const named = issue.keys.map((key) => tickets.get(key)).find((one) => one?.kind === "ticket");
				const proposed = linked.get(issue.url) ?? named?.ticket;
				const isLooked = looked.has(issue.url);
				return { ...{ repository, issue, pair, proposed, isLooked }, there: undefined, differs: undefined };
			}
			const there = tickets.get(pair.ticket);
			const ticket = there?.kind === "ticket" ? there.ticket : undefined;
			const all = (ofTicket.get(placeOf(pair)) ?? []).map(isOpen);
			const isDone = ticket?.status.stage === "done";
			const differs =
				ticket === undefined
					? undefined
					: isDone && issue.closed === null
						? "open"
						: !isDone && all.every((open) => open === false)
							? "finished"
							: undefined;
			return { repository, issue, pair, there, proposed: undefined, isLooked: true, differs };
		}),
	);
	return rows.sort((a, b) => timeOf(b.issue) - timeOf(a.issue) || b.issue.number - a.issue.number);
}

const timeOf = ({ closed, at }: Issue) => closed ?? at;

/**
 * Tells of the issue of a pair whether it is open. One that is not in the whole list of its repository was finished long
 * ago; of a repository that was not read nobody knows (`undefined`), nor of an issue whose pair is newer than the list.
 */
function openIn(lists: readonly Listed[]): (pair: Link) => boolean | undefined {
	const isOpen = new Map(lists.flatMap(({ issues }) => issues.map(({ url, closed }) => [url, closed === null])));
	const whole = new Map(
		lists.flatMap(({ repository, cut, error, at }) => (cut || error !== undefined ? [] : [[repository, at]])),
	);
	return ({ issue, repository, at }) => isOpen.get(issue) ?? ((whole.get(repository) ?? 0) > at ? false : undefined);
}

/** `row` when its ticket is `ticket`, `null` for a new one: an issue that has this ticket in Jira goes into the story too. */
export function linkedRow(row: Row, ticket: string | null): Row {
	const { story } = row;
	if (story === undefined || ticket === null) return row;
	const isIts = (one: OutOfStory) => one.why === "jira" && one.ticket === ticket;
	const issues = [...story.issues, ...story.out.filter(isIts).map((one) => one.row)];
	return { ...row, story: { ...story, issues, out: story.out.filter((one) => !isIts(one)) } };
}

/** The addresses of the issues that a ticket of `row` is for. */
export const urlsOf = ({ issue, story }: Row): readonly string[] =>
	story === undefined ? [issue.url] : story.issues.map((one) => one.issue.url);

/** What a new ticket of `row` is for. */
export const subjectOf = (row: Row): Subject =>
	row.story === undefined
		? { kind: "issue", repository: row.repository, number: row.issue.number }
		: storyOwner(row.story);

/** What has the ticket of `row` after its press. */
export const ownerOf = ({ issue, story }: Row): Owner =>
	story === undefined ? { kind: "issue", issue: issue.url } : storyOwner(story);

const storyOwner = ({ work, issues }: StoryOf) => ({
	...{ kind: "work" as const, work },
	issues: issues.map(({ issue }) => issue.url),
});

/** How the page names `row`. */
export const nameOf = ({ issue: { number, title }, story }: Row) =>
	story === undefined ? `#${number} ${title}` : title;

/** Whether `row` is what the person looks for. */
export function isWanted({ repository, issue, pair, differs }: Row, { text, ticket, state }: Looking): boolean {
	if (state !== "both" && (issue.closed === null) !== (state === "open")) return false;
	if (ticket === "none" && pair !== undefined) return false;
	if (ticket === "has" && pair === undefined) return false;
	if (ticket === "differs" && differs === undefined) return false;
	const all = `#${issue.number} ${issue.title} ${issue.labels.join(" ")} ${repository}`.toLowerCase();
	return text
		.toLowerCase()
		.split(/\s+/)
		.every((word) => all.includes(word));
}
