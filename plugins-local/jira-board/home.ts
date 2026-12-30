// The project that a board belongs to: tickets that are made on the board go there, and its tick counts for the board.

import { numberId } from "./ids.ts";
import { type JiraCore, rowsOf } from "./jira-core.ts";
import { textAt } from "./request.ts";

/** A project. */
export type Home = { readonly id: string; readonly key: string; readonly name: string };

/**
 * The project of `board`, a board as Jira has it. Data Center need not name it, or not its id: then the projects of the
 * board's filter are read. `undefined`: it has none, or several and nothing says which one is its own.
 */
export async function homeOf(core: JiraCore, board: unknown, signal: AbortSignal): Promise<Home | undefined> {
	const id = textAt(board, "location", "projectId");
	const key = textAt(board, "location", "projectKey");
	if (id !== "" && key !== "") return { id, key, name: textAt(board, "location", "projectName") || key };
	const answer = await core.read("agile", `board/${numberId(textAt(board, "id"))}/project`, signal);
	// One board that the account may not look into must not hide the others.
	if (answer.status === 400 || answer.status === 403 || answer.status === 404) return undefined;
	const rows = rowsOf(core.good(answer), "values");
	const own = key === "" ? (rows.length === 1 ? rows[0] : undefined) : rows.find((row) => textAt(row, "key") === key);
	const found = { id: textAt(own, "id"), key: textAt(own, "key") };
	return found.id === "" || found.key === "" ? undefined : { ...found, name: textAt(own, "name") || found.key };
}
