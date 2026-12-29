// A real Jira over its REST API, Cloud and Data Center.

import type { RestSettings } from "./config.ts";
import { JiraBoardRead } from "./jira-board-read.ts";
import { JiraCore } from "./jira-core.ts";
import { JiraTicket } from "./jira-ticket.ts";
import { JiraWrite } from "./jira-write.ts";
import type { Board, BoardRef, Details, Edit, Fresh, Move, Outcome, Person, Ticket } from "./own.ts";
import type { BoardRead, Source } from "./source.ts";

/** Which boards and tickets the board shows. */
export type Scope = { readonly project: string | undefined; readonly doneDays: number };

/** The Jira of `settings`. */
export class RestJira implements Source {
	readonly settings: RestSettings;
	readonly scope: Scope;
	readonly #boardRead: JiraBoardRead;
	readonly #ticket: JiraTicket;
	readonly #write: JiraWrite;

	constructor(settings: RestSettings, scope: Scope) {
		this.settings = settings;
		this.scope = scope;
		const core = new JiraCore(settings);
		this.#boardRead = new JiraBoardRead(core, scope);
		this.#ticket = new JiraTicket(core, this.#boardRead);
		this.#write = new JiraWrite(core, this.#boardRead);
	}

	boards(signal: AbortSignal): Promise<readonly BoardRef[]> {
		return this.#boardRead.boards(signal);
	}

	board(id: string, signal: AbortSignal): Promise<BoardRead> {
		return this.#boardRead.board(id, signal);
	}

	changes(last: Board, since: number, signal: AbortSignal): Promise<Board | undefined> {
		return this.#boardRead.changes(last, since, signal);
	}

	ticket(board: Board, key: string, signal: AbortSignal): Promise<Ticket | undefined> {
		return this.#ticket.ticket(board, key, signal);
	}

	details(board: Board, key: string, signal: AbortSignal): Promise<Details> {
		return this.#ticket.details(board, key, signal);
	}

	people(board: Board, text: string, signal: AbortSignal): Promise<readonly Person[]> {
		return this.#ticket.people(board, text, signal);
	}

	move(board: Board, move: Move): Promise<Outcome> {
		return this.#write.move(board, move);
	}

	edit(board: Board, key: string, edit: Edit): Promise<Outcome> {
		return this.#write.edit(board, key, edit);
	}

	comment(key: string, text: string): Promise<Outcome> {
		return this.#write.comment(key, text);
	}

	create(board: Board, fresh: Fresh): Promise<{ readonly outcome: Outcome; readonly key: string }> {
		return this.#write.create(board, fresh);
	}
}
