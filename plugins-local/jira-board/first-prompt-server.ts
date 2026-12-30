// Serves the first prompt for a ticket, for owners only: the search on this computer, the questions to a model, and the
// press that puts the checked text into the ticket. Nothing but `put` writes to Jira.

import {
	BACKGROUND_CONTEXT,
	type Context,
	type FacetHost,
	invalid,
	type PiRoamPrincipal,
	reportError,
	uuidv7,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { admitOwner, configFile, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { Model } from "./chat-server.ts";
import { JiraBoardFile, settingsOf } from "./config.ts";
import { Failure } from "./failure.ts";
import { PROMPT_MAX, promptText, ticketFor } from "./first-prompt.ts";
import { partIn, placeInBlocks } from "./first-prompt-part.ts";
import { type AskModel, type From, without, writeFrom } from "./first-prompt-run.ts";
import { RepositoryStore, repositoryOf, serveRepositoryStore, type Which } from "./first-prompt-store.ts";
import type { JiraOf } from "./jira-now.ts";
import { messages } from "./messages.ts";
import type { Trouble } from "./own.ts";
import { FirstPrompt, type FirstPromptNow } from "./own-first-prompt.ts";
import type { CommentState } from "./own-prompts.ts";
import { isSamePlace, passagesFor } from "./passages-for.ts";
import { ProjectStore, tickedAt } from "./project-store.ts";
import { runPrompt } from "./prompt-run.ts";
import { Reader } from "./reader.ts";
import { refusal } from "./refusal.ts";
import { SOURCES } from "./sources.ts";
import { whileSame } from "./while-same.ts";

/** What the text on the page was written from. */
type Last = {
	readonly from: From;
	/** The model that the person chose for it. */
	readonly model: ModelChoice;
	/** The first prompt that the ticket had then: its day and its words. `null`: none. */
	readonly old: { readonly day: string; readonly words: string } | null;
};

/** The project where the ticket is now, by its place in the table of the repositories. */
type Home =
	| { readonly kind: "reading" }
	| { readonly kind: "failed"; readonly trouble: Trouble }
	| { readonly kind: "moved"; readonly key: string }
	| ({ readonly kind: "known" } & Which);

/** Serves `FirstPrompt` on `host`. */
export function serveFirstPrompt(host: FacetHost<PiRoamPrincipal>, jiraOf: JiraOf): void {
	serveRepositoryStore(host);
	host.serve(
		FirstPrompt,
		({ board, key }, principal, _admitted, self) => {
			const runtime = self.registry(ServerRuntime);
			const reader = self.get(Reader, { board });
			const model = self.get(Model, {});
			const store = self.get(RepositoryStore, {});
			const file = self.follow(configFile(self, JiraBoardFile).attach);
			const settings = self.derive([file], ([state]) => settingsOf(state));
			const { projects } = self.get(ProjectStore, {});
			const home = self.writable<Home>({ kind: "reading" });
			const now = self.writable<FirstPromptNow>({ kind: "idle" });
			let working: AbortController | undefined;
			let last: Last | undefined;

			/** Does `run` and shows how it ended. It ends with the call `ctx`, or with `stop`. */
			const work = async (ctx: Context, run: (during: Context) => Promise<FirstPromptNow>) => {
				if (working !== undefined) throw invalid("args", "jira-board: a first prompt is at work");
				// Another page can still show the form. What becomes of the comment stands in its text, so that one stays.
				if (now.value.kind === "written" && now.value.comment === "sending")
					throw invalid("args", "jira-board: a comment is on its way", {
						message: messages.message("promptOnItsWay"),
					});
				const stop = new AbortController();
				working = stop;
				const signal =
					ctx.abortSignal === undefined ? stop.signal : AbortSignal.any([stop.signal, ctx.abortSignal]);
				try {
					now.set(await run(withAbortSignal(signal, ctx)));
				} catch (error) {
					if (signal.aborted) now.set({ kind: "stopped" });
					else if (error instanceof Failure) now.set({ kind: "unread", trouble: error.trouble });
					else {
						reportError("jira-board: a first prompt failed", error, ctx);
						now.set({ kind: "failed", why: "broken" });
					}
				} finally {
					working = undefined;
				}
				return null;
			};
			const tell = (step: Omit<Extract<FirstPromptNow, { kind: "working" }>, "kind">) =>
				now.set({ kind: "working", ...step });
			const ask: AskModel = (choice, message, read, ctx) =>
				runPrompt(
					{
						...{
							host: runtime.value.host,
							principal,
							name: `First prompt: ${key}`,
							model: choice,
							message,
							read,
						},
						isTicked: () => {
							const its = home.value;
							return (
								its.kind === "known" && tickedAt(projects.value, its.place).some(({ id }) => id === its.project)
							);
						},
					},
					ctx,
				);

			/**
			 * The ticket as it is now, with its project: `/sharpen` takes a ticket of any project that is ticked. `undefined`:
			 * Jira gave it under another key. The page and its buttons name the one of before, so `where` says it.
			 */
			const detailsNow = async (ctx: Context) => {
				const read = await reader.details(key, ctx);
				if (read.kind === "failed") throw new Failure(read.trouble.why, read.trouble.detail);
				const { place, home: board, details } = read;
				const { ticket } = details;
				if (ticket.key !== key) {
					home.set({ kind: "moved", key: ticket.key });
					return undefined;
				}
				const its = key.slice(0, key.lastIndexOf("-"));
				const project =
					its === board.key ? board.id : tickedAt(projects.value, place).find((one) => one.key === its)?.id;
				if (project === undefined) throw new Failure("not-ticked");
				home.set({ kind: "known", place, project });
				return { site: board.site, details, repository: repositoryOf(store.rows.value, { place, project }) };
			};
			const siteNow = self.derive([reader.now], ([one]) => (one.kind === "board" ? one.board.project.site : null));
			self.onLive((ctx) =>
				whileSame(siteNow, ctx, async (site, during) => {
					if (site === null) return;
					await detailsNow(during).catch((error) => {
						if (!(error instanceof Failure)) throw error;
						home.set({ kind: "failed", trouble: error.trouble });
					});
				}),
			);

			/** What a first prompt for the ticket of `site` is written from. */
			const ticketOf = async (site: string, ctx: Context) => {
				const now = await detailsNow(ctx);
				if (now === undefined) return undefined;
				if (now.site !== site) throw new Failure("other-site");
				const { description } = now.details;
				const place = placeInBlocks(description);
				const words = partIn(description);
				return {
					repository: now.repository,
					ticket: ticketFor(now.details),
					old: place.kind === "there" && words !== null ? { day: place.day, words } : null,
				};
			};
			const written = async (next: Last, ctx: Context): Promise<FirstPromptNow> => {
				const end = await writeFrom(next.from, next.model, ask, tell, ctx);
				if (end.kind === "failed") return end;
				last = next;
				const text = promptText(end.value, today());
				const { searched } = next.from;
				const its = {
					prompt: end.value,
					text,
					fits: text.length <= PROMPT_MAX,
					searched,
					old: next.old?.day ?? null,
					comment: null,
				};
				return { kind: "written", id: uuidv7(), ...its };
			};

			return {
				sources: self.derive([], () => SOURCES.map(({ kind }) => kind)),
				where: self.derive([home, store.rows], ([one, rows]) =>
					one.kind === "known" ? { kind: "known", repository: repositoryOf(rows, one) } : one,
				),
				now: self.derive([now], ([one]) => one),
				choose: async ({ repository }, ctx) => {
					if (home.value.kind !== "known") throw refusal(new Failure("not-sent").trouble);
					const { place, project } = home.value;
					return store.choose({ place, project, repository }, ctx);
				},
				write: ({ site, repository, model: writer }, ctx) =>
					work(ctx, async (during) => {
						tell({ step: "words", words: [], searched: null });
						const read = await ticketOf(site, during);
						if (read === undefined) return { kind: "idle" };
						const { ticket, repository: chosen, old } = read;
						const its = { model: writer, old };
						// Another tab can have chosen one while the ticket loaded.
						if (!isSamePlace(chosen, repository)) return { kind: "failed", why: "other-repository" };
						if (repository === null)
							return written({ from: { ticket, passages: [], searched: null }, ...its }, during);
						const looking = { host: runtime.value.host, repository, light: model.read, ask, tell };
						const looked = await passagesFor(looking, ticket, during);
						return looked.kind === "failed" ? looked : written({ from: looked.from, ...its }, during);
					}),
				again: ({ id, without: ids }, ctx) => {
					const shown = now.value;
					if (shown.kind !== "written" || shown.id !== id || last === undefined)
						throw invalid("args", "jira-board: another first prompt shows");
					const { from, ...its } = last;
					const { facts, unconfirmed } = shown.prompt;
					const quotes = [...facts, ...unconfirmed]
						.filter((fact) => ids.includes(fact.id))
						.map(({ quote }) => quote);
					return work(ctx, (during) => written({ from: without(from, ids, quotes), ...its }, during));
				},
				stop: async () => {
					working?.abort();
					return null;
				},
				put: async ({ site, id, as, isAgain }) => {
					const shown = now.value;
					if (shown.kind !== "written" || shown.id !== id || last === undefined)
						throw invalid("args", "jira-board: another first prompt shows");
					const jira = jiraOf(settings.value, runtime.value.host);
					if (jira?.site !== site) return { kind: "refused", trouble: new Failure("other-site").trouble };
					if (as === "description" && !shown.fits) return { kind: "full" };
					const to =
						as === "comment" ? ({ kind: as } as const) : ({ kind: as, was: last.old?.words ?? null } as const);
					const before = isAgain ? "unknown" : null;
					/** Says how far the comment is, unless another text took the place of this one. */
					const mark = (comment: CommentState | null) => {
						const one = now.value;
						if (as === "comment" && one.kind === "written" && one.id === id) now.set({ ...one, comment });
					};
					if (as === "comment" && shown.comment !== before)
						throw invalid("args", "jira-board: sent before", { message: messages.message("promptSent") });
					// Before Jira is asked: no other page sends it too.
					mark("sending");
					let after: CommentState | null = "unknown";
					try {
						const outcome = await jira.interactions.write(
							as === "comment" ? "comment" : "change",
							"page",
							(source) => source.firstPrompt(key, { text: shown.text, to }),
						);
						// A refusal says nothing of a try before.
						after = outcome.kind === "done" || outcome.kind === "unknown" ? outcome.kind : before;
						return outcome;
					} catch (error) {
						if (!(error instanceof Failure)) throw error;
						after = before;
						return { kind: "refused", trouble: error.trouble };
					} finally {
						mark(after);
						// Also when the link of the page went: the ticket can have the text all the same.
						await reader.wrote(key, BACKGROUND_CONTEXT);
					}
				},
			};
		},
		{ admit: admitOwner },
	);
}

/** The day of this computer, as in `2026-12-30`. */
function today(): string {
	const now = new Date();
	return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
}
