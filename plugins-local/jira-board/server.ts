// The server side: the Jira of the configuration, one desk for each open board, and the details of the open tickets.
// All of it is for owners only.

import {
	arr,
	type Context,
	defineFacet,
	type EpochMs,
	type FacetHost,
	int,
	invalid,
	lit,
	map,
	method,
	obj,
	type PiRoamPrincipal,
	reportError,
	str,
	union,
	until,
	type Watchable,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { admitOwner, ConfigFiles, configFile, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { DONE_DAYS, JiraBoardFile, type Settings, settingsOf, setupOf } from "./config.ts";
import { DemoJira } from "./demo.ts";
import { Desk } from "./desk.ts";
import { Failure } from "./failure.ts";
import { SYSTEM } from "./hand-over.ts";
import { RestJira } from "./jira.ts";
import { messages } from "./messages.ts";
import {
	type BoardList,
	BoardNow,
	Boards,
	Details,
	Edit,
	Fresh,
	Key,
	Move,
	OneBoard,
	OneTicket,
	Outcome,
	Person,
	type TicketNow,
	Trouble,
} from "./own.ts";
import { jiraBoardPlugin } from "./plugin.ts";
import { liveSessionOf, startSession, ticketText } from "./session.ts";
import { SessionStore, serveSessionStore } from "./session-store.ts";
import type { Source } from "./source.ts";

/** The details of a ticket, or why there are none. */
const DetailsRead = union([
	obj({ kind: lit("details"), details: Details }),
	obj({ kind: lit("failed"), trouble: Trouble }),
]);

/** The desk of one board. Chord ends it with its last page, so nothing is read for a board that nobody looks at. */
const Reader = jiraBoardPlugin.local("reader", {
	version: 1,
	params: { board: str() },
	members: {
		now: BoardNow,
		/** When a ticket that is no card of the board was written here last, by its key: its details have no other sign. */
		outside: map(int()),
		again: method(),
		move: method(Move, Outcome),
		edit: method(obj({ key: Key, edit: Edit }), Outcome),
		comment: method(obj({ key: Key, text: str() }), Outcome),
		create: method(Fresh, Outcome),
		people: method(str(), arr(Person)),
		details: method(Key, DetailsRead),
	},
});

export default defineFacet((host: FacetHost<PiRoamPrincipal>, facet) => {
	facet.contribute(ConfigFiles, [JiraBoardFile]);
	serveSessionStore(host);

	/** One Jira for all objects: the demo keeps its tickets in it, and a real one its count of open requests. */
	let made: { readonly settings: Settings; readonly source: Source } | undefined;
	const sourceOf = (settings: Settings | "unreadable"): Source | undefined => {
		if (settings === "unreadable" || setupOf(settings).kind !== "ready" || settings.jira === undefined)
			return undefined;
		if (made?.settings === settings) return made.source;
		const { jira, project, doneDays = DONE_DAYS } = settings;
		const source = jira.way === "demo" ? new DemoJira() : new RestJira(jira, { project, doneDays });
		made = { settings, source };
		return source;
	};

	host.serve(Reader, ({ board }, self) => {
		const now = self.writable<BoardNow>({ kind: "reading" });
		const file = self.follow(configFile(self, JiraBoardFile).attach);
		const settings = self.derive([file], ([state]) => settingsOf(state));
		const outside = self.writable<Readonly<Record<string, number>>>({});
		let desk: Desk | undefined;
		let source: Source | undefined;
		self.onLive((ctx) =>
			whileSame(settings, ctx, async (set, during) => {
				source = sourceOf(set);
				desk = source === undefined ? undefined : new Desk(source, board, (next) => now.set(next));
				now.set(
					desk === undefined
						? { kind: "failed", trouble: NO_JIRA, at: Date.now() as EpochMs }
						: { kind: "reading" },
				);
				await desk?.follow(during);
			}),
		);
		const the = () => {
			if (desk === undefined || source === undefined) throw new Failure("not-sent");
			return { desk, source };
		};
		const written = async (key: string, write: () => Promise<Outcome>) => {
			const outcome = await outcomeOf(write);
			const state = now.value;
			if (state.kind === "board" && !state.board.tickets.some((ticket) => ticket.key === key))
				outside.set({ ...outside.value, [key]: Date.now() });
			return outcome;
		};
		return {
			now: self.derive([now], ([one]) => one),
			outside: self.derive([outside], ([one]) => one),
			again: async () => {
				desk?.again();
				return null;
			},
			move: (move) => written(move.key, () => the().desk.move(move)),
			edit: ({ key, edit }) => written(key, () => the().desk.edit(key, edit)),
			comment: ({ key, text }) => written(key, () => the().desk.comment(key, text)),
			create: (fresh) => outcomeOf(() => the().desk.create(fresh)),
			people: async (text, ctx) => {
				try {
					return [...(await the().source.people(the().desk.board, text, signalOf(ctx)))];
				} catch (error) {
					throw error instanceof Failure ? refusal(error.trouble) : error;
				}
			},
			details: async (key, ctx) => {
				try {
					return { kind: "details", details: await the().source.details(the().desk.board, key, signalOf(ctx)) };
				} catch (error) {
					if (!(error instanceof Failure)) throw error;
					return { kind: "failed", trouble: error.trouble };
				}
			},
		};
	});

	host.serve(
		Boards,
		(_params, _principal, _admitted, self) => {
			const list = self.writable<BoardList>({ kind: "reading" });
			const file = self.follow(configFile(self, JiraBoardFile).attach);
			const settings = self.derive([file], ([state]) => settingsOf(state));
			const read = async (set: Settings | "unreadable", ctx: Context) => {
				const source = sourceOf(set);
				if (source === undefined || set === "unreadable") return;
				try {
					const boards = [...(await source.boards(signalOf(ctx)))];
					const first = boards.find(({ id }) => id === set.board) ?? boards[0];
					list.set({ kind: "list", boards, first: first?.id ?? null });
				} catch (error) {
					if (!(error instanceof Failure)) throw error;
					list.set({ kind: "failed", trouble: error.trouble });
				}
			};
			self.onLive((ctx) => whileSame(settings, ctx, read));
			return {
				setup: self.derive([settings], ([set]) => setupOf(set)),
				list: self.derive([list], ([one]) => one),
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
		OneTicket,
		({ board, key }, _principal, _admitted, self) => {
			const reader = self.get(Reader, { board });
			const store = self.get(SessionStore, {});
			const runtime = self.registry(ServerRuntime);
			const file = self.follow(configFile(self, JiraBoardFile).attach);
			const settings = self.derive([file], ([state]) => settingsOf(state));
			const site = self.derive([settings], ([set]) => {
				const setup = setupOf(set);
				return setup.kind === "ready" ? setup.site : "";
			});
			const now = self.writable<TicketNow>({ kind: "reading" });
			const read = async (ctx: Context) => {
				const last = now.value.kind === "ticket" ? now.value : undefined;
				const read = await reader.details(key, ctx);
				if (ctx.abortSignal?.aborted) return;
				if (read.kind === "details") {
					const session = await liveSessionOf({ host: runtime.value.host, store, site: site.value }, key, ctx);
					if (ctx.abortSignal?.aborted) return;
					now.set({
						kind: "ticket",
						details: { ...read.details, session },
						at: Date.now() as EpochMs,
						trouble: null,
					});
				} else now.set(last === undefined ? read : { ...last, trouble: read.trouble });
			};
			// The card changes with each write and with each change in Jira: then the details are read again.
			const card = self.derive(
				[reader.now, reader.outside, site, store.version],
				([one, outside, siteKey, version]) =>
					one.kind === "board"
						? `${one.board.tickets.find((ticket) => ticket.key === key)?.updated ?? outside[key] ?? 0}:${siteKey}:${version}`
						: null,
			);
			self.onLive((ctx) =>
				whileSame(card, ctx, async (stamp, during) => {
					if (stamp !== null) await read(during);
				}),
			);
			return {
				now: self.derive([now], ([one]) => one),
				again: async (ctx) => {
					await read(ctx);
					return null;
				},
				start: async (ctx) => {
					const read = await reader.details(key, ctx);
					if (read.kind === "failed") throw refusal(read.trouble);
					const session = await startSession(
						{ host: runtime.value.host, store, site: site.value },
						read.details,
						ctx,
					);
					if (now.value.kind === "ticket") now.set({ ...now.value, details: { ...now.value.details, session } });
					return { session };
				},
				source: async (ctx) => {
					const read = await reader.details(key, ctx);
					if (read.kind === "failed") throw refusal(read.trouble);
					const { ticket, href } = read.details;
					return {
						system: SYSTEM,
						site: site.value,
						key: ticket.key,
						project: ticket.key.slice(0, ticket.key.lastIndexOf("-")),
						labels: ticket.labels,
						href,
						title: ticket.summary,
						updated: ticket.updated,
						text: ticketText(read.details),
					};
				},
			};
		},
		{ admit: admitOwner },
	);
});

/** Without a usable configuration there is no Jira; the page shows the setup in place of the board. */
const NO_JIRA = { why: "no-key", detail: "" } as const;

/** A failure as the refusal that the page shows. */
const refusal = ({ why, detail }: Trouble) =>
	invalid("args", `jira-board: ${why}`, { message: messages.message("trouble", why, detail) });

const signalOf = (ctx: Context) => ctx.abortSignal ?? AbortSignal.timeout(60_000);

/** What `write` answers; a failure that no source should throw is one that Jira never got. */
async function outcomeOf(write: () => Promise<Outcome>): Promise<Outcome> {
	try {
		return await write();
	} catch (error) {
		if (error instanceof Failure) return { kind: "refused", trouble: error.trouble };
		throw error;
	}
}

/** Runs `run` for the value of `of`, and again for each new one once the run before has ended, until `ctx` ends. */
async function whileSame<T>(
	of: Watchable<T>,
	ctx: Context,
	run: (now: T, during: Context) => Promise<void>,
): Promise<void> {
	for (;;) {
		const now = of.value;
		const changed = new AbortController();
		const during = withAbortSignal(changed.signal, ctx);
		const running = run(now, during).catch((error) => {
			if (!during.abortSignal?.aborted) reportError("jira-board: a reader stopped", error, ctx);
		});
		try {
			await until(of, (next) => next !== now, ctx);
		} finally {
			changed.abort();
		}
		await running;
	}
}
