// The story of a finished workstream of Travelr, on the server: which issues go into it, and its text. What Travelr says
// comes from the plugin `tenant.servr`; whether an issue is still open says its tracker, where that can be read.

import { type Ctx, type EpochMs, type PiRoamPrincipal, until, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { Failure } from "./failure.ts";
import { type Begun, storyPart, type WholeIssue } from "./issue-text.ts";
import type { Draft, Subject } from "./own.ts";
import { type Initiative, isFinished, repositoryAt, TravelrWork, WHILE_HELD, type WorkIssue } from "./travelr.ts";

/** What a new ticket is for, with all that its draft and its text need. */
export type Topic = Pick<Draft, "repository" | "issue" | "work"> & {
	readonly begun: Begun;
	/** Whether its ticket may go to "done". */
	readonly isFinished: boolean;
};

/** Reads an issue at its tracker; `undefined`: it can't be read. */
export type ReadIssue = (repository: string, number: number) => Promise<WholeIssue | undefined>;

/**
 * The story of `work` with the issues that the page showed. Throws `changed` when the workstream is not finished, or when
 * one of them is not there any more or open, and `no-work` when Travelr could not be read.
 */
export async function storyOf(
	{ work, issues: urls }: Extract<Subject, { kind: "work" }>,
	read: ReadIssue,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<Topic> {
	const all = (await initiativesNow(ctx)).flatMap(({ workstreams }) => workstreams);
	const stream = all.find(({ id }) => id === work);
	if (stream === undefined || !isFinished(stream)) throw new Failure("changed");
	const issues = await Promise.all(
		urls.map(async (url) => {
			const issue = stream.issues.find(({ href }) => href === url);
			const repository = repositoryAt(url);
			if (issue === undefined || repository === undefined) throw new Failure("changed");
			const now = await read(repository, issue.number);
			if (isOpen(issue, now)) throw new Failure("changed");
			return { repository, name: issue.repository, number: issue.number, title: issue.title, url };
		}),
	);
	const { title } = stream;
	return {
		repository: "",
		issue: { number: 0, title, url: "" },
		work: { id: work, issues: issues.map(({ name: _name, ...issue }) => issue) },
		begun: { title, part: (max) => storyPart(stream, issues, max) },
		isFinished: true,
	};
}

/**
 * The initiatives of Travelr. They are read only while somebody holds them, so at first there are none yet: this holds
 * them until the first read is through.
 */
async function initiativesNow(ctx: Ctx<PiRoamPrincipal>): Promise<readonly Initiative[]> {
	const read = await ctx
		.get(TravelrWork, WHILE_HELD, { readyTimeout: START_MS })
		.then(({ initiatives }) =>
			until(initiatives, (now) => now !== null, withAbortSignal(AbortSignal.timeout(READ_MS), ctx)),
		)
		.catch(() => null);
	if (read === null) throw new Failure("no-work");
	return read;
}

const isOpen = (issue: WorkIssue, now: { readonly closed: EpochMs | null } | undefined) =>
	now === undefined ? issue.state === "open" : now.closed === null;

/** How long a call waits for a plugin that starts at this moment. */
const START_MS = 5_000;

/** How long a call waits for the first read of Travelr, which can be on another computer. */
const READ_MS = 30_000;
