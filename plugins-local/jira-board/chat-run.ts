// The questions of the chat that are at work on this server, one for each person and board. A question goes on when its
// page is closed: its answer waits in the store.

import {
	BACKGROUND_CONTEXT,
	type Context,
	type EpochMs,
	type Host,
	type PersonId,
	type PiRoamPrincipal,
	type Reference,
	reportError,
	sessionOf,
	type WorkspaceId,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { sightOf } from "./board-table.ts";
import { answerTo } from "./chat.ts";
import { agentIn, archiveChatSession, makeChatSession, stopChatSession } from "./chat-session.ts";
import { ChatStore } from "./chat-store.ts";
import { Failure } from "./failure.ts";
import { type JiraNow, signalOf } from "./jira-now.ts";
import type { Board } from "./own.ts";
import { type ChatModel, type Question, TICKETS_MAX, type View } from "./own-chat.ts";
import { isSessionAlive, textForModel } from "./session.ts";
import type { IsTicked } from "./ticked.ts";

/** After this time a question begins a new session. */
const SESSION_MS = 60 * 60_000;

/** What a person asks on a board, with the board as it is now. */
export type Ask = {
	readonly who: { readonly board: string; readonly person: PersonId };
	readonly principal: PiRoamPrincipal;
	readonly id: string;
	readonly text: string;
	readonly open: string | null;
	readonly shown: readonly string[];
	readonly view: View;
	readonly today: string;
	readonly now: Board;
	readonly jira: JiraNow;
	/** The Jira with its ticked projects, as `place` of the store has it: of the question, and at the moment of the call. */
	readonly place: string;
	readonly placeNow: () => string;
	/** Whether a ticket stands in a ticked project, at the moment of the call. */
	readonly isTicked: IsTicked;
	/** The model that answers now. */
	readonly model: (ctx: Context) => Promise<ChatModel>;
};

type Run = { readonly id: string; readonly end: AbortController; session?: WorkspaceId };
type Who = Ask["who"];
type RootHost = Pick<Host<PiRoamPrincipal>, "root">;
type State = Question["state"];

const keyOf = ({ board, person }: Who) => `${board} ${person}`;

/** The questions at work. */
export class ChatRuns {
	readonly #running = new Map<string, Run>();
	/** The lines of the board that each session has. Without an entry it gets the whole table. */
	readonly #lines = new Map<WorkspaceId, ReadonlyMap<string, string>>();
	/** The sessions that did not answer: none gets a second question. */
	readonly #spent = new Set<WorkspaceId>();

	/** Whether `question` is at work here. */
	has(who: Who, id: string): boolean {
		return this.#running.get(keyOf(who))?.id === id;
	}

	/** Begins with a question, and keeps its answer. `false`: another one of the person is at work on this board. */
	async start(host: RootHost, ask: Ask, ctx: Context): Promise<boolean> {
		const { who, id, text, place } = ask;
		const key = keyOf(who);
		if (this.#running.has(key)) return false;
		const run: Run = { id, end: new AbortController() };
		this.#running.set(key, run);
		const keep = <T>(call: (store: Reference<typeof ChatStore>, root: Context) => Promise<T>, during: Context) =>
			host.root(async (root) => call(await root.get(ChatStore, {}), root), during);
		try {
			await keep(async (store, root) => {
				const last = await store.get(who, root);
				const { model = "", session } = last ?? {};
				// Its session holds tickets of other projects: as old as this it gets no more questions.
				const at = last?.place === place ? last.at : (0 as EpochMs);
				const question = JSON.stringify({ id, text, state: { kind: "working" } } satisfies Question);
				const row = { ...who, place, model, at, question, isClosed: false };
				await store.put(session === undefined ? row : { ...row, session }, root);
			}, ctx);
		} catch (error) {
			this.#running.delete(key);
			throw error;
		}
		// From here on without the page.
		void this.#answer(host, run, ask)
			.catch((error): State => {
				if (error instanceof Failure) return { kind: "failed", why: "unread" };
				if (!run.end.signal.aborted)
					reportError("jira-board: a question of the chat failed", error, BACKGROUND_CONTEXT);
				return { kind: "failed", why: "session" };
			})
			.then((ended) => {
				const state: State = run.end.signal.aborted ? { kind: "stopped" } : ended;
				return keep((store, root) => store.change({ who, id, to: { id, text, state } }, root), BACKGROUND_CONTEXT);
			})
			.catch((error) => reportError("jira-board: an answer of the chat was not kept", error, BACKGROUND_CONTEXT))
			.finally(() => this.#running.delete(key));
		return true;
	}

	/** Ends the question `id`. */
	async stop(host: RootHost, who: Who, id: string): Promise<void> {
		const run = this.#running.get(keyOf(who));
		if (run?.id !== id) return;
		run.end.abort();
		if (run.session === undefined) return;
		this.#lines.delete(run.session);
		await stopChatSession(host, sessionOf(run.session));
	}

	async #answer(host: RootHost, run: Run, ask: Ask): Promise<State> {
		const { text, open, view, today, now, jira } = ask;
		const ctx = withAbortSignal(run.end.signal, BACKGROUND_CONTEXT);
		const model = await ask.model(ctx);
		if (model.kind !== "model") return { kind: "failed", why: "no-model" };
		const session = await this.#sessionFor(host, ask, model.choice);
		run.session = session;
		const reads = jira.interactions.question();
		try {
			const { state, lines } = await host.root(async (root) => {
				const asked = {
					...{ text, open, view, today, now: Date.now() },
					sight: sightOf(now, alongOf(now, ask.shown, open)),
					before: this.#lines.get(session),
					textsOf: async (keys: readonly string[]) =>
						Object.fromEntries(
							await Promise.all(
								keys.map(async (key) => {
									const details = await reads.read((source) => source.details(now, key, [], signalOf(ctx)));
									// It can stand in another project by now, and its key of before still opens it.
									if (!ask.isTicked(details.ticket.key)) throw new Failure("not-ticked");
									return [key, textForModel(details)] as const;
								}),
							),
						),
				};
				const look = () => {
					// A project can have lost its tick since the board was read, or since the message before.
					if (ask.placeNow() !== ask.place) throw new Failure("not-ticked");
				};
				return answerTo(asked, agentIn(session, root, look));
			}, ctx);
			if (state.kind === "done") this.#lines.set(session, lines);
			else this.#spent.add(session);
			return state;
		} finally {
			reads.ended();
		}
	}

	/** The session for a question: that of the last one, or a new one in its place. */
	async #sessionFor(
		host: RootHost,
		{ who, principal, now }: Ask,
		choice: Extract<ChatModel, { kind: "model" }>["choice"],
	): Promise<WorkspaceId> {
		const model = `${choice.provider} ${choice.model} ${choice.thinking}`;
		return host.root(async (root) => {
			const store = await root.get(ChatStore, {});
			const row = await store.get(who, root);
			if (row === null) throw new Error("jira-board: the question is gone");
			const old = row.session;
			const isSame = row.model === model && Date.now() - row.at < SESSION_MS;
			const isGood = old !== undefined && isSame && !this.#spent.has(old) && (await isSessionAlive(host, old, root));
			const session = isGood
				? old
				: await makeChatSession(host, principal, `Jira chat: ${now.name}`, choice, "chat");
			const at = Date.now() as EpochMs;
			await store.put({ ...row, model, session, at }, root);
			if (old !== undefined && !isGood) {
				this.#lines.delete(old);
				this.#spent.delete(old);
				await archiveChatSession(host, old).catch((error) =>
					reportError("jira-board: an old session of the chat stays", error, root),
				);
			}
			return session;
		}, BACKGROUND_CONTEXT);
	}
}

/** The tickets that go along with a question: all, or on a large board those that it shows, and the open one. */
function alongOf({ tickets }: Board, shown: readonly string[], open: string | null): Board["tickets"] {
	if (tickets.length <= TICKETS_MAX) return tickets;
	const first = new Set(shown.slice(0, TICKETS_MAX));
	return tickets.filter(({ key }) => first.has(key) || key === open);
}
