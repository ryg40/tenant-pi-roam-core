// A real Jira over its REST API, Cloud and Data Center.

import { accountOf } from "./account.ts";
import type { RestSettings } from "./config.ts";
import type { Created, Finished, Linked, MadeTicket } from "./contract.server.ts";
import { JiraFind } from "./find.ts";
import { JiraFinish } from "./finish.ts";
import type { FirstPromptWrite } from "./first-prompt-part.ts";
import { writeFirstPrompt } from "./first-prompt-write.ts";
import { GatedWrites } from "./gate.ts";
import { JiraBoardRead } from "./jira-board-read.ts";
import { JiraCore } from "./jira-core.ts";
import { JiraTicket } from "./jira-ticket.ts";
import { JiraWrite } from "./jira-write.ts";
import { JiraMake } from "./make.ts";
import type {
	Audience,
	Board,
	BoardRef,
	Details,
	Edit,
	FieldEntry,
	Fresh,
	Move,
	Outcome,
	Person,
	Status,
	Ticket,
} from "./own.ts";
import type { PutOutcome } from "./own-first-prompt.ts";
import { ProjectRead } from "./project-read.ts";
import type {
	BoardRead,
	Gate,
	LostDraft,
	OpenField,
	Order,
	ProjectSeen,
	SeenTicket,
	SeenWords,
	Shows,
	Source,
	TicketWords,
	TypeFields,
} from "./source.ts";

/** Which tickets the board shows. */
export type Scope = { readonly doneDays: number };

/** The Jira of `settings`. */
export class RestJira implements Source {
	readonly settings: RestSettings;
	readonly scope: Scope;
	readonly #core: JiraCore;
	readonly #boardRead: JiraBoardRead;
	readonly #projects: ProjectRead;
	readonly #ticket: JiraTicket;
	readonly #find: JiraFind;
	readonly #write: JiraWrite;
	readonly #writes: GatedWrites;
	readonly #make: JiraMake;
	readonly #finish: JiraFinish;
	/** The last write of each ticket that has one on its way, of those that read the ticket first. */
	readonly #last = new Map<string, Promise<unknown>>();

	/** `allows` is asked right before each write. */
	constructor(settings: RestSettings, scope: Scope, allows: Gate) {
		this.settings = settings;
		this.scope = scope;
		const core = new JiraCore(settings);
		const account = (signal: AbortSignal) => this.account(signal);
		const writes = new GatedWrites(core, allows, account);
		this.#core = core;
		this.#writes = writes;
		this.#projects = new ProjectRead(core);
		this.#boardRead = new JiraBoardRead(core, this.#projects, scope);
		this.#ticket = new JiraTicket(core, this.#boardRead);
		this.#find = new JiraFind(core, account);
		this.#make = new JiraMake(core, writes, this.#projects);
		this.#write = new JiraWrite(core, this.#boardRead, writes, this.#make);
		this.#finish = new JiraFinish(core, writes, this.#projects);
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

	details(board: Board, key: string, fields: readonly string[], signal: AbortSignal): Promise<Details> {
		return this.#ticket.details(board, key, fields, signal);
	}

	editable(_board: Board, key: string, signal: AbortSignal): Promise<TicketWords> {
		return this.#ticket.editable(key, signal);
	}

	people(board: Board, text: string, signal: AbortSignal): Promise<readonly Person[]> {
		return this.#projects.peopleIn(board.project.key, text, signal);
	}

	move(board: Board, move: Move): Promise<Outcome> {
		return this.#inTurn(move.key, () => this.#write.move(board, move));
	}

	edit(board: Board, key: string, edit: Edit, shows: Shows = () => true): Promise<Outcome> {
		return this.#inTurn(key, () => this.#write.edit(board, key, edit, shows));
	}

	comment(key: string, text: string, audience: Audience): Promise<Outcome> {
		return this.#write.comment(key, text, audience);
	}

	firstPrompt(key: string, write: FirstPromptWrite): Promise<PutOutcome> {
		const run = () => writeFirstPrompt(this.#core, this.#writes, key, write);
		// A comment takes the place of nothing.
		return write.to.kind === "comment" ? run() : this.#inTurn(key, run);
	}

	/** Runs `run` after the writes of the ticket `key` that came before it: so it reads what they wrote. */
	async #inTurn<T>(key: string, run: () => Promise<T>): Promise<T> {
		// One that failed does not stop the next one.
		const turn = (this.#last.get(key) ?? Promise.resolve()).then(run, run);
		this.#last.set(key, turn);
		try {
			return await turn;
		} finally {
			if (this.#last.get(key) === turn) this.#last.delete(key);
		}
	}

	create(board: Board, fresh: Fresh): Promise<{ readonly outcome: Outcome; readonly key: string }> {
		return this.#write.create(board, fresh);
	}

	projects(signal: AbortSignal): Promise<readonly ProjectSeen[]> {
		return this.#projects.projects(signal);
	}

	types(project: string, signal: AbortSignal): Promise<readonly TypeFields[]> {
		return this.#projects.types(project, signal);
	}

	openFields(project: string, signal: AbortSignal): Promise<readonly OpenField[]> {
		return this.#projects.openFields(project, signal);
	}

	goals(project: string, signal: AbortSignal): Promise<readonly Status[]> {
		return this.#projects.goals(project, signal);
	}

	peopleOf(project: string, text: string, signal: AbortSignal): Promise<readonly Person[]> {
		return this.#projects.peopleOf(project, text, signal);
	}

	epics(
		project: string,
		text: string,
		signal: AbortSignal,
	): Promise<readonly { readonly key: string; readonly name: string }[]> {
		return this.#projects.epics(project, text, signal);
	}

	sprints(
		project: string,
		signal: AbortSignal,
	): Promise<readonly { readonly id: string; readonly name: string; readonly state: "active" | "future" }[]> {
		return this.#projects.sprints(project, signal);
	}

	tickets(keys: readonly string[], signal: AbortSignal): Promise<readonly (SeenTicket | undefined)[]> {
		return this.#find.tickets(keys, signal);
	}

	words(key: string, signal: AbortSignal): Promise<SeenWords | undefined> {
		return this.#ticket.words(key, signal);
	}

	search(
		words: { readonly text: string; readonly match: "all" | "any"; readonly projects: readonly string[] },
		signal: AbortSignal,
	): Promise<readonly SeenTicket[]> {
		return this.#find.search(words, signal);
	}

	linked(
		links: readonly string[],
		signal: AbortSignal,
	): Promise<readonly { readonly link: string; readonly seen: SeenTicket }[]> {
		return this.#find.linked(links, signal);
	}

	account(signal: AbortSignal): Promise<string> {
		return accountOf(this.settings, this.#core, signal);
	}

	made(draft: LostDraft, signal: AbortSignal): Promise<MadeTicket> {
		return this.#find.made(draft, signal);
	}

	make(order: Order): Promise<Created> {
		return this.#make.make(order);
	}

	finish(key: string, goal: string | null, fields: readonly FieldEntry[]): Promise<Finished> {
		return this.#finish.finish(key, goal, fields);
	}

	link(key: string, link: { readonly id: string; readonly title: string; readonly url: string }): Promise<Linked> {
		return this.#write.link(key, link);
	}
}
