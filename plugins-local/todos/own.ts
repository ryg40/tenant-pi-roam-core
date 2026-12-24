// What an owner's page reads and calls: every to-do of every project, and changes that each name one to-do.

import {
	arr,
	type Brand,
	bool,
	int,
	listOf,
	method,
	nullable,
	obj,
	Server,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { todosPlugin } from "./plugin.ts";

/** A to-do's id: the page that adds it makes it, so an add that is sent twice adds one. */
export type TodoId = Brand<string, "tenant.todos.todo">;
export const TodoId = str<TodoId>({ min: 1, max: 64 });

/** The most characters of one to-do. */
export const TEXT_MAX = 4_000;

/** A day in the form `2027-01-04`: always the day of the person's browser. */
export const Day = str({ pattern: "^\\d{4}-\\d{2}-\\d{2}$" });

/** What a person writes: the text and the day it is due, or `""`. */
export const Words = obj({
	text: str({ min: 1, max: TEXT_MAX }),
	due: str({ pattern: "^(?:\\d{4}-\\d{2}-\\d{2})?$" }),
});

/** What a person writes. */
export type Words = Static<typeof Words>;

/** One to-do. Their ids are in the order in which they were added. */
export const Todo = obj({
	id: TodoId,
	/** The folder or the free name (`isProject`). */
	project: str(),
	text: str(),
	/** The day it is due, or `""`. */
	due: str(),
	done: bool(),
	/** The day it was done, or `""`: a list file can leave it out. */
	doneOn: str(),
});

/** One to-do. */
export type Todo = Static<typeof Todo>;

/** The project of a list, checked by `isProject`. */
export const Project = str({ min: 1, max: 4_096 });

/** Whether `text` names a project: a full folder path without `.`, `..` or a slash at its end, or a free name. */
export function isProject(text: string): boolean {
	if (/\p{Cc}/u.test(text)) return false;
	if (text === "/") return true;
	if (text.startsWith("/"))
		return text
			.slice(1)
			.split("/")
			.every((name) => name !== "" && name !== "." && name !== "..");
	// With a letter or a digit it is no `..` in an address.
	return text.length <= 100 && text === text.trim() && !text.includes("/") && /[\p{L}\p{N}]/u.test(text);
}

/** The most bytes of an imported text as JSON: a call to Pi takes 1 MiB. */
export const IMPORT_MAX = 900_000;

/** The most to-dos of one project. */
export const LIST_MAX = 2_000;

/** The changes, the same on the store and on what a page holds. Each can be sent twice and counts once. */
export const changes = {
	add: method(obj({ id: TodoId, project: Project, words: Words })),
	/** Ticks or unticks. It does not touch the words, so it goes together with an edit on another page. */
	tick: method(obj({ id: TodoId, done: bool(), day: Day })),
	/** Writes new words. Refused when the to-do no longer has the words `was` that the page showed. */
	edit: method(obj({ id: TodoId, was: Words, words: Words })),
	/** Deletes. Refused when the to-do no longer has the words `was`. */
	remove: method(obj({ id: TodoId, was: Words })),
	/** Adds the to-dos of a list file that the project does not have; answers how many. */
	take: method(obj({ project: Project, text: str({ max: IMPORT_MAX }) }), int()),
};

/** The to-dos, for owners only. */
export const Todos = todosPlugin.remote("todos", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: {
		todos: listOf(Todo),
		/** The due days of the open ones, for the count in the title bar: the browser knows which are late. */
		dues: arr(str()),
	},
	methods: {
		...changes,
		/**
		 * The project of a folder: the main checkout of its repository, or the folder itself. `machine` is the one of a
		 * session (`null`: the computer of the Pi). A folder on another machine is its own project.
		 */
		projectOf: method(obj({ folder: Project, machine: nullable(str()) }), str()),
	},
});
