// Serves the architectures, for owners only: it reads the ticked tickets, looks for what is known about them, asks the
// model, all in three minutes at most, and keeps the result. It goes on without the page until `stop`. Only `comment`
// writes to Jira.

import {
	BACKGROUND_CONTEXT,
	type Context,
	type FacetHost,
	type Host,
	invalid,
	type PiRoamPrincipal,
	reportError,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import type { Location } from "@earendil-works/pi-roam/v1/harness";
import { admitOwner, configFile, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { architecturePrompt, checkedArchitecture, sourcesOf } from "./architecture.ts";
import { type ArchitectureRow, ArchitectureStore, askedOf, serveArchitectureStore } from "./architecture-store.ts";
import { Model } from "./chat-server.ts";
import { JiraBoardFile, placeOf, settingsOf } from "./config.ts";
import { Failure } from "./failure.ts";
import type { AskModel } from "./first-prompt-run.ts";
import { RepositoryStore, repositoryOf } from "./first-prompt-store.ts";
import { type JiraNow, type JiraOf, signalOf } from "./jira-now.ts";
import { messages } from "./messages.ts";
import type { Board } from "./own.ts";
import { Architectures, type Asked, isOfOne } from "./own-architecture.ts";
import type { ChatModel } from "./own-chat.ts";
import type { CommentState } from "./own-prompts.ts";
import { isSamePlace, passagesFor } from "./passages-for.ts";
import { ProjectStore, tickedAt } from "./project-store.ts";
import { runPrompt } from "./prompt-run.ts";
import { Reader } from "./reader.ts";
import { refusal } from "./refusal.ts";
import type { Found } from "./search.ts";
import { textForModel } from "./session.ts";
import { type IsTicked, tickedKeys } from "./ticked.ts";

/** How long all of it may take. */
const MOST_MS = 3 * 60_000;

/** What one architecture is made from. */
type Order = {
	readonly principal: PiRoamPrincipal;
	readonly board: Board;
	readonly jira: JiraNow;
	/** The repository of the Jira project of the board, at the moment of the call. */
	readonly repository: () => Location | null;
	readonly light: (ctx: Context) => Promise<ChatModel>;
	/** Whether a ticket stands in a ticked project, at the moment of the call. */
	readonly isTicked: IsTicked;
	readonly asked: Omit<Asked, "state">;
};

type Work = { readonly id: string; readonly end: AbortController };

/** Serves `Architectures` on `host`. */
export function serveArchitectures(host: FacetHost<PiRoamPrincipal>, jiraOf: JiraOf): void {
	serveArchitectureStore(host);
	/** What is at work on this server: one for each person and board. */
	const working = new Map<string, Work>();
	/** The person and board of each comment that is on its way, by the id of the architecture and the key of the ticket. */
	const sending = new Map<string, string>();

	host.serve(
		Architectures,
		({ board }, principal, _admitted, self) => {
			if (principal.kind !== "person") throw invalid("args", "jira-board: an architecture is for a person");
			const who = { board, person: principal.person };
			const place = `${board} ${principal.person}`;
			const runtime = self.registry(ServerRuntime);
			const reader = self.get(Reader, { board });
			const store = self.get(ArchitectureStore, {});
			const { projects } = self.get(ProjectStore, {});
			const repositories = self.get(RepositoryStore, {});
			const model = self.get(Model, {});
			const file = self.follow(configFile(self, JiraBoardFile).attach);
			const settings = self.derive([file], ([state]) => settingsOf(state));
			const rows = self.liveQuery(store.rows.of, who, { first: 1 });
			/** What `row` keeps. What nobody works on any more, and a comment on its way, ended with the server. */
			const lastOf = (row: ArchitectureRow | undefined, its: string): Asked | null => {
				const last = row === undefined || row.place !== its ? null : askedOf(row);
				if (last?.state.kind === "done") {
					const comments = last.state.comments.map((one) =>
						one.state === "sending" && !sending.has(`${last.id} ${one.key}`)
							? { ...one, state: "unknown" as const }
							: one,
					);
					return { ...last, state: { ...last.state, comments } };
				}
				if (last?.state.kind !== "working" || working.get(place)?.id === last.id) return last;
				return { ...last, state: { kind: "failed", why: "ended" } };
			};
			return {
				// Without the tick of the project of one of its tickets nothing of it goes out: it has their words.
				last: self.derive([rows, settings, reader.now, projects], ([{ rows: all }, set, now, ticks]) => {
					const its = placeOf(set);
					if (now.kind !== "board" || its === undefined) return null;
					const last = lastOf(all[0], its);
					return last?.keys.every(tickedKeys(tickedAt(ticks, its), now.board.project)) ? last : null;
				}),
				repository: self.derive([repositories.rows, settings, reader.now], ([all, set, now]) =>
					now.kind === "board"
						? repositoryOf(all, { place: placeOf(set) ?? "", project: now.board.project.id })
						: null,
				),
				write: async ({ site, ...asked }, ctx) => {
					const { host } = runtime.value;
					const now = reader.now.value;
					const jira = jiraOf(settings.value, host);
					if (now.kind !== "board" || jira === undefined) throw refusal(new Failure("not-sent").trouble);
					const { project, tickets } = now.board;
					if (project.site !== site || jira.site !== site) throw refusal(new Failure("other-site").trouble);
					if (!asked.keys.every((key) => tickets.some((ticket) => ticket.key === key)))
						throw refusal(new Failure("gone").trouble);
					if (working.has(place))
						throw invalid("args", "jira-board: busy", { message: messages.message("archBusy") });
					// What becomes of a comment stands in its architecture, so that one stays until then.
					if ([...sending.values()].includes(place))
						throw invalid("args", "jira-board: a comment is on its way", {
							message: messages.message("promptOnItsWay"),
						});
					const work = { id: asked.id, end: new AbortController() };
					working.set(place, work);
					const keep = (state: Asked["state"], during: Context) =>
						host.root(async (root) => {
							const row = {
								...who,
								place: jira.place,
								asked: JSON.stringify({ ...asked, state } satisfies Asked),
							};
							await (await root.get(ArchitectureStore, {})).put(row, root);
						}, during);
					try {
						await keep({ kind: "working", step: "reads" }, ctx);
					} catch (error) {
						working.delete(place);
						throw error;
					}
					const order: Order = {
						...{ principal, board: now.board, jira, asked, light: model.read },
						repository: () => repositoryOf(repositories.rows.value, { place: jira.place, project: project.id }),
						isTicked: (key) => tickedKeys(tickedAt(projects.value, jira.place), project)(key),
					};
					// From here on without the page.
					void endOf(host, order, work.end.signal, (state) => keep(state, BACKGROUND_CONTEXT))
						.then((state) => {
							// Before it is kept: the page reads both, and an ended one must not count as at work.
							working.delete(place);
							return keep(state, BACKGROUND_CONTEXT);
						})
						.catch((error) => {
							working.delete(place);
							reportError("jira-board: an architecture was not kept", error, BACKGROUND_CONTEXT);
						});
					return null;
				},
				stop: async ({ id }) => {
					const work = working.get(place);
					if (work?.id === id) work.end.abort();
					return null;
				},
				comment: async ({ site, id, key, text, isAgain }) => {
					const name = `${id} ${key}`;
					const sentBefore = () =>
						invalid("args", "jira-board: sent before", { message: messages.message("promptSent") });
					if (sending.has(name)) throw sentBefore();
					// The next one takes the place of this one.
					if (working.has(place))
						throw invalid("args", "jira-board: busy", { message: messages.message("archBusy") });
					sending.set(name, place);
					const before = isAgain ? "unknown" : null;
					try {
						// Without the page: the ticket can have the comment also when its link went.
						return await runtime.value.host.root(async (root) => {
							const kept = await root.get(ArchitectureStore, {});
							const mark = (from: readonly (CommentState | null)[], to: CommentState | null) =>
								kept.mark({ who, id, key, from: [...from], to }, root);
							// Before Jira is asked: no other page sends it too. What was on its way when the server ended is not known.
							if (!(await mark(isAgain ? ["unknown", "sending"] : [null], "sending"))) throw sentBefore();
							let after: CommentState | null = "unknown";
							try {
								const outcome = await (await root.get(Reader, { board })).comment({ site, key, text }, root);
								// A refusal says nothing of a try before.
								after = outcome.kind === "done" || outcome.kind === "unknown" ? outcome.kind : before;
								return outcome;
							} finally {
								await mark(["sending"], after);
							}
						}, BACKGROUND_CONTEXT);
					} finally {
						sending.delete(name);
					}
				},
			};
		},
		{ admit: admitOwner },
	);
}

type RootHost = Pick<Host<PiRoamPrincipal>, "root">;

/** Does the work of `order`, and answers how it ended. */
async function endOf(
	host: RootHost,
	order: Order,
	stopped: AbortSignal,
	keep: (state: Asked["state"]) => Promise<void>,
): Promise<Asked["state"]> {
	const late = AbortSignal.timeout(MOST_MS);
	const ctx = withAbortSignal(AbortSignal.any([stopped, late]), BACKGROUND_CONTEXT);
	try {
		return await written(host, order, ctx, keep);
	} catch (error) {
		if (stopped.aborted) return { kind: "stopped" };
		if (late.aborted) return { kind: "failed", why: "late" };
		if (error instanceof Failure) return { kind: "failed", why: "unread" };
		reportError("jira-board: an architecture failed", error, BACKGROUND_CONTEXT);
		return { kind: "failed", why: "session" };
	}
}

async function written(
	host: RootHost,
	order: Order,
	ctx: Context,
	keep: (state: Asked["state"]) => Promise<void>,
): Promise<Asked["state"]> {
	const { principal, board, asked } = order;
	const isTicked = () => asked.keys.every(order.isTicked);
	const ask: AskModel = (model, message, read, during) =>
		runPrompt({ host, principal, name: `Jira architecture: ${board.name}`, model, message, read, isTicked }, during);
	const tickets = await textsOf(order, ctx);
	const { repository } = asked;
	// Another tab can have chosen another one meanwhile, and a repository is that of one project.
	const chosen = isOfOne(asked.keys, board.project.key) ? order.repository() : null;
	if (!isSamePlace(chosen, repository)) return { kind: "failed", why: "other-repository" };
	let passages: readonly Found[] = [];
	if (repository !== null) {
		await keep({ kind: "working", step: "searches" });
		const looking = { host, repository, light: order.light, ask, tell: () => {} };
		const looked = await passagesFor(looking, forWords([...tickets.values()]), ctx);
		if (looked.kind === "failed") return { kind: "failed", why: looked.why === "broken" ? "session" : looked.why };
		passages = looked.from.passages;
	}
	const sources = sourcesOf(tickets, passages, asked.without);
	await keep({ kind: "working", step: "writes" });
	const ended = await ask(asked.model, architecturePrompt(sources), (said) => checkedArchitecture(said, sources), ctx);
	return ended.kind === "done" ? { kind: "done", architecture: ended.value, comments: [] } : ended;
}

/** The most characters of all tickets together from which the light model takes the search words. */
const FOR_WORDS_MAX = 20_000;

/** The beginning of each ticket: there it says what it is about. */
const forWords = (texts: readonly string[]) =>
	texts.map((text) => text.slice(0, Math.floor(FOR_WORDS_MAX / texts.length))).join("\n\n");

/** The whole texts of the tickets, read now, without keys and email addresses. */
async function textsOf({ jira, board, isTicked, asked }: Order, ctx: Context): Promise<ReadonlyMap<string, string>> {
	const reads = jira.interactions.question();
	try {
		return new Map(
			await Promise.all(
				asked.keys.map(async (key) => {
					const details = await reads.read((source) => source.details(board, key, [], signalOf(ctx)));
					// It can stand in another project by now, and its key of before still opens it.
					if (!isTicked(details.ticket.key)) throw new Failure("not-ticked");
					// It moved: neither its repository nor its key is the one that the page showed.
					if (details.ticket.key !== key) throw new Failure("gone");
					return [key, textForModel(details)] as const;
				}),
			),
		);
	} finally {
		reads.ended();
	}
}
