// The server side: the Jira of the configuration, one desk for each open board, and the details of the open tickets.
// All of it is for owners only.

import {
	type Context,
	defineFacet,
	type EpochMs,
	type FacetHost,
	type PiRoamPrincipal,
	type Static,
} from "@earendil-works/pi-roam/v1";
import { admitOwner, ConfigFiles, configFile, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { serveArchitectures } from "./architecture-server.ts";
import { serveChat } from "./chat-server.ts";
import { JiraBoardFile, placeOf, type Settings, settingsOf, setupNow } from "./config.ts";
import { Desk } from "./desk.ts";
import { Failure } from "./failure.ts";
import { completed, formOf } from "./fields.ts";
import { serveFirstPrompt } from "./first-prompt-server.ts";
import { SYSTEM } from "./hand-over.ts";
import { serveInteractionStore } from "./interaction-store.ts";
import { type JiraNow, oneJira, signalOf } from "./jira-now.ts";
import { serveJira } from "./jira-server.ts";
import {
	type BoardList,
	type BoardNow,
	Boards,
	type FormNow,
	OneBoard,
	OneForm,
	OneTicket,
	type Outcome,
	type TicketNow,
	type Trouble,
} from "./own.ts";
import { ProjectStore, projectsAt, serveProjectStore, tickedAt } from "./project-store.ts";
import { type DetailsRead, Reader } from "./reader.ts";
import { refusal } from "./refusal.ts";
import { serveRewrite } from "./rewrite-server.ts";
import { serveSavings } from "./savings-server.ts";
import { liveSessionOf, startSession, ticketText } from "./session.ts";
import { SessionStore, serveSessionStore } from "./session-store.ts";
import { serveSettings } from "./settings-server.ts";
import type { TypeFields } from "./source.ts";
import { serveTemplateStore, TemplateStore } from "./templates.ts";
import { detailsFor, tickedKeys } from "./ticked.ts";
import { whileSame } from "./while-same.ts";

export default defineFacet((host: FacetHost<PiRoamPrincipal>, facet) => {
	facet.contribute(ConfigFiles, [JiraBoardFile]);
	serveSessionStore(host);
	serveProjectStore(host);
	serveTemplateStore(host);
	serveInteractionStore(host);
	const jiraOf = oneJira();
	serveJira(host, jiraOf);
	serveSettings(host, jiraOf);
	serveSavings(host);
	serveChat(host, jiraOf);
	serveRewrite(host, jiraOf);
	serveFirstPrompt(host, jiraOf);
	serveArchitectures(host, jiraOf);

	host.serve(Reader, ({ board }, self) => {
		const now = self.writable<BoardNow>({ kind: "reading" });
		const file = self.follow(configFile(self, JiraBoardFile).attach);
		const settings = self.derive([file], ([state]) => settingsOf(state));
		const runtime = self.registry(ServerRuntime);
		const { projects } = self.get(ProjectStore, {});
		const { templates } = self.get(TemplateStore, {});
		const ticked = self.derive([settings, projects], ([set, stored]) => tickedAt(stored, placeOf(set)));
		const outside = self.writable<Readonly<Record<string, number>>>({});
		let desk: Desk | undefined;
		let jira: JiraNow | undefined;
		self.on(ticked, () => desk?.settingsChanged());
		self.onLive((ctx) =>
			whileSame(settings, ctx, async (set, during) => {
				const its = jiraOf(set, runtime.value.host);
				jira = its;
				// A read after a write can end when the file names another Jira already.
				const publish = (next: BoardNow) => {
					if (jira === its) now.set(next);
				};
				desk = its && new Desk(its.interactions, board, publish, () => tickedAt(projects.value, its.place));
				now.set(
					desk === undefined
						? { kind: "failed", trouble: NO_JIRA, at: Date.now() as EpochMs }
						: { kind: "reading" },
				);
				await desk?.follow(during);
			}),
		);
		const the = () => {
			if (desk === undefined || jira === undefined) throw new Failure("not-sent");
			return { desk, interactions: jira.interactions, place: jira.place };
		};
		const wrote = (key: string) => {
			const state = now.value;
			if (state.kind === "board" && !state.board.tickets.some((ticket) => ticket.key === key))
				outside.set({ ...outside.value, [key]: Date.now() });
		};
		/** The tickets of the writes that Jira has not answered yet. */
		const onTheirWay = new Set<{ readonly key: string }>();
		const written = async (key: string, write: () => Promise<Outcome>) => {
			const one = { key };
			onTheirWay.add(one);
			const outcome = await outcomeOf(write).finally(() => onTheirWay.delete(one));
			wrote(key);
			return outcome;
		};
		return {
			now: self.derive([now], ([one]) => one),
			outside: self.derive([outside], ([one]) => one),
			choices: self.derive([ticked], ([rows]) => rows.map(({ id, revision }) => `${id}:${revision}`).join(" ")),
			again: async () => desk?.again() ?? false,
			move: ({ site, move }) => written(move.key, () => the().desk.move(site, move)),
			edit: ({ site, key, edit }) => written(key, () => the().desk.edit(site, key, edit)),
			comment: ({ site, key, text, audience = "team" }) =>
				written(key, () => the().desk.comment(site, key, text, audience)),
			isWriting: async (key) => [...onTheirWay].some((one) => one.key === key),
			wrote: async (key) => {
				wrote(key);
				return null;
			},
			create: (fresh, ctx) =>
				outcomeOf(async () => {
					const { desk, interactions } = the();
					return desk.create(fresh, async (given, { id, choices }) => {
						const types = await interactions.uncounted((source) => source.types(id, signalOf(ctx)));
						const form = formOf(types, given.type, choices, templates.value);
						if (form === undefined) throw new Failure("gone");
						// The text goes as the page showed it, which took the hints out by itself.
						return completed(given, form);
					});
				}),
			people: async (text, ctx) => {
				try {
					const { desk, interactions } = the();
					const people = await interactions.read("person", board, (source) =>
						source.people(desk.board, text, signalOf(ctx)),
					);
					return [...people];
				} catch (error) {
					throw error instanceof Failure ? refusal(error.trouble) : error;
				}
			},
			details: async (key, ctx) => {
				try {
					// Taken before the read: the settings can name another Jira when it ends.
					const { interactions, desk, place } = the();
					const { board } = desk;
					const details = await interactions.read("ticket", key, async (source) => {
						const details = await source.details(board, key, desk.openFields, signalOf(ctx));
						// Jira answers to the key of before too: what counts is the project where the ticket is now.
						const { isTicked } = desk;
						if (!isTicked(details.ticket.key)) throw new Failure("not-ticked");
						return detailsFor(details, isTicked);
					});
					return { kind: "details", place, home: board.project, details };
				} catch (error) {
					if (!(error instanceof Failure)) throw error;
					return { kind: "failed", trouble: error.trouble };
				}
			},
			seen: async ({ kind, id, by }) => {
				jira?.interactions.seen(kind, id, by);
				return null;
			},
		};
	});

	host.serve(
		Boards,
		(_params, _principal, _admitted, self) => {
			/** `of`: the settings that it was read for. */
			const list = self.writable<{ readonly of: Settings | "unreadable" | undefined; readonly now: BoardList }>({
				of: undefined,
				now: { kind: "reading" },
			});
			const file = self.follow(configFile(self, JiraBoardFile).attach);
			const settings = self.derive([file], ([state]) => settingsOf(state));
			const runtime = self.registry(ServerRuntime);
			const { projects } = self.get(ProjectStore, {});
			let begun = 0;
			let shown = 0;
			const read = async (set: Settings | "unreadable", ctx: Context) => {
				const turn = ++begun;
				const jira = jiraOf(set, runtime.value.host);
				if (jira === undefined) return;
				const next = await (async (): Promise<BoardList> => {
					// The table takes over the keys that Jira has now: the boards are found in it by the key of their project.
					const [boards] = await Promise.all([
						jira.interactions.uncounted((source) => source.boards(signalOf(ctx))),
						jira.projects(false),
					]);
					return { kind: "list", boards: [...boards], first: null };
				})().catch((error): BoardList => {
					if (!(error instanceof Failure)) throw error;
					return { kind: "failed", trouble: error.trouble };
				});
				// A slow answer for the settings of before, or to a read of before, does not count any more.
				if (settings.value !== set || turn < shown) return;
				shown = turn;
				list.set({ of: set, now: next });
			};
			self.onLive((ctx) => whileSame(settings, ctx, read));
			return {
				setup: self.derive([file], ([state]) => setupNow(state)),
				list: self.derive([list, settings, projects], ([{ of, now: one }, set, stored]): BoardList => {
					if (of !== set) return { kind: "reading" };
					if (one.kind !== "list") return one;
					const its = tickedAt(stored, placeOf(set));
					const boards = one.boards.filter(({ project }) => its.some(({ key }) => key === project.key));
					const named = set === "unreadable" ? undefined : boards.find(({ id }) => id === set.board);
					return { kind: "list", boards, first: (named ?? boards[0])?.id ?? null };
				}),
				again: async (ctx) => {
					await read(settings.value, ctx);
					return null;
				},
			};
		},
		{ admit: admitOwner },
	);

	host.serve(
		OneBoard,
		({ board }, _principal, _admitted, self) => {
			const reader = self.get(Reader, { board });
			return {
				now: reader.now,
				again: (ctx) => reader.again(ctx),
				seen: ({ what }, ctx) => reader.seen({ kind: what, id: board, by: "page" }, ctx),
				move: (move, ctx) => reader.move(move, ctx),
				edit: (edit, ctx) => reader.edit(edit, ctx),
				comment: (comment, ctx) => reader.comment(comment, ctx),
				create: (fresh, ctx) => reader.create(fresh, ctx),
				people: ({ text }, ctx) => reader.people(text, ctx),
			};
		},
		{ admit: admitOwner },
	);

	host.serve(
		OneForm,
		({ board, type }, _principal, _admitted, self) => {
			const reader = self.get(Reader, { board });
			const file = self.follow(configFile(self, JiraBoardFile).attach);
			const settings = self.derive([file], ([state]) => settingsOf(state));
			const runtime = self.registry(ServerRuntime);
			const { projects } = self.get(ProjectStore, {});
			const { templates } = self.get(TemplateStore, {});
			/** What Jira has for new tickets of `project`, a text of `project` below. */
			const read = self.writable<
				| { readonly kind: "reading" }
				| { readonly kind: "failed"; readonly trouble: Trouble }
				| { readonly kind: "types"; readonly project: string; readonly types: readonly TypeFields[] }
			>({ kind: "reading" });
			const project = self.derive([reader.now], ([now]) =>
				now.kind === "board" ? nameOf(now.board.project) : null,
			);
			const readTypes = async (name: string | null, ctx: Context) => {
				const jira = jiraOf(settings.value, runtime.value.host);
				const now = reader.now.value;
				if (name === null || now.kind !== "board" || jira?.site !== now.board.project.site) return;
				// An answer counts only while the board is still one of this project.
				const isLate = () => ctx.abortSignal?.aborted || project.value !== name;
				try {
					const types = await jira.interactions.read("form", board, (source) =>
						source.types(now.board.project.id, signalOf(ctx)),
					);
					if (!isLate()) read.set({ kind: "types", project: name, types });
				} catch (error) {
					if (!(error instanceof Failure)) throw error;
					if (!isLate()) read.set({ kind: "failed", trouble: error.trouble });
				}
			};
			self.onLive((ctx) => whileSame(project, ctx, readTypes));
			return {
				now: self.derive(
					[reader.now, read, projects, templates, settings],
					([now, one, stored, texts, set]): FormNow => {
						if (now.kind !== "board")
							return now.kind === "failed" ? { kind: "failed", trouble: now.trouble } : now;
						const { site, id } = now.board.project;
						if (one.kind !== "types") return one;
						const row = projectsAt(stored, placeOf(set)).find((other) => other.id === id);
						if (one.project !== nameOf(now.board.project) || row === undefined) return { kind: "reading" };
						const form = formOf(one.types, type, row.choices, texts);
						if (form === undefined) return { kind: "failed", trouble: new Failure("gone").trouble };
						return { kind: "form", project: { site, id }, form };
					},
				),
				again: async (ctx) => {
					await readTypes(project.value, ctx);
					return null;
				},
				seen: (ctx) => reader.seen({ kind: "form", id: board, by: "page" }, ctx),
			};
		},
		{ admit: admitOwner },
	);

	host.serve(
		OneTicket,
		({ board, key }, _principal, _admitted, self) => {
			const reader = self.get(Reader, { board });
			const store = self.get(SessionStore, {});
			const runtime = self.registry(ServerRuntime);
			const { projects } = self.get(ProjectStore, {});
			const now = self.writable<TicketNow>({ kind: "reading" });
			/** Where the shown details come from. */
			let from: Pick<Extract<Static<typeof DetailsRead>, { kind: "details" }>, "place" | "home"> | undefined;
			let begun = 0;
			let shown = 0;
			const read = async (ctx: Context) => {
				const turn = ++begun;
				// The answer to a read of before, maybe of another Jira, must not take the place of a later one.
				const isLate = () => ctx.abortSignal?.aborted || turn < shown;
				const read = await reader.details(key, ctx);
				if (isLate()) return false;
				const last = now.value;
				if (read.kind === "details") {
					const { site } = read.home;
					const target = { host: runtime.value.host, store, site };
					// A ticket that moved has another key now, and `startSession` files its session under that one.
					const session = await liveSessionOf(target, read.details.ticket.key, ctx);
					if (isLate()) return false;
					from = read;
					now.set({
						kind: "ticket",
						site,
						details: { ...read.details, session },
						at: Date.now() as EpochMs,
						trouble: null,
					});
				} else if (last.kind !== "ticket" || from === undefined || read.trouble.why === "not-ticked") now.set(read);
				else {
					// The details of before stay, as far as the ticks of now let them out.
					const isTicked = tickedKeys(tickedAt(projects.value, from.place), from.home);
					const { details } = last;
					now.set(
						isTicked(details.ticket.key)
							? { ...last, details: detailsFor(details, isTicked), trouble: read.trouble }
							: { kind: "failed", trouble: new Failure("not-ticked").trouble },
					);
				}
				shown = turn;
				return read.kind === "details";
			};
			// The card changes with each write and with each change in Jira: then the details are read again.
			const card = self.derive(
				[reader.now, reader.outside, reader.choices, store.version, now],
				([one, outside, choices, version, last]) => {
					// Without the tick the details go too.
					if (one.kind === "failed" && one.trouble.why === "not-ticked") return "not-ticked";
					if (one.kind !== "board") return null;
					const its = last.kind === "ticket" ? last.details.ticket.key : key;
					const updated = one.board.tickets.find((ticket) => ticket.key === its)?.updated ?? outside[its] ?? 0;
					return `${updated}:${one.board.project.site}:${choices}:${version}`;
				},
			);
			/** The details as they are now, for a press on the ticket of `site`: another Jira can have the same key. */
			const readFor = async (site: string, ctx: Context) => {
				const read = await reader.details(key, ctx);
				if (read.kind === "failed") throw refusal(read.trouble);
				if (read.home.site !== site) throw refusal({ why: "other-site", detail: "" });
				return read.details;
			};
			self.onLive((ctx) =>
				whileSame(card, ctx, async (stamp, during) => {
					if (stamp !== null) await read(during);
				}),
			);
			return {
				now: self.derive([now], ([one]) => one),
				again: (ctx) => read(ctx),
				seen: ({ by }, ctx) => reader.seen({ kind: "ticket", id: key, by }, ctx),
				start: async ({ site }, ctx) => {
					const details = await readFor(site, ctx);
					const { session, isNew } = await startSession({ host: runtime.value.host, store, site }, details, ctx);
					if (isNew) await reader.seen({ kind: "ticket", id: key, by: "agent" }, ctx);
					if (now.value.kind === "ticket" && now.value.site === site)
						now.set({ ...now.value, details: { ...now.value.details, session } });
					return { session };
				},
				source: async ({ site }, ctx) => {
					const details = await readFor(site, ctx);
					const { ticket, href } = details;
					return {
						system: SYSTEM,
						site,
						key: ticket.key,
						project: ticket.key.slice(0, ticket.key.lastIndexOf("-")),
						labels: ticket.labels,
						href,
						title: ticket.summary,
						updated: ticket.updated,
						text: ticketText(details),
					};
				},
			};
		},
		{ admit: admitOwner },
	);
});

/** The project as one text: two Jiras can have the same id. */
const nameOf = ({ site, id }: { readonly site: string; readonly id: string }) => `${site} ${id}`;

/** Without a usable configuration there is no Jira; the page shows the setup in place of the board. */
const NO_JIRA = { why: "no-key", detail: "" } as const;

/** What `write` answers; a failure that no source should throw is one that Jira never got. */
async function outcomeOf(write: () => Promise<Outcome>): Promise<Outcome> {
	try {
		return await write();
	} catch (error) {
		if (error instanceof Failure) return { kind: "refused", trouble: error.trouble };
		throw error;
	}
}
