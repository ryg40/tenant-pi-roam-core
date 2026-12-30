// The way to Jira: the local contract of the plugin "Jira board", which has the key, reads and sends. Here is what the
// server part of this plugin knows of it, also while it is switched off.

import type { Ctx, FollowAttach, Host, PiRoamPrincipal, Reference } from "@earendil-works/pi-roam/v1";
import { isSame } from "./check.ts";
import { Failure } from "./failure.ts";
import { followOther } from "./follow.ts";
import { type FoundTicket, Jira, type Trouble } from "./jira-board.ts";
import type { Aim, JiraSetup, Link, Note } from "./own.ts";

/** How long a call waits for a plugin that starts at this moment. */
const START_MS = 5_000;

type JiraRef = Reference<typeof Jira>;

/** Follows what the plugin says of Jira. */
export const followSetup = (host: Pick<Host<PiRoamPrincipal>, "hold">): FollowAttach<JiraSetup> =>
	followOther(
		(ctx) => {
			const board: JiraRef = host.hold(Jira, {}, ctx);
			return { state: board.state, said: board.setup, release: () => board.release() };
		},
		(isOff): JiraSetup => ({ kind: isOff ? "off" : "reading" }),
	);

/** Jira as it is reached now. Throws a `Failure` when it can't be: then nothing was asked. */
export async function jiraIn(ctx: Ctx<PiRoamPrincipal>): Promise<JiraRef> {
	return ctx.get(Jira, {}, { readyTimeout: START_MS }).catch(() => {
		throw new Failure("board-off");
	});
}

/** The good answer; a failed one is thrown. */
export function good<A extends { readonly kind: string }>(answer: A): Exclude<A, { readonly kind: "failed" }> {
	if (answer.kind === "failed") {
		// Every answer of the contract with this kind has its trouble.
		const { trouble } = answer as unknown as { readonly trouble: Trouble };
		throw failureOf(trouble);
	}
	return answer as Exclude<A, { readonly kind: "failed" }>;
}

/** `trouble` of the Jira board in the words of this plugin. */
export const failureOf = ({ why, detail }: Trouble) => new Failure(why, detail);

/** The same as a note at a draft. */
export const noteOf = ({ why, detail }: Trouble): Note => ({ why, detail });

/** What Jira takes for the project with the key `project` and its type `type`. */
export async function aimAt(jira: JiraRef, project: string, type: string, ctx: Ctx<PiRoamPrincipal>): Promise<Aim> {
	if (project === "" || type === "") return { kind: "none", why: "no-project", detail: "" };
	const { projects } = good(await jira.projects(ctx));
	const found = projects.find(({ key }) => key === project);
	if (found === undefined) return { kind: "none", why: "not-ticked", detail: project };
	const its = found.types.find(({ name }) => isSame(name, type));
	if (its === undefined)
		return { kind: "none", why: "no-type", detail: found.types.map(({ name }) => name).join(", ") };
	const { site, id } = found;
	const { form } = good(await jira.form({ project: { site, id }, type: its.id }, ctx));
	return { kind: "form", project: found, form };
}

/** The ticket with the key `ticket`, of a ticked project. */
export async function ticketAt(
	jira: JiraRef,
	site: string,
	ticket: string,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<FoundTicket> {
	const [one] = good(await jira.tickets({ site, keys: [ticket] }, ctx)).tickets;
	if (one?.kind !== "ticket") throw new Failure(one?.kind ?? "gone", ticket);
	return one.ticket;
}

/** The Jira of the ticket of `pair`; `""` for one of the demo. */
export const siteOf = ({ url }: Pick<Link, "url">) => url.slice(0, Math.max(0, url.lastIndexOf("/browse/")));
