// The list file of the panel "To-do" of Herdr, read and written:
//   <!-- project: /path/to/repo -->
//   - [ ] Fix the test <!-- due: 2026-12-01 -->
//   - [x] Ship it <!-- done: 2026-11-29 -->

import { clean, dayNumber } from "./day.ts";
import { TEXT_MAX, type Todo } from "./own.ts";

/** A to-do as a file has it. */
export type Written = Pick<Todo, "text" | "due" | "done" | "doneOn">;

/** What a pasted text has. */
export type Read = {
	/** The projects that its header lines name: more than one is more than one file. */
	readonly projects: readonly string[];
	readonly todos: readonly Written[];
	/** The lines that are no to-do, without empty ones and the panel's own comments. */
	readonly others: readonly string[];
};

/** The comments of a list file that name a day. */
const DAY_COMMENT = /<!-- (due|done): (\d{4}-\d{2}-\d{2}) -->/g;

/**
 * `text` in one line, as every stored text is. A day comment in it loses its colon: a list file would give it back as
 * the date of the to-do.
 */
export function lineOf(text: string): string {
	return clean(text).replace(DAY_COMMENT, (comment, what: string, day: string) =>
		dayNumber(day) === undefined ? comment : `<!-- ${what} ${day} -->`,
	);
}

/** Reads a list file. A comment that is no date of the to-do stays in the text, so that nothing is lost. */
export function readList(text: string): Read {
	const projects: string[] = [];
	const todos: Written[] = [];
	const others: string[] = [];
	for (const line of text.split(/\r?\n/)) {
		const project = /^<!-- project: (.*) -->$/.exec(line)?.[1];
		if (project !== undefined) projects.push(project);
		else if (line.trim() === "" || line === "<!-- todo-panel -->") continue;
		else {
			const todo = readTodo(line);
			if (todo === undefined) others.push(line);
			else todos.push(todo);
		}
	}
	return { projects, todos, others };
}

function readTodo(line: string): Written | undefined {
	const [, mark, body] = /^- \[([ xX])\] (.*)$/.exec(line) ?? [];
	if (mark === undefined || body === undefined) return undefined;
	const done = mark !== " ";
	let due = "";
	let doneOn = "";
	const text = lineOf(
		body.replace(DAY_COMMENT, (comment, what: string, day: string) => {
			if (dayNumber(day) === undefined) return comment;
			if (what === "due" && due === "") due = day;
			else if (what === "done" && done && doneOn === "") doneOn = day;
			else return comment;
			return "";
		}),
	);
	return text === "" || text.length > TEXT_MAX ? undefined : { text, due, done, doneOn };
}

/**
 * The to-dos of `read` that `have` does not have. The text alone says which one is which: a to-do that was ticked or
 * got another date here is still there. A text that the file has twice counts twice, so the second one is not lost.
 */
export function missingOf(read: readonly Written[], have: readonly Pick<Todo, "text" | "done">[]): Written[] {
	const left = Map.groupBy(have, ({ text }) => text);
	const isThere = (text: string, isIt: (one: Pick<Todo, "done">) => boolean) => {
		const same = left.get(text) ?? [];
		const at = same.findIndex(isIt);
		if (at < 0) return false;
		left.set(text, same.toSpliced(at, 1));
		return true;
	};
	// First the pairs that agree on the tick: of a done and an open one with the same text, the right one comes in.
	return read
		.filter(({ text, done }) => !isThere(text, (one) => one.done === done))
		.filter(({ text }) => !isThere(text, () => true));
}

/** The list of `project` as a list file. */
export function listText(project: string, todos: readonly Written[]): string {
	const lines = todos.map(({ text, due, done, doneOn }) =>
		[
			`- [${done ? "x" : " "}] ${text}`,
			...(due === "" ? [] : [`<!-- due: ${due} -->`]),
			...(doneOn === "" ? [] : [`<!-- done: ${doneOn} -->`]),
		].join(" "),
	);
	return `${["<!-- todo-panel -->", `<!-- project: ${project} -->`, ...lines].join("\n")}\n`;
}
