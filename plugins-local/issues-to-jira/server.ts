// The server side: the issues of a repository, the tickets of Jira, the pairs and the drafts, for owners only.

import { randomUUID } from "node:crypto";
import {
	BACKGROUND_CONTEXT,
	type Ctx,
	contribute,
	defineFacet,
	type EpochMs,
	type FacetHost,
	type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import { admitOwner, ConfigFiles, configFile, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { knownOf, stepsFor, type Ticketed, type Wanted } from "./after.ts";
import { aimAt, followSetup, good, jiraIn, siteOf, ticketAt } from "./board.ts";
import { isDescription, ticketLine } from "./check.ts";
import { JiraFile, settingsOf, setupOf, trackerFor } from "./config.ts";
import { serveDocumentDesk } from "./document-desk.ts";
import { answered, Failure, refusal } from "./failure.ts";
import { serveIssueDesk } from "./issue-desk.ts";
import { begunOf, firstFields, joined, orderOf, partsOf, type WholeIssue } from "./issue-text.ts";
import { Kept } from "./kept.ts";
import {
	type Aim,
	DAYS,
	Desk,
	type Draft,
	type DraftField,
	type DraftId,
	issuesOf,
	type Lacks,
	type Link,
	type Owner,
	ownerOfDraft,
	type Step,
	type Subject,
	VALUE_MAX,
} from "./own.ts";
import { jiraPlugin } from "./plugin.ts";
import { placeOf } from "./project.ts";
import { Store, serveStore } from "./store.ts";
import { type ReadIssue, storyOf, type Topic } from "./stories.ts";
import { look, sendOnce, submit } from "./submit.ts";
import { Tracker } from "./tracker.ts";
import { nearest } from "./words.ts";
import { serveWorkDesk } from "./work-desk.ts";
import { Writers } from "./writer.ts";

/** How long the issues of a repository are good for. */
const ISSUES_MS = 60_000;

/** The most issues that are read one by one, by their numbers; for more, the list costs fewer requests. */
const SINGLES_MAX = 5;

/** The most tickets that are like an issue. */
const LIKELY_MAX = 5;

type JiraNow = Awaited<ReturnType<typeof jiraIn>>;

export default defineFacet((host: FacetHost<PiRoamPrincipal>, self) => {
	const running = new Set<DraftId>();
	const writers = new Writers();
	const keptIssues = new Kept<{ readonly issues: readonly WholeIssue[]; readonly cut: boolean }>(ISSUES_MS);
	serveStore(host);
	serveWorkDesk(host);
	serveIssueDesk(host, running, ({ settings }, repository) => {
		for (const days of [null, ...DAYS]) keptIssues.forget(settings, listName(repository, days));
	});
	serveDocumentDesk(host);
	writers.serve(host);
	self.contribute(ConfigFiles, [JiraFile]);

	contribute(host, jiraPlugin.id("recover"), (part) => {
		const store = part.get(Store, {});
		part.onLive(async (ctx) => void (await store.recover({ running: [...running] }, ctx)));
	});

	host.serve(
		Desk,
		(_params, principal, _admitted, own) => {
			const file = own.follow(configFile(own, JiraFile).attach);
			const settings = () => settingsOf(file.value);
			const runtime = own.registry(ServerRuntime);
			const board = own.follow((observer, ctx) => followSetup(runtime.value.host)(observer, ctx));
			const store = own.get(Store, {});
			const by = principal.kind === "person" ? principal.name : "";
			const root = <T>(work: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
				runtime.value.host.root(work, BACKGROUND_CONTEXT);
			/** Asks Jira as the server, for the page. */
			const atJira = <T>(work: (jira: JiraNow, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
				answered(root(async (ctx) => work(await jiraIn(ctx), ctx)));
			/** The site that the board names now. */
			const siteNow = () => {
				const { value } = board;
				if (value.kind !== "ready") throw new Failure(value.kind === "no-key" ? "no-key" : "no-jira");
				return value.site;
			};
			/** The open issues, or with `days` those that were finished in that time. */
			const issuesIn = async (repository: string, days: number | null, fresh: boolean) => {
				const tracker = trackerFor(settings(), repository);
				const since = days === null ? null : ((Date.now() - days * DAY_MS) as EpochMs);
				const name = listName(repository, days);
				return keptIssues.read(tracker, name, fresh, () => new Tracker(tracker, repository).issues(since));
			};
			/** The issues with `numbers`, in that order: from the list when it was just read, else each by its number. */
			const issuesBy = async (repository: string, numbers: readonly number[]) => {
				const tracker = trackerFor(settings(), repository);
				if (numbers.length > SINGLES_MAX) await issuesIn(repository, null, false);
				const names = [null, ...DAYS].map((days) => listName(repository, days));
				const lists = await Promise.all(names.map((name) => keptIssues.now(tracker, name)));
				const listed = new Map(lists.flatMap((list) => list?.issues ?? []).map((issue) => [issue.number, issue]));
				const single = new Tracker(tracker, repository);
				return Promise.all(numbers.map(async (number) => listed.get(number) ?? single.issue(number)));
			};
			const issueIn = async (repository: string, number: number) => (await issuesBy(repository, [number]))[0]!;
			/** The text of the type, `""` for none and while nobody chose the type. */
			const templateAt = async (project: string, type: string) => {
				if (project === "" || type === "") return "";
				return templateOf(await atJira((jira, ctx) => aimAt(jira, project, type, ctx)));
			};
			/** The issue at its tracker; `undefined`: it can't be read. */
			const readIssue: ReadIssue = (repository, number) =>
				issueIn(repository, number).catch((error) => {
					if (error instanceof Failure) return undefined;
					throw error;
				});
			const desk = { root, running, read: readIssue };
			/** What a new ticket is for, as it is now. */
			const topicOf = async (of: Subject): Promise<Topic> => {
				if (of.kind === "work") return answered(root((ctx) => storyOf(of, readIssue, ctx)));
				const { repository } = of;
				const issue = await answered(issueIn(repository, of.number));
				const { number, title, url, closed } = issue;
				return { repository, issue: { number, title, url }, begun: begunOf(issue), isFinished: closed !== null };
			};
			const say = async ({ repository, number }: Link, text: string) =>
				new Tracker(trackerFor(settings(), repository), repository).comment(number, text);
			/** Does the steps for a ticket and its issues. */
			const stepsAt = (site: string, of: Ticketed, wanted: Wanted) =>
				atJira((jira, ctx) => stepsFor(jira, site, of, wanted, say, ctx));
			/** `ticket` with its pairs of the issues of `owner`, when `owner` has it at `site`. */
			const ticketed = async (owner: Owner, site: string, ticket: string): Promise<Ticketed | undefined> =>
				root(async (ctx) => {
					const store = await ctx.get(Store, {});
					if (owner.kind === "issue") {
						const pair = await store.link({ issue: owner.issue }, ctx);
						return pair?.ticket === ticket ? { site: siteOf(pair), ticket, pairs: [pair] } : undefined;
					}
					const story = await store.story({ workstream: owner.work, site }, ctx);
					if (story?.ticket !== ticket) return undefined;
					const its = await Promise.all(owner.issues.map((issue) => store.link({ issue }, ctx)));
					// Somebody can have unlinked one of them, or linked it to another ticket.
					const pairs = its.filter((pair) => pair !== null);
					return { site, ticket, pairs: pairs.filter((pair) => pair.ticket === ticket && siteOf(pair) === site) };
				});
			/** Puts the web links at the ticket of a draft, when it became one; the answer is why it has none. */
			const linkMade = async (id: DraftId): Promise<Lacks["link"]> => {
				const draft = await answered(root(async (ctx) => (await ctx.get(Store, {})).draft({ id }, ctx)));
				const { state } = draft;
				if (state.kind !== "done") return null;
				const site = siteOf(state);
				// Somebody can have linked another ticket meanwhile.
				const its = await ticketed(ownerOfDraft(draft), site, state.key);
				return its === undefined ? null : noteIn((await stepsAt(site, its, ONLY_LINK)).link);
			};
			return {
				setup: own.derive([file, board], ([state, jira]) => ({ jira, ...setupOf(settingsOf(state)) })),
				links: own.list("links", [[store.links.all, {}]]).value,
				drafts: own.list("drafts", [[store.drafts.all, {}]]).value,
				placeOf: ({ folder }) => placeOf(folder),
				issues: ({ repository, days, fresh }) =>
					answered(
						Promise.all([issuesIn(repository, null, fresh), issuesIn(repository, days, fresh)]).then((lists) => ({
							issues: lists.flatMap(({ value }) => value.issues.map(shownOf)),
							cut: lists.some(({ value }) => value.cut),
							at: Math.min(...lists.map(({ at }) => at)) as EpochMs,
						})),
					),
				issuesNow: async ({ issues }) => {
					const read = issues.map(({ repository, number }) => readIssue(repository, number));
					return (await answered(Promise.all(read))).flatMap((issue) =>
						issue === undefined ? [] : shownOf(issue),
					);
				},
				known: ({ issues, keys }) => atJira((jira, ctx) => knownOf(jira, siteNow(), issues, keys, ctx)),
				projects: () => atJira(async (jira, ctx) => good(await jira.projects(ctx)).projects),
				aim: ({ project, type }) => atJira((jira, ctx) => aimAt(jira, project, type, ctx)),
				people: ({ project, text }) =>
					atJira(async (jira, ctx) => {
						const { projects } = good(await jira.projects(ctx));
						const found = projects.find(({ key }) => key === project);
						if (found === undefined) throw new Failure("not-ticked", project);
						const { site, id } = found;
						return good(await jira.people({ project: { site, id }, text }, ctx)).people;
					}),
				plans: ({ project }) =>
					atJira(async (jira, ctx) => {
						const { projects } = good(await jira.projects(ctx));
						const found = projects.find(({ key }) => key === project);
						if (found === undefined) throw new Failure("not-ticked", project);
						const ref = { site: found.site, id: found.id };
						const [epics, sprints] = await Promise.all([
							jira.epics({ project: ref, text: "" }, ctx),
							jira.sprints(ref, ctx),
						]);
						return {
							epics: good(epics).epics,
							sprints: good(sprints).sprints.map(({ id, name }) => ({ id, name })),
						};
					}),
				search: ({ text }) =>
					atJira(
						async (jira, ctx) => good(await jira.search({ site: siteNow(), text, match: "all" }, ctx)).tickets,
					),
				likely: ({ title }) =>
					atJira(async (jira, ctx) => {
						const { tickets } = good(await jira.search({ site: siteNow(), text: title, match: "any" }, ctx));
						return nearest(title, tickets).slice(0, LIKELY_MAX);
					}),
				seen: ({ what }) => atJira((jira, ctx) => jira.seen({ what, by: "page" }, ctx)),
				link: async ({ site, of, ticket }, ctx) => {
					const { repository, issue, work } = await topicOf(of);
					const found = await atJira(async (jira, ctx) => {
						const found = await ticketAt(jira, site, ticket, ctx);
						// The person named this ticket.
						await jira.seen({ what: "ticket", by: "page" }, ctx);
						return found;
					});
					const facts = { url: found.href, summary: found.title, by, at: Date.now() as EpochMs, made: false };
					const links = issuesOf({ repository, issue, work }).map(
						({ url, ...one }): Link => ({ issue: url, ...one, ticket: found.key, ...facts }),
					);
					const story = work === undefined ? null : { workstream: work.id, site, ticket: found.key };
					await store.pair({ links, story }, ctx);
					return found.key;
				},
				unlink: (pair, ctx) => store.unpair(pair, ctx),
				make: async ({ repository, project, type, issues }, ctx) => {
					const template = await templateAt(project, type);
					const whole = await answered(
						issuesBy(
							repository,
							issues.map(({ number }) => number),
						),
					);
					const drafts = whole.map(
						(issue, at): Draft => ({
							id: issues[at]!.id,
							repository,
							issue: { number: issue.number, title: issue.title, url: issue.url },
							...{ template, project, type, sprint: "", version: 1 },
							fields: firstFields(begunOf(issue), type, template),
							state: { kind: "open", note: null },
							tried: null,
							by,
							at: Date.now() as EpochMs,
						}),
					);
					return store.add({ drafts }, ctx);
				},
				retarget: async ({ id, version, project, type }, ctx) => {
					const draft = await store.draft({ id }, ctx);
					const template = await templateAt(project, type);
					return store.retarget(
						{
							id,
							version,
							project,
							type,
							// A sprint belongs to its project.
							sprint: project === draft.project ? draft.sprint : "",
							template,
							fields: withText(draft, type, template),
						},
						ctx,
					);
				},
				edit: ({ id, version, ids, ...field }, ctx) =>
					store.edit({ id, version, field: { ...field, write: "", ...(ids === undefined ? {} : { ids }) } }, ctx),
				drop: (seen, ctx) => store.drop(seen, ctx),
				write: async ({ id, version }, ctx) => {
					const { repository, issue } = await store.draft({ id }, ctx);
					const whole = await answered(issueIn(repository, issue.number));
					const attempt = randomUUID();
					const draft = await store.write({ id, version, attempt }, ctx);
					running.add(id);
					// The page follows the state of the draft: an agent takes longer than a call should.
					void writers
						.write(runtime.value, principal, draft, whole)
						.then((texts) => texts.map((one) => ({ ...one, text: aboveIssue(draft, one) })))
						.then(
							(texts) => ({ id, attempt, texts, note: null }),
							(error: unknown) => {
								const failure = error instanceof Failure ? error : new Failure("answer");
								return { id, attempt, texts: [], note: { why: failure.why, detail: failure.detail } };
							},
						)
						.then((written) => root(async (ctx) => (await ctx.get(Store, {})).written(written, ctx)))
						.finally(() => running.delete(id));
					return null;
				},
				submit: async (seen) => {
					const sprint = await answered(root((ctx) => submit(desk, seen, by, ctx)));
					return { sprint, link: await linkMade(seen.id) };
				},
				look: async ({ id }) => {
					const sprint = await answered(root((ctx) => look(id, by, ctx)));
					return { sprint, link: await linkMade(id) };
				},
				plan: async ({ of, project, type }) => {
					const [{ begun }, aim] = await Promise.all([
						topicOf(of),
						atJira((jira, ctx) => aimAt(jira, project, type, ctx)),
					]);
					const [title, text] = firstFields(begun, type, templateOf(aim)).map(({ values }) => values[0] ?? "");
					return { title: title!, text: text!, aim };
				},
				ticket: async ({ site, id, of, project, type, sprint, fields, move, comment, answers }) => {
					const { repository, issue, work, isFinished } = await topicOf(of);
					const draft: Draft = {
						...{ id, repository, issue, project, type, sprint, by },
						...(work === undefined ? {} : { work }),
						fields: fields.map((field) => ({ ...field, write: "" })),
						...{ template: "", version: 1, state: { kind: "open", note: null }, tried: null },
						at: Date.now() as EpochMs,
					};
					const { state, sprint: left } = await answered(root((ctx) => sendOnce(desk, site, draft, by, ctx)));
					if (state.kind === "unknown") return { kind: "unknown" };
					if (state.kind !== "done")
						return { kind: "refused", note: noteIn(state) ?? { why: "not-now", detail: "" } };
					const its = await ticketed(ownerOfDraft(draft), site, state.key);
					// Somebody linked another ticket meanwhile.
					if (its === undefined) return { kind: "refused", note: { why: "linked", detail: state.key } };
					// The last look can find the ticket in the project of an earlier press: these answers are not for that one.
					const own = state.key.startsWith(`${project}-`) ? answers : [];
					// Only the ticket of a finished issue moves.
					const wanted = { move: move && isFinished, link: true, comment, answers: own };
					return { kind: "made", ticket: state.key, sprint: left, steps: await stepsAt(site, its, wanted) };
				},
				steps: async ({ site, of, ticket, ...wanted }) => {
					const its = await ticketed(of, site, ticket);
					if (its === undefined) throw refusal("changed");
					return stepsAt(site, its, wanted);
				},
				tell: async ({ site, issue, ticket, where }, ctx) => {
					const pair = await store.link({ issue }, ctx);
					if (pair === null || pair.ticket !== ticket) throw refusal("changed");
					if (where === "tracker") {
						// It needs no Jira.
						await answered(say(pair, ticketLine(pair)));
						return null;
					}
					const its = { site: siteOf(pair), ticket, pairs: [pair] };
					const note = noteIn((await stepsAt(site, its, ONLY_LINK)).link);
					if (note !== null) throw refusal(note.why, note.detail);
					return null;
				},
			};
		},
		{ admit: admitOwner },
	);
});

const DAY_MS = 24 * 60 * 60_000;

/** The name of a list in `issuesOf`; `null` days: the open issues. */
const listName = (repository: string, days: number | null) => `${repository} ${days ?? "open"}`;

const ONLY_LINK: Wanted = { move: false, link: true, comment: false, answers: [] };

/** What went wrong, `null` for nothing. */
const noteIn = (state: Step | Draft["state"]) => ("note" in state ? state.note : null);

/** `issue` without its text. */
const shownOf = ({ body: _body, labels, keys, ...issue }: WholeIssue) => ({
	...issue,
	labels: [...labels],
	keys: [...keys],
});

const templateOf = (aim: Aim) => (aim.kind === "form" ? (aim.form.template?.text ?? "") : "");

/** The fields of `draft` with the text of its new type, unless somebody wrote in the one that it began with. */
function withText({ fields, template: before, work }: Draft, type: string, template: string): DraftField[] {
	return fields.map((field) => {
		if (!isDescription(field)) return field;
		const { text, fromIssue } = partsOf(field.values[0] ?? "");
		// A draft of before has no part of its own for the issue: it keeps the order that its template gave.
		if (text !== "" && fromIssue === "") return field;
		// An agent writes from the issue, and a workstream has none.
		const write = work === undefined ? orderOf(type, template) : "";
		if (text !== "" && text !== before.trim()) return { ...field, write };
		const whole = joined(template, fromIssue);
		return { ...field, write, values: whole === "" ? [] : [whole] };
	});
}

/** What an agent wrote for a field of `draft`: in the text of the ticket the part with the issue stays below it. */
function aboveIssue({ fields }: Draft, { field, text }: { readonly field: string; readonly text: string }): string {
	const before = fields.find((one) => one.field === field);
	if (before === undefined || !isDescription(before)) return text;
	const whole = joined(text, partsOf(before.values[0] ?? "").fromIssue);
	if (whole.length > VALUE_MAX) throw new Failure("answer", before.label);
	return whole;
}
