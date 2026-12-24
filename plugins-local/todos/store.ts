// Where the to-dos are: one table for all projects. A change names its to-do, and the words that the page showed where
// it would take words away, so two pages never overwrite each other. It checks no caller: `server.ts` admits them.

import {
	and,
	arr,
	bool,
	eq,
	type FacetHost,
	gt,
	invalid,
	obj,
	type PiRoamPrincipal,
	queries,
	query,
	str,
	type Tx,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import { lineOf, missingOf, readList } from "./markdown.ts";
import { messages } from "./messages.ts";
import { changes, isProject, LIST_MAX, Todo, type TodoId, type Words } from "./own.ts";
import { todosPlugin } from "./plugin.ts";

/** The store, once per server. */
export const Store = todosPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		todos: queries(Todo, { all: obj({}) }),
		dues: arr(str()),
		...changes,
	},
});

const Rows = todosPlugin.table("todos", {
	version: 1,
	columns: {
		id: str<TodoId>(),
		project: str(),
		text: str(),
		due: str(),
		done: bool(),
		doneOn: str(),
	},
	key: ["id"],
	indexes: { by_project: ["project", "id"], by_due: ["done", "due"] },
});

/** The most due days that the title bar counts. */
const DUES_MAX = 1_000;

/** Serves `Store` on `host`. */
export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Store, (_params, self) => {
		const rows = self.table(Rows);
		// Index by_due. One without a date has an empty text there.
		const due = self.query(
			rows,
			query(Rows)
				.where((row) => and(eq(row.done, false), gt(row.due, "")))
				.orderBy((row) => row.due),
			DUES_MAX,
		);
		/** The to-dos of `project`, by the index by_project; refused when `more` of them do not fit. */
		const listWithRoom = async (tx: Tx, project: string, more: (have: readonly Todo[]) => number) => {
			const ofProject = query(Rows)
				.where((row) => eq(row.project, project))
				.orderBy((row) => row.id);
			const { items } = await tx.page(rows, ofProject, LIST_MAX);
			if (items.length + more(items) > LIST_MAX) throw refusal("full");
			return items;
		};
		return {
			todos: self.queries(
				rows,
				{ map: (row) => row, reads: ["id", "project", "text", "due", "done", "doneOn"] },
				// The key.
				{ all: (_args: Record<never, never>) => query(Rows).orderBy((row) => row.id) },
			),
			dues: self.derive([due], ([open]) => open.map((row) => row.due)),
			add: ({ id, project, words }, ctx) =>
				self.tx(async (tx) => {
					checkProject(project);
					if ((await tx.get(rows, { id })) !== undefined) return null;
					await listWithRoom(tx, project, () => 1);
					tx.put(rows, { id, project, ...checked(words), done: false, doneOn: "" });
					return null;
				}, ctx),
			tick: ({ id, done, day }, ctx) =>
				self.tx(async (tx) => {
					const now = await tx.get(rows, { id });
					if (now === undefined) throw refusal("gone");
					if (now.done !== done) tx.update(rows, { id }, { done, doneOn: done ? day : "" });
					return null;
				}, ctx),
			edit: ({ id, was, words }, ctx) =>
				self.tx(async (tx) => {
					const now = await tx.get(rows, { id });
					if (now === undefined) throw refusal("gone");
					const next = checked(words);
					// The same edit once more, after an answer that got lost.
					if (isSame(now, next)) return null;
					if (!isSame(now, was)) throw refusal("changed");
					tx.update(rows, { id }, next);
					return null;
				}, ctx),
			remove: ({ id, was }, ctx) =>
				self.tx(async (tx) => {
					const now = await tx.get(rows, { id });
					if (now === undefined) return null;
					if (!isSame(now, was)) throw refusal("changed");
					tx.delete(rows, { id });
					return null;
				}, ctx),
			take: ({ project, text }, ctx) =>
				self.tx(async (tx) => {
					checkProject(project);
					const { projects, todos } = readList(text);
					if (projects.length > 1) throw refusal("manyFiles");
					const have = await listWithRoom(tx, project, (now) => missingOf(todos, now).length);
					const missing = missingOf(todos, have);
					// Made in the order of the file: the ids rise.
					for (const todo of missing) tx.put(rows, { id: uuidv7() as TodoId, project, ...todo });
					return missing.length;
				}, ctx),
		};
	});
}

/** Whether a to-do still has the words `was`. */
function isSame(now: Words, was: Words): boolean {
	return now.text === was.text && now.due === was.due;
}

/** `words` as they are stored, so that a list file can hold them (the wire checks only the length). */
function checked({ text, due }: Words): Words {
	const line = lineOf(text);
	if (line === "") throw refusal("empty");
	return { text: line, due };
}

/** Refuses a name from the wire that no address and no list file can hold. */
function checkProject(project: string): void {
	if (!isProject(project)) throw refusal("noProject");
}

function refusal(why: "gone" | "changed" | "full" | "empty" | "manyFiles" | "noProject"): Error {
	return invalid("args", `todos: ${why}`, { message: messages.message(why) });
}
