// What the server keeps of the chat: the last question of each person on each board with its answer, the session that
// answers there, and the model that a person chose.

import {
	and,
	bool,
	checkValue,
	EpochMs,
	eq,
	type FacetHost,
	json,
	method,
	nullable,
	obj,
	opt,
	type PersonId,
	type PiRoamPrincipal,
	queries,
	query,
	type Static,
	str,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { Mark, Question } from "./own-chat.ts";
import { jiraBoardPlugin } from "./plugin.ts";
import { parsed } from "./request.ts";

const columns = {
	board: str(),
	person: str<PersonId>(),
	/** Which Jira, with its ticked projects: an answer counts only for these, and its session holds their tickets. */
	place: str(),
	/** The question as JSON text: the form of an answer can change, and one that no longer fits just goes. */
	question: str(),
	/** The person closed the answer. */
	isClosed: bool(),
	/** The session that answers, the model that it has, and when it was asked last. */
	session: opt(WorkspaceId),
	model: str(),
	at: EpochMs,
};

const Chats = jiraBoardPlugin.table("chats", { version: 1, columns, key: ["board", "person"], indexes: {} });

const Row = obj(columns);

/** The last question of a person on a board. */
export type ChatRow = Static<typeof Row>;

const Which = obj({ board: columns.board, person: columns.person });

/** One row, once a person chose a model. */
const ModelRow = jiraBoardPlugin.table("chat-model", {
	version: 1,
	columns: { name: str(), choice: json(obj({ provider: str(), model: str(), thinking: str() }), { version: 1 }) },
	key: ["name"],
	indexes: {},
});

/** The store of the chat, once per server. */
export const ChatStore = jiraBoardPlugin.local("chat-store", {
	version: 1,
	params: {},
	members: {
		rows: queries(Row, { of: Which }),
		get: method(Which, nullable(Row)),
		put: method(Row),
		/** Changes the question `id`, unless another one took its place: `null` closes it. */
		change: method(obj({ who: Which, id: str(), to: nullable(Question) })),
		/** Whether `marked` took it. */
		mark: method(obj({ who: Which, mark: Mark }), bool()),
		choice: nullable(ModelChoice),
		choose: method(nullable(ModelChoice)),
	},
});

/** The question of a row; `null`: it is closed, or of a form of before. */
export function questionOf({ question, isClosed }: Pick<ChatRow, "question" | "isClosed">): Question | null {
	const value = parsed(question);
	return isClosed || checkValue(Question, value) !== undefined ? null : (value as Question);
}

/**
 * `question` with the next state of one of its changes; `null` when that has another revision by now. "Done" counts over
 * each one: it says what Jira has.
 */
export function marked(question: Question, { id, part, state, revision }: Mark): Question | null {
	if (question.id !== id || question.state.kind !== "done") return null;
	const { answer } = question.state;
	const its = answer.parts[part];
	if (its?.kind !== "change" || (state !== "done" && its.revision !== revision)) return null;
	const next = { ...its, state, revision: its.revision + 1 };
	const parts = answer.parts.map((one, at) => (at === part ? next : one));
	return { ...question, state: { kind: "done", answer: { ...answer, parts } } };
}

/** Serves `ChatStore` on `host`. */
export function serveChatStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(ChatStore, (_params, self) => {
		const chats = self.table(Chats);
		const models = self.table(ModelRow);
		const chosen = self.query(
			models,
			query(ModelRow).orderBy((row) => row.name),
			1,
		);
		return {
			rows: self.queries(
				chats,
				{
					map: (row) => row,
					reads: ["board", "person", "place", "question", "isClosed", "session", "model", "at"],
				},
				{
					of: ({ board, person }: Static<typeof Which>) =>
						query(Chats).where((row) => and(eq(row.board, board), eq(row.person, person))),
				},
			),
			get: (which, ctx) => self.tx(async (tx) => (await tx.get(chats, which)) ?? null, ctx),
			put: (row, ctx) =>
				self.tx(async (tx) => {
					tx.put(chats, row);
					return null;
				}, ctx),
			change: ({ who, id, to }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(chats, who);
					if (row === undefined || questionOf(row)?.id !== id) return null;
					tx.update(chats, who, to === null ? { isClosed: true } : { question: JSON.stringify(to) });
					return null;
				}, ctx),
			mark: ({ who, mark }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(chats, who);
					const question = row === undefined ? null : questionOf(row);
					const next = question === null ? null : marked(question, mark);
					if (next === null) return false;
					tx.update(chats, who, { question: JSON.stringify(next) });
					return true;
				}, ctx),
			choice: self.derive([chosen], ([[row]]) => (row === undefined ? null : (row.choice as ModelChoice))),
			choose: (choice, ctx) =>
				self.tx(async (tx) => {
					if (choice === null) tx.delete(models, { name: "" });
					else tx.put(models, { name: "", choice });
					return null;
				}, ctx),
		};
	});
}
