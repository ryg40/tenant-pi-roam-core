// Serves `Jira` of `contract.server.ts`: what other plugins may read and write, for the ticked projects only.

import type { Context, FacetHost, PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { configFile, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { blocksToText, withoutEmails, withoutPersons } from "./blocks-text.ts";
import { JiraBoardFile, settingsOf, setupNow } from "./config.ts";
import { type Finished, type FoundTicket, Jira, type Project } from "./contract.server.ts";
import { Failure } from "./failure.ts";
import { completed, formOf, goalOf } from "./fields.ts";
import { type JiraNow, type JiraOf, signalOf } from "./jira-now.ts";
import type { ProjectRef, Trouble } from "./own.ts";
import { ProjectStore, type StoredProject, tickedAt } from "./project-store.ts";
import type { SeenTicket } from "./source.ts";
import { TemplateStore, withoutHints } from "./templates.ts";

/** Serves `Jira` on `host`. */
export function serveJira(host: FacetHost<PiRoamPrincipal>, jiraOf: JiraOf): void {
	host.serve(Jira, (_params, self) => {
		const file = self.follow(configFile(self, JiraBoardFile).attach);
		const settings = self.derive([file], ([state]) => settingsOf(state));
		const runtime = self.registry(ServerRuntime);
		const { projects: stored } = self.get(ProjectStore, {});
		const { templates } = self.get(TemplateStore, {});
		/** The ticked projects of the Jira that gave the answer, also when the file names another one by now. */
		const tickedOf = ({ place }: JiraNow) => tickedAt(stored.value, place);
		/** The Jira of now, which has to be the one that the caller means. */
		const jiraFor = (site: string): JiraNow => {
			const jira = jiraOf(settings.value, runtime.value.host);
			if (jira === undefined) throw new Failure("no-key");
			if (jira.site !== site) throw new Failure("other-site");
			return jira;
		};
		/** The row of one ticked project. */
		const rowOf = (jira: JiraNow, id: string): StoredProject => {
			const row = tickedOf(jira).find((one) => one.id === id);
			if (row === undefined) throw new Failure("not-ticked");
			return row;
		};
		/** The same for one ticked project, with its row. */
		const projectFor = ({ site, id }: ProjectRef): { readonly jira: JiraNow; readonly row: StoredProject } => {
			const jira = jiraFor(site);
			return { jira, row: rowOf(jira, id) };
		};
		const typesOf = ({ interactions }: JiraNow, project: string, ctx: Context) =>
			interactions.uncounted((source) => source.types(project, signalOf(ctx)));
		const formFor = async (ref: ProjectRef, type: string, ctx: Context) => {
			const { jira, row } = projectFor(ref);
			const form = formOf(await typesOf(jira, ref.id, ctx), type, row.choices, templates.value);
			if (form === undefined) throw new Failure("gone");
			return { jira, form };
		};
		/** The tickets of `seen`, an answer of `jira`, that stand in a ticked project. */
		const ofTicked = (jira: JiraNow, seen: readonly SeenTicket[]): FoundTicket[] => {
			const ids = new Set(tickedOf(jira).map(({ id }) => id));
			return seen.filter(({ project }) => ids.has(project)).map(({ ticket }) => ticket);
		};
		return {
			setup: self.derive([file], ([state]) => setupNow(state)),
			projects: (ctx) =>
				orFailed(async () => {
					const jira = jiraOf(settings.value, runtime.value.host);
					if (jira === undefined) throw new Failure("no-key");
					const ids = new Set(tickedOf(jira).map(({ id }) => id));
					const all = await jira.interactions.read("projects", "", () => jira.projects(false));
					const its = all.filter(({ id }) => ids.has(id));
					const projects = await Promise.all(
						its.map(async ({ id, key, name }): Promise<Project[]> => {
							const types = await typesOf(jira, id, ctx).catch(unlessHidden);
							if (types === undefined) return [];
							return [{ site: jira.site, id, key, name, types: types.map(({ type }) => type) }];
						}),
					);
					return { kind: "projects", projects: projects.flat() };
				}),
			form: ({ project, type }, ctx) =>
				orFailed(async () => {
					const { interactions } = projectFor(project).jira;
					const { form } = await interactions.read("form", "", () => formFor(project, type, ctx));
					return { kind: "form", form };
				}),
			people: ({ project, text }, ctx) =>
				orFailed(async () => {
					const { interactions } = projectFor(project).jira;
					const people = await interactions.read("person", "", (source) =>
						source.peopleOf(project.id, text, signalOf(ctx)),
					);
					return { kind: "people", people: [...people] };
				}),
			epics: ({ project, text }, ctx) =>
				orFailed(async () => {
					const { interactions } = projectFor(project).jira;
					const epics = await interactions.uncounted((source) => source.epics(project.id, text, signalOf(ctx)));
					return { kind: "epics", epics: [...epics] };
				}),
			sprints: (project, ctx) =>
				orFailed(async () => {
					const { interactions } = projectFor(project).jira;
					const sprints = await interactions.uncounted((source) => source.sprints(project.id, signalOf(ctx)));
					return { kind: "sprints", sprints: [...sprints] };
				}),
			tickets: ({ site, keys }, ctx) =>
				orFailed(async () => {
					const jira = jiraFor(site);
					const { interactions } = jira;
					const seen = await interactions.read("ticket", "", (source) => source.tickets(keys, signalOf(ctx)));
					const tickets = keys.map((asked, at) => {
						const one = seen[at];
						if (one === undefined) return { kind: "gone" as const, asked };
						const [ticket] = ofTicked(jira, [one]);
						return ticket === undefined
							? { kind: "not-ticked" as const, asked }
							: { kind: "ticket" as const, asked, ticket };
					});
					return { kind: "tickets", tickets };
				}),
			text: ({ site, key }, ctx) =>
				orFailed(async () => {
					const jira = jiraFor(site);
					const seen = await jira.interactions.uncounted((source) => source.words(key, signalOf(ctx)));
					if (seen === undefined) throw new Failure("gone");
					rowOf(jira, seen.project);
					const { blocks, pictures } = withoutPersons(seen.description);
					return {
						...{ kind: "text", key: seen.key, title: withoutEmails(seen.title) },
						// From the whole Markdown: an email can stand in the address of a link, or half in bold.
						description: withoutEmails(blocksToText(blocks)),
						labels: seen.labels.map((label) => withoutEmails(label)),
						// A picture of another site stands in the text and is not attached.
						pictures: Math.max(pictures, seen.pictures),
						comments: seen.comments,
					};
				}),
			search: ({ site, text, match }, ctx) =>
				orFailed(async () => {
					const jira = jiraFor(site);
					const projects = tickedOf(jira).map(({ id }) => id);
					// Without a project the search would go over all of them.
					if (projects.length === 0) return { kind: "tickets", tickets: [] };
					const seen = await jira.interactions.read("search", "", (source) =>
						source.search({ text, match, projects }, signalOf(ctx)),
					);
					return { kind: "tickets", tickets: ofTicked(jira, seen) };
				}),
			linked: ({ site, links }, ctx) =>
				orFailed(async () => {
					const jira = jiraFor(site);
					const found = await jira.interactions.uncounted((source) => source.linked(links, signalOf(ctx)));
					const pairs = found.flatMap(({ link, seen }) =>
						ofTicked(jira, [seen]).map((ticket) => ({ link, ticket })),
					);
					return { kind: "pairs", pairs };
				}),
			account: (site, ctx) =>
				orFailed(async () => {
					const { interactions } = jiraFor(site);
					return {
						kind: "account",
						account: await interactions.uncounted((source) => source.account(signalOf(ctx))),
					};
				}),
			made: ({ site, draft: { property, id }, account, since, lost }, ctx) =>
				orFailed(async () => {
					const jira = jiraFor(site);
					const { interactions } = jira;
					const made = await interactions.uncounted((source) =>
						source.made({ property, id, account, since, lost }, signalOf(ctx)),
					);
					if (made.kind !== "found") return made;
					// It is there, whatever its project is: the caller must not make it once more.
					const seen = await interactions
						.uncounted((source) => source.tickets([made.key], signalOf(ctx)))
						.catch(unlessHidden);
					const there = (seen ?? []).filter((one) => one !== undefined);
					return ofTicked(jira, there).length > 0 ? made : { ...made, href: "" };
				}),
			create: (ticket, ctx) =>
				orRefused(async () => {
					const { project } = ticket;
					const { jira, form } = await formFor(project, ticket.type, ctx);
					const description = withoutHints(ticket.description, templates.value);
					const order = { ...completed(ticket, form), description, project: project.id };
					return jira.interactions.write("make", "page", (source) => source.make(order));
				}),
			finish: ({ site, key, fields }, ctx) =>
				orRefused(async () => {
					const jira = jiraFor(site);
					return jira.interactions.write("move", "page", async (source): Promise<Finished> => {
						const [seen] = await source.tickets([key], signalOf(ctx));
						if (seen === undefined) throw new Failure("gone");
						const row = rowOf(jira, seen.project);
						const { status } = seen.ticket;
						const goals = await jira.goals(seen.project, false);
						const goal = goalOf(goals, row.choices);
						if (goal === null && goals.length > 1)
							return status.stage === "done"
								? { kind: "done", status }
								: { kind: "stands", status, why: "goal" };
						// A way can ask for a field that the settings fill in. The client sends only what the way asks for.
						const isSet = new Set(fields.map((entry) => entry.id));
						const filled = row.choices.values.filter(({ field }) => !isSet.has(field));
						const all = [...fields, ...filled.map(({ field, value }) => ({ id: field, value }))];
						return source.finish(seen.ticket.key, goal, all);
					});
				}),
			// The client reads the ticket right before it sends, and asks the gate then.
			link: ({ site, key, ...link }) =>
				orRefused(() => jiraFor(site).interactions.write("link", "page", (source) => source.link(key, link))),
			seen: async ({ what, by }) => {
				// Another Jira by now has no answer that could count.
				jiraOf(settings.value, runtime.value.host)?.interactions.seen(what, "", by);
				return null;
			},
		};
	});
}

/** What `read` answers, or why it does not. */
async function orFailed<T>(read: () => Promise<T>): Promise<T | { kind: "failed"; trouble: Trouble }> {
	return read().catch((error) => ({ kind: "failed", trouble: troubleOf(error) }));
}

/** The same for a write: a failure that it throws is one that Jira never got. */
async function orRefused<T>(write: () => Promise<T>): Promise<T | { kind: "refused"; trouble: Trouble }> {
	return write().catch((error) => ({ kind: "refused", trouble: troubleOf(error) }));
}

/** Any other error is one of this plugin, and ends the call. */
function troubleOf(error: unknown): Trouble {
	if (error instanceof Failure) return error.trouble;
	throw error;
}

/** For a project that the account may not use for new tickets, or that is gone: it must not hide the others. */
function unlessHidden(error: unknown): undefined {
	if (!(error instanceof Failure) || (error.why !== "rights" && error.why !== "gone")) throw error;
}
