// The way of a ticket to a new issue. It goes only into a repository of which the tracker says at that moment that it is
// private, and at most once: its id is stored before, stands in the text of the issue, and never goes out again. After a
// lost answer only a look in the list of issues says what became of it (the table in `store.ts`).

import { type Ctx, type EpochMs, isChordError, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { linkIssue } from "./after.ts";
import { good, jiraIn, ticketAt } from "./board.ts";
import { Failure } from "./failure.ts";
import type { WholeIssue } from "./issue-text.ts";
import { type DraftId, type IssueNote, type Link, type MadeIssue, type Offer, SETTLE_MS, type Try } from "./own.ts";
import { Store, TRIES_MAX } from "./store.ts";
import type { Tracker } from "./tracker.ts";

/** What the way needs of the server. */
export type Ways = {
	/** The presses that this server works on now. */
	readonly running: Set<DraftId>;
	/** The tracker of a repository. Throws when the configuration has none. */
	readonly trackerOf: (repository: string) => Tracker;
	/** Drops the lists of the repository that the server keeps: they lack the new issue. */
	readonly forget: (tracker: Tracker, repository: string) => void;
};

/** What a person sends. */
type NewIssue = Pick<Try, "id" | "site" | "ticket" | "repository"> & { readonly title: string; readonly text: string };

/** A look goes back this much before the press: the clock of the tracker can be another one. */
const BEFORE_MS = 24 * 60 * 60_000;

/** Makes the issue of one press for the person `by`, with its pair and its web link in Jira. */
export async function makeIssue(
	ways: Ways,
	{ title, text, ...order }: NewIssue,
	by: string,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<MadeIssue> {
	const { running, trackerOf } = ways;
	const { id, site, repository } = order;
	const store = await ctx.get(Store, {});
	let one: Try;
	let tracker: Tracker;
	try {
		tracker = trackerOf(repository);
		// Without Jira the issue would get no link. The ticket can have another key by now.
		const jira = await jiraIn(ctx);
		const { key: ticket, title: summary } = await ticketAt(jira, site, order.ticket, ctx);
		if (await isOutByOldKey(jira, site, ticket, ctx))
			return { kind: "refused", note: { why: "issue-out", detail: "" } };
		one = { ...{ id, site, ticket, summary, repository, by }, at: Date.now() as EpochMs, state: { kind: "sending" } };
		await store.tryIssue(one, ctx);
	} catch (error) {
		return { kind: "refused", note: noteBefore(error) };
	}
	running.add(id);
	try {
		const offer = await offerOf(repository, () => tracker);
		if (offer.kind !== "private") {
			await store.tryNone({ id, asked: null }, ctx);
			const detail = offer.kind === "unproved" ? offer.note.detail : "";
			return { kind: "refused", note: { why: offer.kind, detail } };
		}
		let issue: WholeIssue;
		try {
			issue = await tracker.make(title.trim(), bodyOf(one, text));
		} catch (error) {
			if (!(error instanceof Failure) || isMaybeMade(error)) {
				await store.tryLost({ id }, ctx);
				return { kind: "unknown" };
			}
			await store.tryNone({ id, asked: null }, ctx);
			return { kind: "refused", note: { why: error.why, detail: error.detail } };
		}
		return await paired(ways, tracker, one, issue, ctx);
	} finally {
		running.delete(id);
	}
}

/** Looks for the issue of the press `id`, whose answer was lost. */
export async function lookForIssue(ways: Ways, id: DraftId, ctx: Ctx<PiRoamPrincipal>): Promise<MadeIssue> {
	const store = await ctx.get(Store, {});
	const one = await store.tried({ id }, ctx);
	if (one === null) return { kind: "none" };
	switch (one.state.kind) {
		case "sending":
			return { kind: "unknown" };
		case "ended": {
			// Another page has looked before.
			const pair = one.state.issue === "" ? null : await store.link({ issue: one.state.issue }, ctx);
			return pair === null ? { kind: "none" } : { kind: "made", pair, link: { kind: "off" } };
		}
		case "unknown": {
			// Before the look: an issue that comes while the tracker answers is not in its answer.
			const asked = Date.now() as EpochMs;
			const tracker = ways.trackerOf(one.repository);
			const issue = await tracker.marked(markOf(id), (one.at - BEFORE_MS) as EpochMs);
			if (issue !== undefined) return paired(ways, tracker, one, issue, ctx);
			const until = (one.state.lost + SETTLE_MS) as EpochMs;
			if (asked < until) return { kind: "early", until };
			await store.tryNone({ id, asked }, ctx);
			return { kind: "none" };
		}
	}
}

/** Whether an issue may go into `repository`, as its tracker says now. */
export async function offerOf(repository: string, trackerOf: Ways["trackerOf"]): Promise<Offer> {
	try {
		return { kind: (await trackerOf(repository).isPrivate()) ? "private" : "public", repository };
	} catch (error) {
		if (!(error instanceof Failure)) throw error;
		return { kind: "unproved", repository, note: { why: error.why, detail: error.detail } };
	}
}

/** Whether a press for `ticket` without an end stands under a key that the ticket had before it moved. */
async function isOutByOldKey(
	jira: Awaited<ReturnType<typeof jiraIn>>,
	site: string,
	ticket: string,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<boolean> {
	const { items } = await (await ctx.get(Store, {})).tries.all.page({}, TRIES_MAX, ctx);
	const open = items.filter((one) => one.site === site && one.state.kind !== "ended" && one.ticket !== ticket);
	if (open.length === 0) return false;
	const keys = [...new Set(open.map((one) => one.ticket))];
	const { tickets } = good(await jira.tickets({ site, keys }, ctx));
	return tickets.some((one) => one.kind === "ticket" && one.ticket.key === ticket);
}

/** Stores the pair of the issue that `one` became, and then links it in Jira. */
async function paired(
	{ forget }: Ways,
	tracker: Tracker,
	one: Try,
	issue: WholeIssue,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<MadeIssue> {
	const store = await ctx.get(Store, {});
	const { id, site, ticket, summary, repository, by } = one;
	const mine: Link = {
		...{ issue: issue.url, repository, number: issue.number, title: issue.title },
		...{ ticket, url: addressOf(one), summary, by, at: Date.now() as EpochMs, made: false },
	};
	// Before the pair: with it and an old list, the ticket would look as if all its issues were finished.
	forget(tracker, repository);
	await store.tryMade({ id, pair: mine }, ctx);
	const pair = (await store.link({ issue: issue.url }, ctx)) ?? mine;
	return { kind: "made", pair, link: await linkIssue(site, pair, ctx) };
}

/** The page of the ticket, `""` in the demo. */
const addressOf = ({ site, ticket }: Try) => (site === "" ? "" : `${site}/browse/${ticket}`);

/** What the issue says: the words of the person, the ticket, and last the mark, which no reader sees. */
const bodyOf = (one: Try, text: string) =>
	[text.trim(), `Ticket: ${addressOf(one) || one.ticket}`, markOf(one.id)].filter((part) => part !== "").join("\n\n");

const markOf = (id: DraftId) => `<!-- draft ${id} -->`;

/** Whether the tracker can have made the issue: a proxy can answer 5xx after the tracker did its work. */
const isMaybeMade = ({ why }: Failure) => why === "lost" || why === "server" || why === "unreadable";

/** Why nothing went out, also when an answer to a question before it was lost. */
function noteBefore(error: unknown): IssueNote {
	if (error instanceof Failure) return { why: error.why === "lost" ? "not-sent" : error.why, detail: error.detail };
	// The refusals of the store come through an object.
	const why = isChordError(error) ? /^issues-to-jira: ([a-z-]+)$/.exec(error.message)?.[1] : undefined;
	if (why === "issue-out" || why === "not-now") return { why, detail: "" };
	throw error;
}
