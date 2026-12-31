// What the desk and the contract for other plugins ask of a Jira. Two things answer it: the client of a real one (`jira.ts`) and the demo (`demo.ts`).

import type { Created, Finished, FoundTicket, Linked, MadeTicket, NewTicket } from "./contract.server.ts";
import type { Words } from "./description.ts";
import type { FirstPromptWrite } from "./first-prompt-part.ts";
import type {
	Audience,
	Block,
	Board,
	BoardRef,
	Details,
	Edit,
	FieldEntry,
	Fresh,
	JiraField,
	Move,
	Outcome,
	Person,
	ProjectRow,
	Status,
	Ticket,
	TicketType,
} from "./own.ts";
import type { PutOutcome } from "./own-first-prompt.ts";

/** The board, and whether some of its pages could not be read. */
export type BoardRead = { readonly board: Board; readonly partial: boolean };

/**
 * Whether the project with this id is ticked now. A write asks it right before it sends, with the project that the
 * ticket, its epic, the ticket beside it, the sprint and each ticket in a field (also one that a transition asks for)
 * have at that moment.
 */
export type Gate = (project: string) => Promise<boolean>;

/** Whether the settings show the field `id` of a ticket now; `isEpic`: it holds the epic of the ticket. */
export type Shows = (id: string, isEpic: boolean) => boolean;

/** A ticket with its words. `key`: the one that it has now. */
export type TicketWords = { readonly key: string; readonly type: TicketType; readonly words: Words };

/** A project as Jira has it. */
export type ProjectSeen = Pick<ProjectRow, "id" | "key" | "name" | "style">;

/** What Jira has for a new ticket of one type. */
export type TypeFields = {
	readonly type: TicketType;
	/** `required`: as in `JiraField`. */
	readonly description: "none" | "optional" | "required";
	/** The field that holds the epic; `null`: the type has none. */
	readonly epic: JiraField | null;
	/** The `id` of the field that a card shows as the points, also when only an open ticket has it; `null`: none. */
	readonly points: string | null;
	/** The `id` of the field with the request type of a service desk; `null`: the type has none. */
	readonly requestType: string | null;
	/**
	 * The other fields, without the title and the sprint. A project, a type or a parent among them would lead around the
	 * gate: they are left out. Only a sprint or a parent that Jira requires is there, as `other`, which nobody can fill.
	 */
	readonly fields: readonly JiraField[];
};

/** A field that only an open ticket has. `isReadOnly`: the account can change others there, but not this one. */
export type OpenField = Pick<JiraField, "id" | "name" | "kind"> & { readonly isReadOnly: boolean };

/** A ticket with the id of its project, for the gate. */
export type SeenTicket = { readonly project: string; readonly ticket: FoundTicket };

/** The words of a ticket with the id of its project, for the gate. */
export type SeenWords = {
	readonly project: string;
	readonly key: string;
	readonly title: string;
	readonly labels: readonly string[];
	readonly description: readonly Block[];
	/** How many pictures are attached to it, and how many comments it has. */
	readonly pictures: number;
	readonly comments: number;
};

/** A draft whose answer was lost. */
export type LostDraft = {
	readonly property: string;
	readonly id: string;
	readonly account: string;
	readonly since: number;
	readonly lost: number;
};

/**
 * A new ticket with all its values: `fields` has those of the settings too, and `description` no hint any more. The
 * client that sends it compares `account` with its own right before: another one is `other-account`, and nothing is sent.
 */
export type Order = Omit<NewTicket, "project"> & { readonly project: string };

/**
 * A Jira. A read throws a `Failure`. A write throws one only when a read before it fails, so that nothing was written. For
 * what Jira says to it, or for a lost answer, its `Outcome` says it, and it is sent at most one time.
 */
