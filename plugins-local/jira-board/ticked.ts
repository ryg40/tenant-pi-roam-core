// What leaves the server of a board and of a ticket. Of a project without a tick no ticket goes out, and no title.

import type { Board, Details, TicketRow } from "./own.ts";
import type { StoredProject } from "./project-store.ts";

/** Whether the ticket `key` stands in a ticked project. */
export type IsTicked = (key: string) => boolean;

/** `IsTicked` for `projects`, the ticked ones. `home`: the project of the board, with the key that Jira has now. */
export function tickedKeys(projects: readonly Pick<StoredProject, "id" | "key">[], home: Board["project"]): IsTicked {
	const keys = new Set(projects.map(({ id, key }) => (id === home.id ? home.key : key)));
	return (key) => keys.has(key.slice(0, key.lastIndexOf("-")));
}

/** `board` without the tickets of other projects, and with only the keys of their epics. The same one when it has none. */
export function boardFor(board: Board, isTicked: IsTicked): Board {
	const isWhole = board.tickets.every(({ key }) => isTicked(key)) && board.epics.every(({ key }) => isTicked(key));
	if (isWhole) return board;
	const tickets = board.tickets.filter(({ key }) => isTicked(key));
	const epics = board.epics.map((epic) => {
		const its = tickets.filter((one) => one.epic === epic.key);
		const done = its.filter((one) => one.status.stage === "done").length;
		return { ...epic, name: isTicked(epic.key) ? epic.name : epic.key, all: its.length, done };
	});
	return { ...board, tickets, epics };
}

/** `details` with only the keys of the tickets of other projects beside it. */
export function detailsFor(details: Details, isTicked: IsTicked): Details {
	const row = (one: TicketRow): TicketRow => (isTicked(one.key) ? one : { ...one, summary: "" });
	const { epic, parent } = details;
	return {
		...details,
		epic: epic === null || isTicked(epic.key) ? epic : { key: epic.key, name: "" },
		parent: parent === null ? null : row(parent),
		subtasks: details.subtasks.map(row),
		links: details.links.map(({ says, ticket }) => ({ says, ticket: row(ticket) })),
	};
}
