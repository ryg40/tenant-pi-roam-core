// What the page and the server say to each other about the chat under the board: a question, the parts of its answer,
// and what became of the changes that the answer proposes. No call here writes to Jira.

import {
	arr,
	bool,
	int,
	lit,
	method,
	nullable,
	obj,
	oneOf,
	opt,
	Server,
	Session,
	SessionId,
	type Static,
	str,
	union,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { messages } from "./messages.ts";
import { ColumnId, Description, FieldEdit, Id, Key, NumberId, Site, Title } from "./own.ts";
import { jiraBoardPlugin } from "./plugin.ts";

/** The most tickets that go along with a question. */
export const TICKETS_MAX = 300;

/** What the board shows: ids and keys, `""` for nobody and for no epic. */
const view = {
	query: str({ max: 500 }),
	people: arr(str()),
	epics: arr(str()),
	types: arr(str()),
	lanes: oneOf("none", "epic", "person"),
	/** Only these tickets; empty: all. */
	only: arr(str()),
	/** The columns that do not show. */
	hidden: arr(str()),
};

/** What the board shows. */
export const View = obj(view);

/** What the board shows. */
export type View = Static<typeof View>;

/** What an answer changes of the view. What is not there stays as it is. */
export const ViewChange = obj({
	query: opt(view.query),
	people: opt(view.people),
	epics: opt(view.epics),
	types: opt(view.types),
	lanes: opt(view.lanes),
	only: opt(view.only),
	hidden: opt(view.hidden),
});

/** What an answer changes of the view. */
export type ViewChange = Static<typeof ViewChange>;

/** One change of Jira that an answer proposes. The old values in it are those of the board, never those of the model. */
export const Change = union([
	/** `seen`: the status that the ticket had, as in `Move`. */
	obj({ kind: lit("move"), key: Key, column: ColumnId, seen: Id }),
	obj({ kind: lit("edit"), key: Key, edit: FieldEdit }),
	obj({ kind: lit("comment"), key: Key, text: str({ min: 1, max: 30_000 }) }),
	/** Fills in the form "New ticket". */
	obj({ kind: lit("new"), type: NumberId, title: Title, text: Description, epic: nullable(Key) }),
]);

/** One change of Jira that an answer proposes. */
export type Change = Static<typeof Change>;

/** `sent`: pressed, and nobody told yet how it ended. After a reload that means that nobody knows. */
export const ChangeState = oneOf("open", "sent", "done", "skipped");

/** How far a change is. */
export type ChangeState = Static<typeof ChangeState>;

/** One part of an answer, checked against the board. */
export const Part = union([
	obj({ kind: lit("text"), text: str() }),
	obj({ kind: lit("tickets"), keys: arr(Key) }),
	obj({ kind: lit("view"), view: ViewChange }),
	/**
	 * `was` and `now`: the values in words, for one that the board can't name any more. `revision` counts the changes of
	 * `state`: the same answer can be open on several pages.
	 */
	obj({ kind: lit("change"), change: Change, was: str(), now: str(), state: ChangeState, revision: int() }),
]);

/** One part of an answer. */
export type Part = Static<typeof Part>;

/** An answer. */
export const Answer = obj({
	parts: arr(Part),
	/** The proposals that the server left out, since the board has them already. */
	dropped: int(),
	/** Set: only some tickets of the board went along. */
	seen: nullable(obj({ some: int(), all: int() })),
});

/** An answer. */
export type Answer = Static<typeof Answer>;

/** Why there is no answer. */
export const ChatWhy = oneOf("no-model", "unguarded", "silent", "unfit", "unread", "ended", "session");

/** Why there is no answer. */
export type ChatWhy = Static<typeof ChatWhy>;

/** The id of a question: the page makes it. */
export const QuestionId = str({ min: 1, max: 64, pattern: "^[0-9a-f-]+$" });

/** The next state of the change at `part` of the answer to `id`, for a page that showed `revision`. */
export const Mark = obj({ id: QuestionId, part: int({ min: 0 }), state: ChangeState, revision: int() });

/** The next state of a change. */
export type Mark = Static<typeof Mark>;

/** The last question of a person on a board. */
export const Question = obj({
	id: QuestionId,
	text: str(),
	state: union([
		obj({ kind: lit("working") }),
		obj({ kind: lit("stopped") }),
		obj({ kind: lit("failed"), why: ChatWhy }),
		obj({ kind: lit("done"), answer: Answer }),
	]),
});

/** The last question of a person on a board. */
export type Question = Static<typeof Question>;

/** The model that answers. */
export const ChatModel = union([
	obj({ kind: lit("reading") }),
	/** No signed-in provider offers one. */
	obj({ kind: lit("none") }),
	obj({
		kind: lit("model"),
		choice: ModelChoice,
		name: str(),
		/** The name of the provider: the texts of the tickets go there. */
		provider: str(),
		/** `light`: one of the list of light models; `chosen`: by a person; `sessions`: that of new sessions. */
		from: oneOf("light", "chosen", "sessions"),
	}),
]);

/** The model that answers. */
export type ChatModel = Static<typeof ChatModel>;

/** The chat of the person who holds it, on one board, for owners only. */
export const Chat = jiraBoardPlugin.remote("chat", {
	version: 1,
	params: { board: NumberId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: { model: ChatModel, last: nullable(Question) },
	methods: {
		/** `shown`: the tickets that the board shows, `open`: the one beside it. Refused while a question is at work. */
		ask: method(
			obj({
				id: QuestionId,
				site: Site,
				text: str({ min: 1, max: 4_000 }),
				open: nullable(Key),
				shown: arr(Key, { max: 5_000 }),
				view: View,
				/** The day where the person is, as `2026-12-31`: the server can stand in another zone. */
				today: str({ pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" }),
			}),
		),
		stop: method(obj({ id: QuestionId })),
		/** The answer goes from the page and does not come back. */
		close: method(obj({ id: QuestionId })),
		/**
		 * Keeps how far the change at `part` is. `false`: it did not, since another page was first. `revision` is the one that
		 * the page showed: of two pages that press on the same change, only one may send it.
		 */
		mark: method(Mark, bool()),
	},
});

/** The model of the chat, for owners only. */
export const ChatSettings = jiraBoardPlugin.remote("chat-settings", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { model: ChatModel },
	methods: {
		/** `null`: the first light model that there is. */
		choose: method(obj({ choice: nullable(ModelChoice) })),
	},
});

/** A session with this thing answers in words only: its worker blocks each tool. Only the server makes one. */
export const ChatKind = jiraBoardPlugin.thing("chat-session", {
	version: 1,
	state: { on: bool() },
	ticks: { use: { label: messages.message("chatTickUse"), for: "agents", gives: ["on"], atLeast: viewer } },
	input: obj({}),
});

/** On the worker of a session, for the server only: whether the block of the tools stands there now. */
export const ChatGate = jiraBoardPlugin.remote("chat-gate", {
	version: 1,
	params: { session: SessionId },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	methods: { stands: method(undefined, bool()) },
});