export type Source = {
	boards(signal: AbortSignal): Promise<readonly BoardRef[]>;
	/** The whole board. */
	board(id: string, signal: AbortSignal): Promise<BoardRead>;
	/**
	 * The board after `last`, with only what changed since `since` read again; `undefined`: read it whole. An unchanged
	 * ticket stays the same object.
	 */
	changes(last: Board, since: number, signal: AbortSignal): Promise<Board | undefined>;
	/** One card as it is now; `undefined`: it is not on this board any more. */
	ticket(board: Board, key: string, signal: AbortSignal): Promise<Ticket | undefined>;
	/** `others` of the answer has the fields of Jira itself, then those of `fields`, by id, each only with a value. Its `session` is `null`: the desk knows it. */
	details(board: Board, key: string, fields: readonly string[], signal: AbortSignal): Promise<Details>;
	/** The words of a ticket, for a text that takes the place of its title and description. */
	editable(board: Board, key: string, signal: AbortSignal): Promise<TicketWords>;
	people(board: Board, text: string, signal: AbortSignal): Promise<readonly Person[]>;
	move(board: Board, move: Move): Promise<Outcome>;
	/**
	 * Labels go as what `now` has more and less than `was`: a label that somebody else gave meanwhile stays. `shows` is asked
	 * for a `field` right before the write; without it every field counts as shown.
	 */
	edit(board: Board, key: string, edit: Edit, shows?: Shows): Promise<Outcome>;
	/** `audience` counts only in a service desk project, whose type is read right before. */
	comment(key: string, text: string, audience: Audience): Promise<Outcome>;
	/** Writes a first prompt into its own part of the description, which it reads right before, or as a comment. */
	firstPrompt(key: string, write: FirstPromptWrite): Promise<PutOutcome>;
	/** `key`: the new ticket, `""` when it is not known. */
	create(board: Board, fresh: Fresh): Promise<{ readonly outcome: Outcome; readonly key: string }>;

	/** Every project that the account sees, ticked or not. */
	projects(signal: AbortSignal): Promise<readonly ProjectSeen[]>;
	/** Each type of the project with its fields, all pages of them. Kept 10 minutes, or until Jira refuses a ticket. */
	types(project: string, signal: AbortSignal): Promise<readonly TypeFields[]>;
	/** The fields that only an open ticket has: those of the newest ticket of each type that `types` does not have. */
	openFields(project: string, signal: AbortSignal): Promise<readonly OpenField[]>;
	/** The statuses of the project of the stage "done". */
	goals(project: string, signal: AbortSignal): Promise<readonly Status[]>;
	/** The persons who can have a ticket of the project. */
	peopleOf(project: string, text: string, signal: AbortSignal): Promise<readonly Person[]>;
	/** The epics that are not done. */
	epics(
		project: string,
		text: string,
		signal: AbortSignal,
	): Promise<readonly { readonly key: string; readonly name: string }[]>;
	/** The sprints that are not closed. */
	sprints(
		project: string,
		signal: AbortSignal,
	): Promise<readonly { readonly id: string; readonly name: string; readonly state: "active" | "future" }[]>;
	/** The tickets by their keys, one place for each key; `undefined`: Jira does not show it. */
	tickets(keys: readonly string[], signal: AbortSignal): Promise<readonly (SeenTicket | undefined)[]>;
	/** What stands in one ticket; `undefined`: Jira does not show it. */
	words(key: string, signal: AbortSignal): Promise<SeenWords | undefined>;
	/** At most 20 tickets of `projects` with all words of `text`, or with any of them in the title. */
	search(
		words: { readonly text: string; readonly match: "all" | "any"; readonly projects: readonly string[] },
		signal: AbortSignal,
	): Promise<readonly SeenTicket[]>;
	/** Which of the web links is at which ticket. */
	linked(
		links: readonly string[],
		signal: AbortSignal,
	): Promise<readonly { readonly link: string; readonly seen: SeenTicket }[]>;
	/** The mark of the account, in the form that a draft of before this contract has it stored. */
	account(signal: AbortSignal): Promise<string>;
	/** Looks for the ticket of a draft among those that the account made. */
	made(draft: LostDraft, signal: AbortSignal): Promise<MadeTicket>;
	/** Makes a ticket with its draft as a property, then puts it into the sprint. */
	make(order: Order): Promise<Created>;
	/** Moves a ticket on to the status `goal`; `null`: to the only one of the stage "done". */
	finish(key: string, goal: string | null, fields: readonly FieldEntry[]): Promise<Finished>;
	link(key: string, link: { readonly id: string; readonly title: string; readonly url: string }): Promise<Linked>;
};
