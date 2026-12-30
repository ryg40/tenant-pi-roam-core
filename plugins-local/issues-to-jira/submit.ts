// The way of a draft to Jira. It goes out at most once: the store lets one call send it, a lost answer leaves it
// `unknown`, and from there only a look in Jira, or the ticket itself, brings it back (the table in `store.ts`).

import { randomUUID } from "node:crypto";
import {
	BACKGROUND_CONTEXT,
	type Ctx,
	type EpochMs,
	isChordError,
	type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import { aimAt, good, jiraIn, noteOf } from "./board.ts";
import { isSame, isSummary, problemsOf, sentOf } from "./check.ts";
import { Failure } from "./failure.ts";
import type { NewTicket } from "./jira-board.ts";
import { PROPERTY } from "./marks.ts";
import { type Draft, type DraftId, issuesOf, type Link, type Note, ownerOfDraft } from "./own.ts";
import { type Pairs, Store } from "./store.ts";
import { type ReadIssue, storyOf } from "./stories.ts";

/** What the way needs of the server. */
export type Desk = {
	/** Runs `work` as the server, to its end: a page that goes away does not stop it. */
	readonly root: <T>(work: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => Promise<T>;
	/** The drafts that this server works on now. */
	readonly running: Set<DraftId>;
	readonly read: ReadIssue;
};

/** A draft as the person saw it, and the site that they saw. */
type Seen = { readonly site: string; readonly id: DraftId; readonly version: number };

type JiraNow = Awaited<ReturnType<typeof jiraIn>>;

/**
 * Makes the ticket of one draft for the person `by`. What became of it is in the draft afterwards; the answer is why its
 * ticket is not in the sprint.
 */
export async function submit(
	{ running, read }: Desk,
	{ site, id, version }: Seen,
	by: string,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<Note | null> {
	const store = await ctx.get(Store, {});
	const attempt = randomUUID();
	const since = Date.now() as EpochMs;
	running.add(id);
	try {
		let draft: Draft;
		let jira: JiraNow;
		let ticket: NewTicket;
		try {
			draft = await store.draft({ id }, ctx);
			// While it is "not known", `begin` could still find it open: a look can end during the questions below.
			if (draft.state.kind !== "open") throw new Failure("not-now");
			if (draft.version !== version) throw new Failure("changed");
			jira = await jiraIn(ctx);
			const { account } = good(await jira.account(site, ctx));
			const found =
				draft.tried === null ? undefined : await foundBefore(jira, draft, draft.tried, account, site, ctx);
			if (found !== undefined) {
				await store.made({ id, attempt, ...ticketOfDraft(draft, site, found, by) }, ctx);
				return sprintLeft(draft);
			}
			// A draft can wait here for days: its workstream or an issue of it can be open again.
			const owner = ownerOfDraft(draft);
			if (owner.kind === "work") await storyOf(owner, read, ctx);
			ticket = await ticketOf(jira, draft, account, ctx);
			await store.begin({ id, version, attempt: { id: attempt, since, site, account } }, ctx);
		} catch (error) {
			// Nothing went out, also when an answer to a question before it was lost.
			const note = noteOfError(error);
			await store.note({ id, version, note: note.why === "lost" ? { ...note, why: "not-sent" } : note }, ctx);
			return null;
		}
		const lost = (note: Note) => store.lost({ id, attempt, note }, BACKGROUND_CONTEXT);
		const refused = (note: Note) => store.refused({ id, attempt, note }, BACKGROUND_CONTEXT);
		// Whatever the call throws, the Jira board can have sent the ticket before.
		const made = await jira.create(ticket, ctx).catch(() => ({ kind: "unknown" }) as const);
		switch (made.kind) {
			case "done":
				await store.made({ id, attempt, ...ticketOfDraft(draft, site, made, by) }, BACKGROUND_CONTEXT);
				return made.sprint === null ? null : noteOf(made.sprint);
			case "needs":
				await refused({ why: "fields", detail: made.fields.map(({ name }) => name).join(", ") });
				return null;
			case "refused":
				await refused(noteOf(made.trouble));
				return null;
			case "unknown":
				await lost({ why: "lost", detail: "" });
				return null;
		}
	} finally {
		running.delete(id);
	}
}

/** A ticket whose answer was lost: the Jira board puts a ticket into its sprint only after that answer. */
const sprintLeft = ({ sprint }: Draft): Note | null => (sprint === "" ? null : { why: "lost", detail: "" });

/**
 * Stores `draft`, makes its ticket, and answers where the draft is then, and why its ticket is not in the sprint. The
 * draft stays only while a lost answer is open: a made ticket has its pair, and what a person wrote for a refused one
 * stands in the page. One that was sent before, and that a look opened again, goes out with its new content.
 */
export async function sendOnce(
	desk: Desk,
	site: string,
	draft: Draft,
	by: string,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<{ readonly state: Draft["state"]; readonly sprint: Note | null }> {
	const { id, project, type, sprint, template, fields, work } = draft;
	const content = { project, type, sprint, template, fields, ...(work === undefined ? {} : { work }) };
	const store = await ctx.get(Store, {});
	await store.add({ drafts: [draft] }, ctx);
	const before = await store.draft({ id }, ctx);
	if (before.state.kind === "open" && before.tried !== null)
		await store.retarget({ id, version: before.version, ...content }, ctx);
	const { version } = await store.draft({ id }, ctx);
	const left = await submit(desk, { site, id, version }, by, ctx);
	const after = await store.draft({ id }, ctx);
	const { kind } = after.state;
	if (kind === "done" || (kind === "open" && after.tried === null))
		await store.drop({ id, version: after.version }, ctx);
	return { state: after.state, sprint: left };
}

/**
 * The ticket of a draft whose answer was lost before: one that came later than any look is found now, and not made again.
 * Another account or site can't see it, so its look would prove nothing.
 */
async function foundBefore(
	jira: JiraNow,
	{ id }: Draft,
	tried: NonNullable<Draft["tried"]>,
	account: string,
	site: string,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<{ readonly key: string; readonly href: string } | undefined> {
	if (site !== tried.site) throw new Failure("other-site", tried.site);
	if (account !== tried.account) throw new Failure("other-account");
	// The draft was opened by a look that was late enough, so the first loss is long ago.
	const { since } = tried;
	const made = good(await jira.made({ site, draft: { property: PROPERTY, id }, account, since, lost: since }, ctx));
	if (made.kind === "found") return made;
	if (made.kind === "early") throw new Failure("early", String(made.until));
	if (made.kind === "unsure") throw new Failure("unsure");
	return undefined;
}

/** Looks for the ticket of a draft whose answer was lost, and answers why a found one is not in the sprint. */
export async function look(id: DraftId, by: string, ctx: Ctx<PiRoamPrincipal>): Promise<Note | null> {
	const store = await ctx.get(Store, {});
	const draft = await store.draft({ id }, ctx);
	const { state, tried } = draft;
	if (state.kind !== "unknown") return null;
	const { id: attempt, site, account } = state.attempt;
	const { since } = tried ?? state.attempt;
	const jira = await jiraIn(ctx);
	// Before the look: a ticket that comes while Jira searches is not in its answer.
	const asked = Date.now() as EpochMs;
	const lost = { site, draft: { property: PROPERTY, id }, account, since, lost: state.lost };
	const made = good(await jira.made(lost, ctx));
	switch (made.kind) {
		case "found":
			await store.made({ id, attempt, ...ticketOfDraft(draft, site, made, by) }, ctx);
			return sprintLeft(draft);
		case "none":
			await store.absent({ id, attempt, account, asked }, ctx);
			return null;
		case "early":
			throw new Failure("early", String(made.until));
		case "unsure": {
			const now = good(await jira.account(site, ctx));
			throw new Failure(now.account === account ? "unsure" : "other-account");
		}
	}
}

/** The new ticket of `draft`. Throws when Jira would refuse it. */
async function ticketOf(
	jira: JiraNow,
	{ id, project, type, sprint, fields }: Draft,
	account: string,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<NewTicket> {
	const aim = await aimAt(jira, project, type, ctx);
	if (aim.kind === "none") throw new Failure(aim.why, aim.detail);
	const [problem] = problemsOf(fields, aim);
	if (problem !== undefined) throw new Failure("fields", problem.name || problem.field);
	const ref = { site: aim.project.site, id: aim.project.id };
	const personOf = async (name: string) => {
		const { people } = good(await jira.people({ project: ref, text: name.slice(0, 200) }, ctx));
		const [one, other] = people.filter((person) => isSame(person.name, name));
		if (one === undefined || other !== undefined) throw new Failure("person", name);
		return one;
	};
	const sent = await sentOf(fields, aim.form, personOf);
	return {
		...sent,
		project: ref,
		draft: { property: PROPERTY, id },
		account,
		type: aim.form.type.id,
		sprint: sprint === "" ? null : sprint,
	};
}

/** The ticket of `draft` at `site`, with the pairs that it brings. */
function ticketOfDraft(
	draft: Draft,
	site: string,
	{ key: ticket, href }: { readonly key: string; readonly href: string },
	by: string,
): { readonly ticket: string; readonly url: string; readonly pairs: Pairs } {
	// The board gives no address for a ticket that somebody moved into a project without a tick.
	const url = href === "" && site !== "" ? `${site}/browse/${ticket}` : href;
	const summary = draft.fields.find(isSummary)?.values.join(" ") ?? "";
	const facts = { ticket, url, summary, by, at: Date.now() as EpochMs, made: true };
	const links = issuesOf(draft).map(({ url: issue, ...one }): Link => ({ issue, ...one, ...facts }));
	const { work } = draft;
	return { ticket, url, pairs: { links, story: work === undefined ? null : { workstream: work.id, site, ticket } } };
}

/** What the card says of `error`. */
function noteOfError(error: unknown): Note {
	if (error instanceof Failure) return { why: error.why, detail: error.detail };
	// The store's refusals come through an object: another page changed, linked or sent the draft.
	const why = isChordError(error) ? /^issues-to-jira: ([a-z-]+)$/.exec(error.message)?.[1] : undefined;
	return why === "changed" || why === "not-now" || why === "linked"
		? { why, detail: "" }
		: { why: "lost", detail: "" };
}
