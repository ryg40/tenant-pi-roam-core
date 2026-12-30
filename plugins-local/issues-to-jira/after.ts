// What comes after a ticket is there: its move to "done", its web links to its issues, and the comment at each issue. Each
// step reads first what stands there, so each can run again at any time, and none makes a ticket.

import type { Ctx, PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { good, jiraIn, noteOf } from "./board.ts";
import { ticketLine } from "./check.ts";
import { Failure } from "./failure.ts";
import type { FieldEntry, FoundTicket, Trouble, UnderKey } from "./jira-board.ts";
import { linkIdOf } from "./marks.ts";
import type { Link, Note, Step, Steps } from "./own.ts";

/** Which steps a person asked for. `answers`: the values of the fields that a move asks for. */
export type Wanted = {
	readonly move: boolean;
	readonly link: boolean;
	readonly comment: boolean;
	readonly answers: readonly FieldEntry[];
};

/** A ticket at `site` with the pairs of its issues. */
export type Ticketed = { readonly site: string; readonly ticket: string; readonly pairs: readonly Link[] };

type JiraNow = Awaited<ReturnType<typeof jiraIn>>;

const OFF = { kind: "off" } as const;

/** Does the steps at `site`, one after the other. One that fails keeps none of the others back. */
export async function stepsFor(
	jira: JiraNow,
	site: string,
	of: Ticketed,
	{ move, link, comment, answers }: Wanted,
	say: (pair: Link, text: string) => Promise<void>,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<Steps> {
	const { ticket, pairs } = of;
	// The same key can name another ticket at another Jira.
	if (of.site !== site) throw new Failure("other-site", of.site);
	return {
		move: move ? await stepOf(() => moved(jira, site, ticket, answers, ctx)) : OFF,
		link: link ? await forEach(pairs, (pair) => linked(jira, site, pair, ctx)) : OFF,
		comment: comment
			? await forEach(pairs, async (pair) => {
					await say(pair, ticketLine(pair));
					return { kind: "done" };
				})
			: OFF,
	};
}

/** Does `work` for each of `pairs`: they can be at different trackers. The answer is the first failure, with its issue. */
async function forEach(pairs: readonly Link[], work: (pair: Link) => Promise<Step>): Promise<Step> {
	let first: Step = { kind: "done" };
	for (const pair of pairs) {
		const step = await stepOf(() => work(pair));
		if (step.kind !== "failed" || first.kind === "failed") continue;
		const issue = `${pair.repository.slice(pair.repository.lastIndexOf("/") + 1)}#${pair.number}`;
		first = { kind: "failed", note: { ...step.note, issue } };
	}
	return first;
}

/** What `work` came to. A failure is an answer: the ticket is there whatever comes now. */
async function stepOf(work: () => Promise<Step>): Promise<Step> {
	try {
		return await work();
	} catch (error) {
		const note: Note =
			error instanceof Failure ? { why: error.why, detail: error.detail } : { why: "lost", detail: "" };
		return { kind: "failed", note };
	}
}

async function moved(
	jira: JiraNow,
	site: string,
	key: string,
	answers: readonly FieldEntry[],
	ctx: Ctx<PiRoamPrincipal>,
): Promise<Step> {
	const said = await jira.finish({ site, key, fields: [...answers] }, ctx);
	switch (said.kind) {
		case "done":
			return { kind: "done" };
		case "needs":
			return { kind: "needs", status: said.status.name, fields: said.fields };
		case "stands":
			return { kind: "stands", status: said.status.name, why: said.why };
		case "refused":
			return failed(said.trouble);
		case "unknown":
			return { kind: "failed", note: { why: "lost", detail: "" } };
	}
}

/** Puts a web link to the issue of `pair` at its ticket. The same one again changes nothing. */
const linked = (jira: JiraNow, site: string, { ticket, issue, title }: Link, ctx: Ctx<PiRoamPrincipal>) =>
	linkedTo(jira, { site, key: ticket, id: linkIdOf(issue), title: titleOf(title, issue), url: issue }, ctx);

type WebLink = Parameters<JiraNow["link"]>[0];

async function linkedTo(jira: JiraNow, link: WebLink, ctx: Ctx<PiRoamPrincipal>): Promise<Step> {
	const said = await jira.link(link, ctx);
	if (said.kind === "refused") return failed(said.trouble);
	return said.kind === "unknown" ? { kind: "failed", note: { why: "lost", detail: "" } } : { kind: "done" };
}

/** Puts the web link to the issue of `pair` at its ticket: a step for itself. */
export const linkIssue = (site: string, pair: Link, ctx: Ctx<PiRoamPrincipal>): Promise<Step> =>
	stepOf(async () => linked(await jiraIn(ctx), site, pair, ctx));

/**
 * Puts the web link to a page of this Pi at `ticket`: a step for itself. `start`: where the addresses of this Pi begin,
 * `address`: the rest. Only the rest makes the id: when this Pi gets another name, the link changes and stays one.
 */
export const linkPage = (
	site: string,
	ticket: string,
	{ title, start, address }: { readonly title: string; readonly start: string; readonly address: string },
	ctx: Ctx<PiRoamPrincipal>,
): Promise<Step> =>
	stepOf(async () => {
		const url = `${start}${address}`;
		return linkedTo(
			await jiraIn(ctx),
			{ site, key: ticket, id: linkIdOf(address), title: titleOf(title, url), url },
			ctx,
		);
	});

const titleOf = (title: string, url: string) => (title.trim() || url).slice(0, 255);

const failed = (trouble: Trouble): Step => ({ kind: "failed", note: noteOf(trouble) });

/** What Jira knows of issues: the tickets with their web links, and what stands under the keys. */
export async function knownOf(
	jira: JiraNow,
	site: string,
	issues: readonly string[],
	keys: readonly string[],
	ctx: Ctx<PiRoamPrincipal>,
): Promise<{ readonly linked: { issue: string; ticket: FoundTicket }[]; readonly tickets: UnderKey[] }> {
	const byLink = new Map(issues.map((issue) => [linkIdOf(issue), issue]));
	const [pairs, under] = await Promise.all([
		issues.length === 0 ? [] : jira.linked({ site, links: [...byLink.keys()] }, ctx).then((said) => good(said).pairs),
		keys.length === 0 ? [] : jira.tickets({ site, keys: [...keys] }, ctx).then((said) => good(said).tickets),
	]);
	return {
		linked: pairs.flatMap(({ link, ticket }) => {
			const issue = byLink.get(link);
			return issue === undefined ? [] : [{ issue, ticket }];
		}),
		tickets: under,
	};
}
