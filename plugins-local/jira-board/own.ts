// What an owner's page reads and calls: the boards, one board with its tickets, and the details of one ticket. All
// text of Jira is data here: no HTML, and no address that is not http or https.

import {
	arr,
	bool,
	EpochMs,
	int,
	lit,
	method,
	nullable,
	num,
	obj,
	oneOf,
	opt,
	Server,
	type Static,
	str,
	union,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { Source } from "./hand-over.ts";
import { BoardSight, By } from "./kinds.ts";
import { jiraBoardPlugin } from "./plugin.ts";

/** Why something could not be read or done. `messages.ts` has the words for each. */
export const Why = oneOf(
	"sign-in",
	"rights",
	"gone",
	"refused",
	"busy",
	"server",
	"not-sent",
	"lost",
	"unreadable",
	"redirect",
	"no-key",
	"no-way",
	"not-ticked",
	"other-site",
	"other-project",
	"other-account",
);

/** Why something could not be read or done. */
export type Why = Static<typeof Why>;

/** A failure, with a few words of Jira (`""`: none). They hold no key and no email. */
export const Trouble = obj({ why: Why, detail: str() });

/** A failure. */
export type Trouble = Static<typeof Trouble>;

/** What the configuration file gives. */
export const Setup = union([
	obj({ kind: lit("missing") }),
	/** `at`: the part of the file that is wrong, as a path (`/project`); `""`: Pi Roam names none. */
	obj({ kind: lit("unreadable"), at: str() }),
	obj({ kind: lit("no-key"), variable: str(), site: str() }),
	/** `site` is the address of Jira, `""` in the demo. */
	obj({ kind: lit("ready"), way: oneOf("cloud", "data-center", "demo"), site: str() }),
]);

/** What the configuration file gives. */
export type Setup = Static<typeof Setup>;

/** One board to choose. */
export const BoardRef = obj({
	id: str(),
	name: str(),
	project: obj({ key: str(), name: str() }),
	/** `sprints`: it has sprints; `flow`: a Kanban board. */
	style: oneOf("sprints", "flow"),
});

/** One board to choose. */
export type BoardRef = Static<typeof BoardRef>;

/** The boards that the account sees. */
export const BoardList = union([
	obj({ kind: lit("reading") }),
	obj({ kind: lit("failed"), trouble: Trouble }),
	/** `first`: the board of the configuration, else the first one; `null`: there is no board. */
	obj({ kind: lit("list"), boards: arr(BoardRef), first: nullable(str()) }),
]);

/** The boards that the account sees. */
export type BoardList = Static<typeof BoardList>;

/** What a status or a column means for the progress. */
export const Stage = oneOf("new", "doing", "done");

/** What a status or a column means for the progress. */
export type Stage = Static<typeof Stage>;

/** A status of Jira. */
export const Status = obj({ id: str(), name: str(), stage: Stage });

/** A status of Jira. */
export type Status = Static<typeof Status>;

/** One column, in the order of the board. */
export const Column = obj({
	/** The same as long as the column has the same statuses, whatever its place is: a press means those. */
	id: str(),
	name: str(),
	statuses: arr(Status),
	/** What its tickets are: the stage of its statuses. */
	stage: Stage,
	/** The limits of the board (`null`: none). */
	min: nullable(int()),
	max: nullable(int()),
});

/** One column. */
export type Column = Static<typeof Column>;

/** The mark of a ticket type: Jira's own names differ by site and language. */
export const TypeMark = oneOf("epic", "feature", "story", "task", "bug", "subtask", "other");

/** The mark of a ticket type. */
export type TypeMark = Static<typeof TypeMark>;

/** A ticket type of the project. */
export const TicketType = obj({ id: str(), name: str(), mark: TypeMark });

/** A ticket type. */
export type TicketType = Static<typeof TicketType>;

/** A priority. `level`: 1 is the highest, 5 the lowest; `null`: Jira does not list it for this project. */
export const Priority = obj({ id: str(), name: str(), level: nullable(int({ min: 1, max: 5 })) });

/** A priority. */
export type Priority = Static<typeof Priority>;

/** A person: `id` is Jira's own. No email, and no picture. */
export const Person = obj({ id: str(), name: str() });

/** A person. */
export type Person = Static<typeof Person>;

/** The colour of an epic, as Jira names it without its light and dark forms. */
export const Hue = oneOf("purple", "blue", "teal", "green", "yellow", "orange", "red", "grey");

/** The colour of an epic. */
export type Hue = Static<typeof Hue>;

/** An epic of the board: no card, but a mark on cards, a filter and a lane. */
export const Epic = obj({
	key: str(),
	name: str(),
	hue: Hue,
	stage: Stage,
	/** Its tickets on this board. */
	done: int(),
	all: int(),
});

/** An epic of the board. */
export type Epic = Static<typeof Epic>;

/** One card. */
export const Ticket = obj({
	key: str(),
	summary: str(),
	type: TicketType,
	status: Status,
	/** The `id` of its column. A ticket with a status of no column is not on the board. */
	column: str(),
	/** `null`: the project has no priorities, or this ticket has none. */
	priority: nullable(Priority),
	assignee: nullable(Person),
	points: nullable(num()),
	labels: arr(str()),
	/** The key of its epic. */
	epic: nullable(str()),
	/** `null`: it has none. */
	subtasks: nullable(obj({ done: int(), all: int() })),
	flagged: bool(),
	/** `2026-12-24`. */
	due: nullable(str()),
	/** Since when it has its status. */
	since: EpochMs,
	comments: int(),
	links: int(),
	updated: EpochMs,
});

/** One card. */
export type Ticket = Static<typeof Ticket>;

const SprintState = oneOf("active", "future", "closed");

/** A sprint. */
export const Sprint = obj({
	id: str(),
	name: str(),
	goal: str(),
	state: SprintState,
	start: nullable(EpochMs),
	end: nullable(EpochMs),
});

/** A sprint. */
export type Sprint = Static<typeof Sprint>;

/** What the page offers to set. The points and the priority that a ticket has show in any case. */
export const Can = obj({ rank: bool(), points: bool(), priority: bool() });

/** The project of a board. `site` and `id` are its `ProjectRef`: each write says which Jira and project the page showed. */
export const BoardHome = obj({ site: str(), id: str(), key: str(), name: str() });

/** One board, whole. `tickets` are in the order of Jira's rank, whatever their column is. */
export const Board = obj({
	id: str(),
	name: str(),
	project: BoardHome,
	style: oneOf("sprints", "flow"),
	columns: arr(Column),
	tickets: arr(Ticket),
	epics: arr(Epic),
	/** The types that a new card can have. */
	types: arr(TicketType),
	priorities: arr(Priority),
	/** The active sprint; `null` on a Kanban board and between two sprints. */
	sprint: nullable(Sprint),
	/** Done tickets older than this many days are not on the board; `null`: they all are. */
	doneDays: nullable(int()),
	can: Can,
	/** The person of the key; `null` when Jira does not say. */
	me: nullable(Person),
});

/** One board, whole. */
export type Board = Static<typeof Board>;

/** A part of a card that the settings can switch off, on the card and in the ticket beside the board. */
export const CardPart = oneOf("priority", "assignee", "points", "epic", "labels", "due");

/** A part of a card that the settings can switch off. */
export type CardPart = Static<typeof CardPart>;

/** The board as it was read last. */
export const BoardNow = union([
	obj({ kind: lit("reading") }),
	/** No board yet: nothing to show but the reason. */
	obj({ kind: lit("failed"), trouble: Trouble, at: EpochMs }),
	obj({
		kind: lit("board"),
		board: Board,
		/** The last read that worked. */
		at: EpochMs,
		/** Set: the last read failed, so `board` is old. */
		trouble: nullable(Trouble),
		/** Some pages of the tickets could not be read: cards can be missing. */
		partial: bool(),
		/** What the settings of its project switch off. */
		hides: obj({ card: arr(CardPart), ticket: arr(CardPart) }),
	}),
]);

/** The board as it was read last. */
export type BoardNow = Static<typeof BoardNow>;

/** A piece of a text of Jira, without HTML. `href` is http or https, `""`: no link. */
export const Span = obj({
	text: str(),
	marks: arr(oneOf("strong", "em", "code", "strike", "underline")),
	href: str(),
	/** `mention`: a person; `status`: a coloured word; `picture`: the name of one. */
	as: oneOf("text", "mention", "status", "picture"),
});

/** A piece of a text of Jira. */
export type Span = Static<typeof Span>;

/** A block of a text. `depth` is the depth in a list or a quote, 0 outside. A picture is only its name. */
export const Block = union([
	obj({ kind: lit("text"), depth: int(), spans: arr(Span) }),
	obj({ kind: lit("heading"), level: int({ min: 1, max: 6 }), spans: arr(Span) }),
	/** One entry of a list. `mark`: `""` a dot, `"3."` its number, `"[ ]"` and `"[x]"` a task. */
	obj({ kind: lit("item"), depth: int(), mark: str(), spans: arr(Span) }),
	obj({ kind: lit("code"), language: str(), text: str() }),
	obj({ kind: lit("quote"), spans: arr(Span) }),
	obj({ kind: lit("panel"), tone: oneOf("info", "note", "success", "warning", "error"), spans: arr(Span) }),
	/**
	 * `grid`, only where the cells of `rows` do not stand in their columns: for each row and column of the table in Jira the
	 * number of the cell there, counted through all rows. A merged cell stands at several places; -1: none is there.
	 */
	obj({ kind: lit("table"), head: bool(), rows: arr(arr(arr(Span))), grid: opt(arr(arr(int()))) }),
	obj({ kind: lit("rule") }),
	obj({ kind: lit("media"), name: str() }),
]);

/** A block of a text. */
export type Block = Static<typeof Block>;

/** Who reads a comment in a service desk project: the team (an internal note), or also the customer (a reply). */
export const Audience = oneOf("team", "customer");

/** Who reads a comment in a service desk project. */
export type Audience = Static<typeof Audience>;

/** A comment, the oldest first. */
export const Comment = obj({
	id: str(),
	by: nullable(Person),
	at: EpochMs,
	body: arr(Block),
	/** None in a project without customers. `unknown`: Jira does not tell it. */
	audience: opt(union([Audience, lit("unknown")])),
});

/** A comment. */
export type Comment = Static<typeof Comment>;

/** Another ticket as a row: a subtask or a link. */
export const TicketRow = obj({ key: str(), summary: str(), type: TicketType, status: Status });

/** Another ticket as a row. */
export type TicketRow = Static<typeof TicketRow>;

/** One change of the ticket. */
export const Change = obj({
	id: str(),
	by: nullable(Person),
	at: EpochMs,
	/** The field as Jira names it (`status`, `assignee`). */
	field: str(),
	from: str(),
	to: str(),
});

/** One change of the ticket. */
export type Change = Static<typeof Change>;

/** A way out of the present status. */
export const Transition = obj({
	id: str(),
	name: str(),
	status: Status,
	/** The names of the fields that Jira wants filled for it: this page cannot do those. */
	needs: arr(str()),
});

/** A way out of the present status. */
export type Transition = Static<typeof Transition>;

/** The value of a field as the ticket shows it. The page has the words for its dates, times and states. */
export const ShownValue = union([
	obj({ kind: lit("text"), text: str() }),
	obj({ kind: lit("long"), blocks: arr(Block) }),
	/** `2026-12-24`. */
	obj({ kind: lit("day"), day: str() }),
	obj({ kind: lit("time"), at: EpochMs }),
	/** The newest first. */
	obj({ kind: lit("sprints"), sprints: arr(obj({ name: str(), state: SprintState })) }),
	/**
	 * A time limit that is not done. `seconds`: what was left when Jira was read, or how long it was over. Only the time in
	 * which the team works counts. `end`: when it is over.
	 */
	obj({ kind: lit("limit"), isOver: bool(), isPaused: bool(), seconds: int(), end: nullable(EpochMs) }),
	obj({ kind: lit("limit-done"), isKept: bool() }),
]);

/** The value of a field as the ticket shows it. */
export type ShownValue = Static<typeof ShownValue>;

/** The id of a field in Jira. */
export const FieldId = str({ min: 1, max: 100, pattern: "^[A-Za-z][A-Za-z0-9_]*$" });

/** What a field takes. `ticket`: the key of one. `other`: something that this plugin can't write. */
export const FieldKind = oneOf(
	"line",
	"text",
	"number",
	"date",
	"time",
	"choice",
	"choices",
	"words",
	"person",
	"ticket",
	"other",
);

/** What a field takes. */
export type FieldKind = Static<typeof FieldKind>;

/** One value to choose, or a person: Jira gets the `id`, and the page shows the `name`. */
export const Choice = obj({ id: str({ min: 1, max: 255 }), name: str({ max: 1000 }) });

/** One value to choose, or a person. */
export type Choice = Static<typeof Choice>;

/** The value of a field. */
export const FieldValue = union([
	/** Of a `line`, `text`, `number`, `date`, `time` or `ticket`, as a person types it. */
	obj({ kind: lit("text"), text: str({ min: 1, max: 32_767 }) }),
	/** Of `words`. */
	obj({ kind: lit("words"), words: arr(str({ min: 1, max: 255, pattern: "^\\S+$" }), { min: 1, max: 50 }) }),
	/** Of a `choice`, of `choices` or of a `person`. */
	obj({ kind: lit("picked"), picked: arr(Choice, { min: 1, max: 50 }) }),
]);

/** The value of a field. */
export type FieldValue = Static<typeof FieldValue>;

const field = {
	id: str(),
	name: str(),
	kind: FieldKind,
	/** Jira refuses a ticket without it: it is required, and Jira has no value of its own for it. */
	required: bool(),
	/** The values that it takes for this type; `null`: Jira names none. */
	choices: nullable(arr(Choice)),
};

/** A field of a ticket type, as Jira has it. */
export const JiraField = obj(field);

/** A field of a ticket type, as Jira has it. */
export type JiraField = Static<typeof JiraField>;

/** A field of an open ticket that a person can change here. */
export const EditField = obj({ ...field, /** What Jira has. */ value: nullable(FieldValue) });

/** A field of an open ticket that a person can change here. */
export type EditField = Static<typeof EditField>;

/** Whether a person changes a field of an open ticket. */
export const FieldChange = union([
	/** Jira does not let this person, or nothing here can write it. */
	obj({ kind: lit("none") }),
	/** Only in Jira: Markdown can't hold all that its text has. */
	obj({ kind: lit("in-jira") }),
	obj({ kind: lit("here"), field: EditField }),
]);

/** Whether a person changes a field of an open ticket. */
export type FieldChange = Static<typeof FieldChange>;

/** All of one ticket. */
export const Details = obj({
	ticket: Ticket,
	/** Its page in Jira, `""` in the demo. */
	href: str(),
	epic: nullable(obj({ key: str(), name: str() })),
	/** The field that holds the epic; `null`: a person can't change it here. */
	epicField: nullable(EditField),
	/** `null`: its parent is an epic, or it has none. */
	parent: nullable(TicketRow),
	reporter: nullable(Person),
	created: EpochMs,
	description: arr(Block),
	subtasks: arr(TicketRow),
	links: arr(obj({ says: str(), ticket: TicketRow })),
	comments: arr(Comment),
	/** Whether its project is known to have customers: only then a comment can be a reply. */
	isServiceDesk: bool(),
	/** The newest first, at most 100. */
	history: arr(Change),
	/** In seconds; `null`: not set. */
	time: obj({ spent: nullable(int()), estimate: nullable(int()) }),
	transitions: arr(Transition),
	/**
	 * The other fields: those of Jira itself, then those that the settings show. `value` is `null` only for one of the
	 * settings that a person can fill in here.
	 */
	others: arr(obj({ id: str(), name: str(), value: nullable(ShownValue), change: FieldChange })),
	/** The session that was started for it here. */
	session: nullable(WorkspaceId),
});

/** All of one ticket. */
export type Details = Static<typeof Details>;

/** One ticket as it was read last. */
export const TicketNow = union([
	obj({ kind: lit("reading") }),
	obj({ kind: lit("failed"), trouble: Trouble }),
	/** `site`: the Jira that the details were read from. After a failed read it can be another one than the board has. */
	obj({ kind: lit("ticket"), site: str(), details: Details, at: EpochMs, trouble: nullable(Trouble) }),
]);

/** One ticket as it was read last. */
export type TicketNow = Static<typeof TicketNow>;

/**
 * What became of a press that writes to Jira. No write is repeated by itself. After `done`, `unknown` and `changed`
 * the board has the ticket as it was read again.
 */
export const Outcome = union([
	/**
	 * `isPublic`: only for a comment that is not what was asked for. `true`: an internal note that the customer reads, and
	 * only a person can take it back. `false`: a reply that did not go out as one.
	 */
	obj({ kind: lit("done"), isPublic: opt(bool()) }),
	/** Jira did not do it. `isNote`: it was an internal note, which the person can still write in Jira. */
	obj({ kind: lit("refused"), trouble: Trouble, isNote: opt(bool()) }),
	/** A comment was not sent: the ticket went to another project right before. */
	obj({ kind: lit("moved") }),
	/** The answer was lost: nobody knows whether Jira did it. */
	obj({ kind: lit("unknown") }),
	/** Somebody else changed the same thing, or the sprint or the column, in Jira meanwhile; nothing was written. */
	obj({ kind: lit("changed") }),
	/** Several ways lead into this column: press again with the `way` of one. */
	obj({ kind: lit("choose"), ways: arr(Transition) }),
	/** The only way needs fields that this page cannot fill. */
	obj({ kind: lit("needs"), fields: arr(str()) }),
	/** The card is in the column, but Jira did not take its place there, or nobody knows whether it did. */
	obj({ kind: lit("unplaced"), trouble: Trouble }),
	/**
	 * The new ticket is in Jira, but not where it was asked for: sending it again makes a second one. `trouble` is the
	 * first reason; `null`: there is no sprint, or the move into the column asks for a way or for fields.
	 */
	obj({ kind: lit("made"), key: str(), lacks: arr(oneOf("sprint", "column")), trouble: nullable(Trouble) }),
]);

/** What became of a press. */
export type Outcome = Static<typeof Outcome>;

/** The key of a ticket: it goes into addresses. */
export const Key = str({ max: 100, pattern: "^[A-Z][A-Z0-9_]*-[0-9]+$" });

/** An id of Jira that never stands in an address by itself: of a status, a priority or a person. */
export const Id = str({ min: 1, max: 200, pattern: "^[^/?#\\\\\\s]+$" });

/** An id of Jira that goes into addresses: digits only, so none can lead to another address, as `..` would. */
export const NumberId = str({ max: 20, pattern: "^[0-9]+$" });

/** The address of a Jira as `Setup` has it, `""` for the demo. */
export const Site = str({ max: 2000 });

/** A project by its id, which stays when Jira renames its key. Another site can have the same id. */
export const ProjectRef = obj({ site: Site, id: NumberId });

/** A project by its id. */
export type ProjectRef = Static<typeof ProjectRef>;

/** A column is named by all its statuses: a board can have many of them in one. */
export const ColumnId = str({ min: 1, max: 10_000, pattern: "^[^/?#\\\\\\s]+$" });

/** The place among the cards of a column: beside this ticket. */
const Beside = obj({ side: oneOf("before", "after"), key: Key });

/** A move of a card: into a column, to another place in its own column, or both. */
export const Move = obj({
	key: Key,
	column: ColumnId,
	/** The `id` of the status that the page saw: another one now is `changed`. */
	seen: Id,
	/** The transition that the person chose after `choose`. */
	way: nullable(Id),
	beside: nullable(Beside),
});

/** A move of a card. */
export type Move = Static<typeof Move>;

/** One field that the person changed; `was` is what the page saw. */
export const FieldEdit = union([
	obj({ kind: lit("summary"), was: str({ max: 1000 }), now: str({ min: 1, max: 255 }) }),
	obj({ kind: lit("labels"), was: arr(str()), now: arr(str({ min: 1, max: 255, pattern: "^\\S+$" }), { max: 50 }) }),
	/** By `id`. */
	obj({ kind: lit("priority"), was: nullable(str()), now: Id }),
	/** By `id`; `null`: nobody. */
	obj({ kind: lit("assignee"), was: nullable(str()), now: nullable(Id) }),
	obj({ kind: lit("points"), was: nullable(num()), now: nullable(num({ min: 0, max: 1000 })) }),
	obj({
		kind: lit("due"),
		was: nullable(str()),
		now: nullable(str({ pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" })),
	}),
]);

/** One field that the person changed. */
export type FieldEdit = Static<typeof FieldEdit>;

/** The title of a ticket, with the limit of Jira. */
export const Title = str({ min: 1, max: 255 });

/** The text of a ticket, as Markdown; `""`: none. */
export const Description = str({ max: 32_767 });

/** What a person changed of a ticket. */
export const Edit = union([
	FieldEdit,
	/**
	 * The title and the description together, in one write. `was`: the mark of `Words` in `description.ts`, so another title
	 * or text in Jira now is `changed`. What Markdown can't write stays below `text`.
	 */
	obj({ kind: lit("description"), was: str({ min: 1, max: 100 }), now: obj({ title: Title, text: Description }) }),
	/** Another field, or the epic, by the `id` of its `EditField`; `null`: it is empty. */
	obj({ kind: lit("field"), id: FieldId, was: nullable(FieldValue), now: nullable(FieldValue) }),
]);

/** What a person changed of a ticket. */
export type Edit = Static<typeof Edit>;

/** The id of a new ticket before Jira has one. Who asks for the ticket makes it, and stores it before it asks. */
export const DraftId = str({ min: 1, max: 64, pattern: "^[0-9a-f-]+$" });

/** A field with the value that a person gave it; `null`: it stays empty, whatever the settings fill in. */
export const FieldEntry = obj({ id: FieldId, value: nullable(FieldValue) });

/** A field with the value that a person gave it. */
export type FieldEntry = Static<typeof FieldEntry>;

/** A field of a new ticket: as Jira has it, with what the settings say. */
export const FormField = obj({
	...field,
	/** Whether "New ticket" shows it. A required one always shows. */
	shown: bool(),
	/** What the settings fill in, shown or not; `null`: nothing. */
	value: nullable(FieldValue),
});

/** A field of a new ticket. */
export type FormField = Static<typeof FormField>;

/** The form of a new ticket of one type. */
export const TicketForm = obj({
	type: TicketType,
	/**
	 * The first text of the description and what the title should say; `null`: the type has no description. `required`:
	 * Jira refuses a ticket whose description is empty once the hints are out.
	 */
	template: nullable(obj({ required: bool(), hint: str(), text: str() })),
	/** The field that holds the epic; `null`: the type has none. */
	epic: nullable(FormField),
	/**
	 * The other fields, without the title, the description, the epic and the sprint. A sprint or a parent that Jira
	 * requires is here all the same, as `other`: nothing here can fill it, and the form has to say so.
	 */
	fields: arr(FormField),
});

/** The form of a new ticket of one type. */
export type TicketForm = Static<typeof TicketForm>;

/** A new card. */
export const Fresh = obj({
	draft: DraftId,
	/** The project of the board when the form was opened: for another one or another site now nothing is made. */
	project: ProjectRef,
	column: ColumnId,
	/** The `id` of its type. */
	type: NumberId,
	summary: Title,
	/** With the hints of the template that are still in it: the server takes them out. */
	description: Description,
	/** The fields that the form showed. The settings fill in the others. */
	fields: arr(FieldEntry, { max: 100 }),
	/** The key of its epic. */
	epic: nullable(Key),
	/** The `id` of the sprint that the page showed (`null`: none): another one now is `changed`, and nothing is made. */
	sprint: nullable(NumberId),
});

/** A new card. */
export type Fresh = Static<typeof Fresh>;

// `seen` of the objects below: the page tells that a person has what they asked for, one time for each time that they
// open it or press "Read again". The savings report counts that, and no read: a page and the clock read by themselves too.

/** The setup and the boards, for owners only. */
export const Boards = jiraBoardPlugin.remote("boards", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { setup: Setup, list: BoardList },
	methods: {
		/** Reads the list again. */
		again: method(),
	},
});

/** One board, for owners only. The server reads Jira for it only while a page holds it. */
export const OneBoard = jiraBoardPlugin.remote("board", {
	version: 1,
	params: { board: NumberId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: { now: BoardNow },
	methods: {
		/** Reads the board again now, and answers whether it was read. */
		again: method(undefined, bool()),
		/** `person`: the first answer of `people` to an open choice. */
		seen: method(obj({ what: BoardSight })),
		// `site` is the one of the board, or of the open ticket, that the page showed. Two sites can have a ticket with the same key, so for another
		// one now nothing is sent: `other-site`.
		move: method(obj({ site: Site, move: Move }), Outcome),
		edit: method(obj({ site: Site, key: Key, edit: Edit }), Outcome),
		/** Without an `audience` it is for the team: only the box of a ticket names one. */
		comment: method(
			obj({ site: Site, key: Key, text: str({ min: 1, max: 30_000 }), audience: opt(Audience) }),
			Outcome,
		),
		create: method(Fresh, Outcome),
		/** The persons whom a ticket can be given to, by a part of their name; `""`: the first ones. */
		people: method(obj({ text: str({ max: 200 }) }), arr(Person)),
	},
});

/** The details of one ticket, for owners only. A write through `OneBoard` reads them again. */
export const OneTicket = jiraBoardPlugin.remote("ticket", {
	version: 1,
	params: { board: NumberId, key: Key },
	hostAddress: () => Server(),
	admission: obj({}),
	state: { now: TicketNow },
	methods: {
		/** Reads it again now, and answers whether it was read. */
		again: method(undefined, bool()),
		/** `agent`: another plugin took what `source` gave. */
		seen: method(obj({ by: By })),
		// `site` is the one of the details that the page showed: for a ticket of another one now both refuse.
		/** The session of this ticket: the one that is there, else a new one that gets the ticket as data. */
		start: method(obj({ site: Site }), obj({ session: WorkspaceId })),
		/** The ticket, read again now, in the form that another plugin of this Pi can take. */
		source: method(obj({ site: Site }), Source),
	},
});

/** The form of a new ticket as it was read last. */
export const FormNow = union([
	obj({ kind: lit("reading") }),
	obj({ kind: lit("failed"), trouble: Trouble }),
	/** `project`: the one that the form belongs to. It goes into `Fresh`. */
	obj({ kind: lit("form"), project: ProjectRef, form: TicketForm }),
]);

/** The form of a new ticket as it was read last. */
export type FormNow = Static<typeof FormNow>;

/** The form of "New ticket" for one type on a board, for owners only. */
export const OneForm = jiraBoardPlugin.remote("form", {
	version: 1,
	params: { board: NumberId, type: NumberId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: { now: FormNow },
	methods: { again: method(), seen: method() },
});

/** A project that the account sees, as a row of the settings. */
export const ProjectRow = obj({
	site: str(),
	id: str(),
	key: str(),
	name: str(),
	/** Who manages it: a `team` project has fields of its own. */
	style: oneOf("company", "team"),
	/** Whether this Pi may use it. */
	ticked: bool(),
	/** Rises with each change of its choices; 0: nobody changed any. */
	revision: int(),
});

/** A project that the account sees. */
export type ProjectRow = Static<typeof ProjectRow>;

/** The projects that the account sees. */
export const ProjectsNow = union([
	obj({ kind: lit("reading") }),
	obj({ kind: lit("failed"), trouble: Trouble }),
	obj({ kind: lit("projects"), projects: arr(ProjectRow), at: EpochMs }),
]);

/** The projects that the account sees. */
export type ProjectsNow = Static<typeof ProjectsNow>;

/** The three texts of a new ticket. A "feature" takes the one of the story, any other type the one of the task. */
export const TemplateName = oneOf("story", "bug", "task");

/** The text of a new ticket, the same for all projects. */
export const Template = obj({
	name: TemplateName,
	/** What the title should say. */
	hint: str(),
	text: str(),
	/** Whether a person changed it. */
	changed: bool(),
	revision: int(),
});

/** The text of a new ticket. */
export type Template = Static<typeof Template>;

/** One field in the settings of a project, for all its types. */
export const FieldRow = obj({
	id: str(),
	name: str(),
	kind: FieldKind,
	/** The values that each type with this field takes: `value` counts for all of them. `null`: Jira names none. */
	choices: nullable(arr(Choice)),
	/** Whether a card shows it; `null`: a card can't. */
	card: nullable(bool()),
	/** Whether the ticket beside the board shows it (`hides` and `others`); `null`: it always does. */
	ticket: nullable(bool()),
	/** Whether the account can change other fields of an open ticket, but not this one. */
	isReadOnly: bool(),
	/**
	 * For each type: `needed`, Jira refuses it without; `yes` and `no`, the choice; `none`, a new ticket of it does not
	 * have it. A field that only an open ticket has is `none` for all.
	 */
	form: arr(obj({ type: str(), state: oneOf("needed", "yes", "no", "none") })),
	/** What it is filled in with, for each type that has it. */
	value: nullable(FieldValue),
});

/** One field in the settings of a project. */
export type FieldRow = Static<typeof FieldRow>;

/** The settings of one project. */
export const ProjectSetup = obj({
	project: ProjectRow,
	types: arr(TicketType),
	fields: arr(FieldRow),
	/** Its statuses of the stage "done". The page asks only when there are several. */
	goals: arr(Status),
	/** The `id` of the one that finished work goes to; `null`: several, and nobody chose. */
	goal: nullable(str()),
});

/** The settings of one project. */
export type ProjectSetup = Static<typeof ProjectSetup>;

/** The settings of one project as they were read last. */
export const ProjectSetupNow = union([
	obj({ kind: lit("reading") }),
	obj({ kind: lit("failed"), trouble: Trouble }),
	obj({ kind: lit("setup"), setup: ProjectSetup }),
]);

/** The settings of one project as they were read last. */
export type ProjectSetupNow = Static<typeof ProjectSetupNow>;

/** One press in the settings of a project. */
export const SetupChange = union([
	obj({ kind: lit("card"), field: FieldId, on: bool() }),
	obj({ kind: lit("ticket"), field: FieldId, on: bool() }),
	obj({ kind: lit("form"), field: FieldId, type: NumberId, on: bool() }),
	obj({ kind: lit("value"), field: FieldId, value: nullable(FieldValue) }),
	/** "Finished work goes to". */
	obj({ kind: lit("goal"), status: NumberId }),
]);

/** One press in the settings of a project. */
export type SetupChange = Static<typeof SetupChange>;

/** What became of a change of the settings. `changed`: the page showed an older revision, and nothing was saved. */
export const Saved = oneOf("saved", "changed");

/** What became of a change of the settings. */
export type Saved = Static<typeof Saved>;

/** The projects to tick and the texts of new tickets, for owners only. */
export const JiraSettings = jiraBoardPlugin.remote("settings", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: {
		/** The name of the variable of the server that has the key; `null`: the demo needs none. Never the key itself. */
		key: nullable(str()),
		projects: ProjectsNow,
		templates: arr(Template),
	},
	methods: {
		/** Reads the projects again, and answers whether they were read. */
		again: method(undefined, bool()),
		seen: method(),
		/** Unticking a project keeps its choices. */
		tick: method(obj({ project: ProjectRef, on: bool(), revision: int() }), Saved),
		/** `null` brings the first text back. */
		write: method(obj({ name: TemplateName, text: nullable(Description), revision: int() }), Saved),
	},
});

/** The settings of one ticked project, for owners only. Its fields are read only while a page holds it. */
export const ProjectSettings = jiraBoardPlugin.remote("project-settings", {
	version: 1,
	params: { site: Site, project: NumberId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: { now: ProjectSetupNow },
	methods: {
		again: method(),
		/** The first answer of `people` to an open choice. */
		seen: method(),
		change: method(obj({ revision: int(), change: SetupChange }), Saved),
		/** The persons whom a ticket of the project can be given to, by a part of their name; `""`: the first ones. */
		people: method(obj({ text: str({ max: 200 }) }), arr(Person)),
	},
});
