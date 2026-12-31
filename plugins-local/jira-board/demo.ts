// The demo (`"way": "demo"`): a made-up Jira in the memory of the server, on which every action works. It has a workflow
// of its own, so that a move can also be refused, ask for a way or need a field, and its people move cards themselves.

import type { EpochMs } from "@earendil-works/pi-roam/v1";
import type { Created, Finished, FoundTicket, Linked, MadeTicket } from "./contract.server.ts";
import { DEMO_PROJECTS, EPICS, PEOPLE, PIER_EPICS, PIER_ROWS, type PierRow, ROWS, SAYINGS } from "./demo-data.ts";
import { demoWords } from "./description.ts";
import { localDay } from "./entered.ts";
import { Failure } from "./failure.ts";
import { sameValue } from "./field-value.ts";
import { type FirstPromptWrite, placeInBlocks, whyNot, withPart } from "./first-prompt-part.ts";
import type {
	Block,
	Board,
	BoardRef,
	Change,
	Choice,
	Column,
	Comment,
	Details,
	Edit,
	FieldEntry,
	FieldValue,
	Fresh,
	Hue,
	JiraField,
	Move,
	Outcome,
	Person,
	Priority,
	Span,
	Stage,
	Status,
	Ticket,
	TicketRow,
	TicketType,
	Transition,
	TypeMark,
	Why,
} from "./own.ts";
import type { PutOutcome } from "./own-first-prompt.ts";
import type {
	BoardRead,
	Gate,
	LostDraft,
	OpenField,
	Order,
	ProjectSeen,
	SeenTicket,
	SeenWords,
	Source,
	TicketWords,
	TypeFields,
} from "./source.ts";

const DAY = 24 * 60 * 60_000;

const time = (ms: number) => ms as EpochMs;

/** How long a change takes to answer, as over a network. */
const ANSWER_MS = 350;

/** How often somebody of the demo moves a card. */
const LIFE_MS = 45_000;

const status = (id: string, name: string, stage: Stage): Status => ({ id, name, stage });

const READY = status("1", "Ready", "new");
const PROGRESS = status("2", "In progress", "doing");
const CODE = status("3", "Code review", "doing");
const DESIGN = status("4", "Design review", "doing");
const TESTING = status("5", "Testing", "doing");
const RELEASE = status("6", "Ready to sail", "doing");
const DONE = status("7", "Done", "done");

const COLUMNS: Column[] = [
	{ id: "ready", name: "Ready", statuses: [READY], stage: "new", min: null, max: null },
	{ id: "progress", name: "In progress", statuses: [PROGRESS], stage: "doing", min: null, max: 8 },
	{ id: "review", name: "Review", statuses: [CODE, DESIGN], stage: "doing", min: null, max: 6 },
	{ id: "testing", name: "Testing", statuses: [TESTING], stage: "doing", min: 2, max: 8 },
	{ id: "release", name: "Ready to sail", statuses: [RELEASE], stage: "doing", min: null, max: null },
	{ id: "done", name: "Done", statuses: [DONE], stage: "done", min: null, max: null },
];

const PIER_TODO = status("11", "To Do", "new");
const PIER_DOING = status("12", "In Progress", "doing");
const PIER_REVIEW = status("13", "In Review", "doing");
const PIER_DONE = status("14", "Done", "done");

const PIER_COLUMNS: Column[] = [
	{ id: "todo", name: "To Do", statuses: [PIER_TODO], stage: "new", min: null, max: null },
	{ id: "doing", name: "In Progress", statuses: [PIER_DOING], stage: "doing", min: null, max: null },
	{ id: "review", name: "In Review", statuses: [PIER_REVIEW], stage: "doing", min: null, max: null },
	{ id: "done", name: "Done", statuses: [PIER_DONE], stage: "done", min: null, max: null },
];

const PRIORITIES: Priority[] = ["Highest", "High", "Medium", "Low", "Lowest"].map((name, at) => ({
	id: String(at + 1),
	name,
	level: at + 1,
}));

const MEDIUM: Priority = PRIORITIES[2] ?? { id: "3", name: "Medium", level: 3 };
const PIER_PRIORITIES: Priority[] = [MEDIUM];

/** The ids of the types: digits, as Jira has them. */
const TYPE_IDS: Readonly<Record<TypeMark, string>> = {
	epic: "1",
	feature: "2",
	story: "3",
	task: "4",
	bug: "5",
	subtask: "6",
	other: "7",
};

const typeOf = (mark: TypeMark): TicketType => ({
	id: TYPE_IDS[mark],
	name: mark[0]?.toUpperCase() + mark.slice(1),
	mark,
});

const TYPES: TicketType[] = (["story", "task", "bug", "feature"] as const).map(typeOf);
const PIER_TYPES: TicketType[] = (["task", "bug", "story"] as const).map(typeOf);

const PERSONS: Person[] = Object.entries(PEOPLE).map(([id, name]) => ({ id, name }));

const personOf = (id: string | null) => PERSONS.find((one) => one.id === id) ?? null;

const text = (words: string, marks: Span["marks"] = []): Span => ({ text: words, marks, href: "", as: "text" });

const BOARDS: BoardRef[] = [
	{ id: "1", name: "Tide app", project: { key: "TIDE", name: "Tide" }, style: "sprints" },
	{ id: "2", name: "Harbour support", project: { key: "TIDE", name: "Tide" }, style: "flow" },
	{ id: "3", name: "Harbour ops", project: { key: "PIER", name: "Pier" }, style: "flow" },
];

const ACTIVE_SPRINT = { id: "42", name: "Sprint 42 · Spring tide", state: "active" } as const;
const NEXT_SPRINT = { id: "43", name: "Sprint 43 · Low water", state: "future" } as const;

const FREE = { required: false, choices: null } as const;
const EPIC: JiraField = { id: "parent", name: "Epic", kind: "ticket", ...FREE };
const ASSIGNEE: JiraField = { id: "assignee", name: "Assignee", kind: "person", ...FREE };
const LABELS: JiraField = { id: "labels", name: "Labels", kind: "words", ...FREE };
const DUE: JiraField = { id: "duedate", name: "Due date", kind: "date", ...FREE };
const POINTS: JiraField = { id: "points", name: "Story points", kind: "number", ...FREE };
const PRIORITY: JiraField = {
	id: "priority",
	name: "Priority",
	kind: "choice",
	required: false,
	choices: PRIORITIES.map(({ id, name }) => ({ id, name })),
};
/** A field that Jira wants for a bug: the demo shows what a form does with one. */
const PIER_OF_BUG: JiraField = {
	id: "pier",
	name: "Affected pier",
	kind: "choice",
	required: true,
	choices: [
		{ id: "north", name: "North pier" },
		{ id: "south", name: "South pier" },
	],
};
/** Only an open ticket has it. */
const RELEASE_FIELD: OpenField = {
	id: "fixVersions",
	name: "Fix version",
	kind: "choices",
	isReadOnly: false,
};
const RELEASES: Choice[] = ["4.2", "4.3"].map((name) => ({ id: name, name }));
const RELEASE_OF_TICKET: JiraField = {
	id: RELEASE_FIELD.id,
	name: RELEASE_FIELD.name,
	kind: RELEASE_FIELD.kind,
	required: false,
	choices: RELEASES,
};

/** A field of an open ticket with the choices `picked`. */
const pickedIn = (field: JiraField, picked: readonly Choice[]): Details["others"][number] => ({
	id: field.id,
	name: field.name,
	value: picked.length === 0 ? null : { kind: "text", text: picked.map(({ name }) => name).join(", ") },
	change: {
		kind: "here",
		field: { ...field, value: picked.length === 0 ? null : { kind: "picked", picked: [...picked] } },
	},
});
/** What a flagged ticket needs before it is done. */
const REASON: JiraField = { id: "reason", name: "Reason", kind: "line", required: true, choices: null };

/** What the demo keeps of a ticket beside its card. `others`: the fields that no card has. */
type Kept = {
	ticket: Ticket;
	details: Omit<Details, "ticket" | "transitions" | "epic" | "epicField">;
	others?: Details["others"];
};

/** The made-up Jira. */
export class DemoJira implements Source {
	readonly #allows: Gate;
	/** In the order of the rank. */
	#tide: Kept[] = ROWS.map((row, at) => keptOf(row, at));
	#pier: Kept[] = PIER_ROWS.map((row, at) => pierKeptOf(row, at));
	#tideNext = ROWS.length + 20;
	#pierNext = PIER_ROWS.length + 10;
	#lifeAt = Date.now();
	#changedAt = Date.now();
	/** The new tickets by the name of their draft, and the web links by their ticket. */
	readonly #drafts = new Map<string, string>();
	readonly #links = new Map<string, Map<string, { readonly title: string; readonly url: string }>>();

	/** `allows` is asked right before each write, as the client of a real Jira does. */
	constructor(allows: Gate = async () => true) {
		this.#allows = allows;
	}

	async boards(): Promise<readonly BoardRef[]> {
		return BOARDS;
	}

	async board(id: string): Promise<BoardRead> {
		const found = BOARDS.find((one) => one.id === id);
		if (found === undefined) throw new Failure("gone");
		const ref = { ...found, project: { site: "", id: id === "3" ? "2" : "1", ...found.project } };
		if (id === "3") return { board: this.#pierBoard(ref), partial: false };
		const now = Date.now();
		// The second board has the bugs only.
		const tickets = this.#tide.map(({ ticket }) => ticket).filter((one) => id === "1" || one.type.mark === "bug");
		const board: Board = {
			...ref,
			columns: COLUMNS,
			tickets,
			epics: epicsOf(EPICS, tickets),
			types: id === "2" ? [typeOf("bug")] : TYPES,
			priorities: PRIORITIES,
			sprint:
				ref.style === "flow"
					? null
					: {
							...ACTIVE_SPRINT,
							goal: "A family books, pays and boards without a counter.",
							start: time(now - 9 * DAY),
							end: time(now + 5 * DAY),
						},
			doneDays: ref.style === "flow" ? 14 : null,
			can: { rank: true, points: true, priority: true },
			me: personOf("mo"),
		};
		return { board, partial: false };
	}

	#pierBoard(ref: Pick<Board, "id" | "name" | "project" | "style">): Board {
		const tickets = this.#pier.map(({ ticket }) => ticket);
		return {
			...ref,
			columns: PIER_COLUMNS,
			tickets,
			epics: epicsOf(PIER_EPICS, tickets),
			types: PIER_TYPES,
			priorities: PIER_PRIORITIES,
			sprint: null,
			doneDays: 14,
			can: { rank: true, points: false, priority: false },
			me: personOf("mo"),
		};
	}

	async changes(last: Board, since: number): Promise<Board | undefined> {
		if (Date.now() - this.#lifeAt > LIFE_MS) this.#live();
		if (this.#changedAt < since) return last;
		// As with Jira: a new rank alone is no change of a ticket, so nobody hears of it here.
		const { board } = await this.board(last.id);
		const known = new Set(last.tickets);
		const isSame = board.tickets.length === known.size && board.tickets.every((ticket) => known.has(ticket));
		return isSame ? last : undefined;
	}

	async ticket(board: Board, key: string): Promise<Ticket | undefined> {
		// Another project has no card on this board.
		return isPier(key) === (board.id === "3") ? this.#kept(key)?.ticket : undefined;
	}

	/** As in Jira, a ticket of another project opens beside each board. */
	async details(_board: Board, key: string, fields: readonly string[] = []): Promise<Details> {
		const { ticket, details, others = [] } = this.#find(key);
		const epicMap = epicsAt(key);
		const epic = ticket.epic === null ? undefined : epicMap[ticket.epic];
		return {
			...details,
			ticket,
			epic: epic === undefined || ticket.epic === null ? null : { key: ticket.epic, name: epic.name },
			epicField: { ...EPIC, value: ticket.epic === null ? null : { kind: "text", text: ticket.epic } },
			transitions: waysOf(ticket),
			others: others.filter(({ id }) => fields.includes(id)),
		};
	}

	async editable(_board: Board, key: string): Promise<TicketWords> {
		const { ticket, details } = this.#find(key);
		return { key: ticket.key, type: ticket.type, words: demoWords(ticket.summary, details.description) };
	}

	async people(_board: Board, part: string): Promise<readonly Person[]> {
		return PERSONS.filter(({ name }) => name.toLowerCase().includes(part.trim().toLowerCase()));
	}

	async move(_board: Board, { key, column, seen, way, beside }: Move): Promise<Outcome> {
		await answerTime();
		const columns = isPier(key) ? PIER_COLUMNS : COLUMNS;
		const kept = this.#find(key);
		const { ticket } = kept;
		if (!(await this.#isAllowed([key, ...(beside === null ? [] : [beside.key])]))) return refused("not-ticked");
		if (ticket.status.id !== seen) return { kind: "changed" };
		// With a `way` the person chose another status, which can be one of the same column.
		if (way !== null || ticket.column !== column) {
			const its = columns.find((one) => one.id === column)?.statuses ?? [];
			const ways = waysOf(ticket).filter(({ status: to }) => its.some(({ id }) => id === to.id));
			const chosen = way === null && ways.length === 1 ? ways[0] : ways.find(({ id }) => id === way);
			if (ways.length === 0 || (way !== null && chosen === undefined)) return refused("no-way");
			if (chosen === undefined) return { kind: "choose", ways };
			if (chosen.needs.length > 0) return { kind: "needs", fields: chosen.needs };
			this.#set(kept, statusIn(columns, chosen.status), "status", ticket.status.name, chosen.status.name, ME);
		}
		if (beside !== null) {
			const rest = this.#listOf(key).filter((one) => one !== kept);
			const at = rest.findIndex((one) => one.ticket.key === beside.key);
			if (at < 0) {
				const trouble = new Failure("gone").trouble;
				return kept.ticket.status.id === seen ? { kind: "refused", trouble } : { kind: "unplaced", trouble };
			}
			this.#setList(key, rest.toSpliced(beside.side === "before" ? at : at + 1, 0, kept));
			this.#changedAt = Date.now();
		}
		return { kind: "done" };
	}

	async edit(_board: Board, key: string, edit: Edit): Promise<Outcome> {
		await answerTime();
		const kept = this.#find(key);
		const { ticket } = kept;
		if (!(await this.#isAllowed([key]))) return refused("not-ticked");
		const priorities = isPier(key) ? PIER_PRIORITIES : PRIORITIES;
		switch (edit.kind) {
			case "summary":
				if (ticket.summary !== edit.was) return { kind: "changed" };
				this.#set(kept, { summary: edit.now }, "summary", ticket.summary, edit.now, ME);
				break;
			case "labels":
				if (ticket.labels.join(" ") !== edit.was.join(" ")) return { kind: "changed" };
				this.#set(kept, { labels: [...edit.now] }, "labels", ticket.labels.join(" "), edit.now.join(" "), ME);
				break;
			case "priority": {
				if ((ticket.priority?.id ?? null) !== edit.was) return { kind: "changed" };
				const priority = priorities.find(({ id }) => id === edit.now);
				if (priority === undefined) return refused("refused");
				this.#set(kept, { priority }, "priority", ticket.priority?.name ?? "", priority.name, ME);
				break;
			}
			case "assignee": {
				if ((ticket.assignee?.id ?? null) !== edit.was) return { kind: "changed" };
				const assignee = personOf(edit.now);
				this.#set(kept, { assignee }, "assignee", ticket.assignee?.name ?? "", assignee?.name ?? "", ME);
				break;
			}
			case "points":
				if (ticket.points !== edit.was) return { kind: "changed" };
				this.#set(kept, { points: edit.now }, "points", String(ticket.points ?? ""), String(edit.now ?? ""), ME);
				break;
			case "due":
				if (ticket.due !== edit.was) return { kind: "changed" };
				this.#set(kept, { due: edit.now }, "due", ticket.due ?? "", edit.now ?? "", ME);
				break;
			case "field": {
				const { id, was, now } = edit;
				if (id === EPIC.id) {
					if (!sameValue(ticket.epic === null ? null : { kind: "text", text: ticket.epic }, was))
						return { kind: "changed" };
					const epic = now?.kind === "text" ? now.text : null;
					if (epic !== null && epicsAt(key)[epic] === undefined) return refused("gone");
					this.#set(kept, { epic }, "Epic", ticket.epic ?? "", epic ?? "", ME);
					break;
				}
				const others = kept.others ?? [];
				const { name, change } = others.find((one) => one.id === id) ?? {};
				if (name === undefined || change?.kind !== "here") return refused("rights");
				if (!sameValue(change.field.value, was)) return { kind: "changed" };
				if (now === null && change.field.required) return { kind: "needs", fields: [name] };
				const picked = now?.kind === "picked" ? now.picked : [];
				kept.others = others.map((one) => (one.id === id ? pickedIn(change.field, picked) : one));
				this.#set(kept, {}, name, "", picked.map((one) => one.name).join(", "), ME);
				break;
			}
			case "description": {
				const words = demoWords(ticket.summary, kept.details.description);
				if (words.mark !== edit.was) return { kind: "changed" };
				const { title, description } = words.put(edit.now);
				kept.details = { ...kept.details, description: description as Block[] };
				if (title === ticket.summary) this.#touch(kept, {});
				else this.#set(kept, { summary: title }, "summary", ticket.summary, title, ME);
				break;
			}
		}
		return { kind: "done" };
	}

	async comment(key: string, words: string): Promise<Outcome> {
		await answerTime();
		const kept = this.#find(key);
		if (!(await this.#isAllowed([key]))) return refused("not-ticked");
		const body: Block[] = words.split(/\n{2,}/).map((part) => ({ kind: "text", depth: 0, spans: [text(part)] }));
		const comment: Comment = { id: crypto.randomUUID(), by: ME, at: time(Date.now()), body };
		kept.details = { ...kept.details, comments: [...kept.details.comments, comment] };
		this.#touch(kept, { comments: kept.details.comments.length });
		return { kind: "done" };
	}

	async firstPrompt(key: string, { text: markdown, to }: FirstPromptWrite): Promise<PutOutcome> {
		await answerTime();
		const kept = this.#find(key);
		if (!(await this.#isAllowed([key]))) return refused("not-ticked");
		const part = blocksOf(markdown);
		const { comments, description } = kept.details;
		if (to.kind === "comment") {
			const comment: Comment = { id: crypto.randomUUID(), by: ME, at: time(Date.now()), body: part };
			kept.details = { ...kept.details, comments: [...comments, comment] };
			this.#touch(kept, { comments: kept.details.comments.length });
			return { kind: "done" };
		}
		const place = placeInBlocks(description);
		const not = whyNot(place, description, part, to.was);
		if (not !== undefined) return { kind: not === "there" ? "done" : not };
		kept.details = { ...kept.details, description: withPart(description, place, part) };
		this.#set(kept, {}, "description", "", "", ME);
		return { kind: "done" };
	}

	/** As in Jira, a ticket begins in the first status, and the workflow has to have a way from there. */
	async create(board: Board, { column, type, summary, description, epic, fields }: Fresh) {
		await answerTime();
		if (!board.types.some(({ id }) => id === type)) return { outcome: refused("refused"), key: "" };
		const made = await this.#add({ project: board.project.id, type, title: summary, description, epic, fields });
		if (made.kind === "refused") return { outcome: made, key: "" };
		if (made.kind === "needs")
			return { outcome: { kind: "needs" as const, fields: made.fields.map(({ name }) => name) }, key: "" };
		const { key, status: seen } = made.kept.ticket;
		const moved = await this.move(board, { key, column, seen: seen.id, way: null, beside: null });
		if (moved.kind === "done") return { outcome: moved, key };
		const trouble = moved.kind === "refused" ? moved.trouble : null;
		return { outcome: { kind: "made" as const, key, lacks: ["column" as const], trouble }, key };
	}

	async projects(): Promise<readonly ProjectSeen[]> {
		return DEMO_PROJECTS;
	}

	async types(project: string): Promise<readonly TypeFields[]> {
		const rest = { description: "optional", epic: EPIC, requestType: null } as const;
		if (project === PIER)
			return PIER_TYPES.map((type) => ({ type, ...rest, fields: [ASSIGNEE, LABELS], points: null }));
		return TYPES.map((type) => {
			const own = type.mark === "bug" ? [PIER_OF_BUG] : type.mark === "task" ? [] : [POINTS];
			return {
				...{ type, ...rest, fields: [PRIORITY, ASSIGNEE, LABELS, DUE, ...own] },
				points: own.includes(POINTS) ? POINTS.id : null,
			};
		});
	}

	async openFields(project: string) {
		return project === PIER ? [] : [RELEASE_FIELD];
	}

	async goals(project: string): Promise<readonly Status[]> {
		return [project === PIER ? PIER_DONE : DONE];
	}

	async peopleOf(_project: string, part: string): Promise<readonly Person[]> {
		return PERSONS.filter(({ name }) => name.toLowerCase().includes(part.trim().toLowerCase()));
	}

	async epics(project: string, part: string) {
		return Object.entries(project === PIER ? PIER_EPICS : EPICS)
			.map(([key, { name }]) => ({ key, name }))
			.filter(({ name }) => name.toLowerCase().includes(part.trim().toLowerCase()));
	}

	async sprints(project: string) {
		return project === PIER ? [] : [ACTIVE_SPRINT, NEXT_SPRINT];
	}

	async tickets(keys: readonly string[]): Promise<readonly (SeenTicket | undefined)[]> {
		return keys.map((key) => {
			const kept = this.#kept(key);
			return kept === undefined ? undefined : seenOf(kept);
		});
	}

	async words(key: string): Promise<SeenWords | undefined> {
		const kept = this.#kept(key);
		if (kept === undefined) return undefined;
		const { ticket, details } = kept;
		const its = { project: projectOf(key), key, title: ticket.summary, labels: ticket.labels };
		return { ...its, description: details.description, pictures: 0, comments: details.comments.length };
	}

	async search({ text: words, match, projects }: Parameters<Source["search"]>[0]): Promise<readonly SeenTicket[]> {
		const asked = words
			.toLowerCase()
			.split(/\s+/)
			.filter((word) => word !== "");
		const isFound = ({ ticket: { key, summary } }: Kept) => {
			const title = summary.toLowerCase();
			if (match === "any") return asked.some((word) => title.includes(word));
			return asked.every((word) => title.includes(word) || key.toLowerCase() === word);
		};
		return [...this.#tide, ...this.#pier]
			.filter((kept) => projects.includes(projectOf(kept.ticket.key)) && isFound(kept))
			.sort((a, b) => b.ticket.updated - a.ticket.updated)
			.slice(0, SEARCH_MAX)
			.map(seenOf);
	}

	async linked(links: readonly string[]) {
		return links.flatMap((link) =>
			[...this.#links].flatMap(([key, its]) => (its.has(link) ? [{ link, seen: seenOf(this.#find(key)) }] : [])),
		);
	}

	async account(): Promise<string> {
		return ACCOUNT;
	}

	/** The memory of the demo is never late, so a draft that is not there was not made. */
	async made({ property, id, account }: LostDraft): Promise<MadeTicket> {
		const key = this.#drafts.get(`${property} ${id}`);
		if (key !== undefined) return { kind: "found", key, href: "" };
		return account === ACCOUNT ? { kind: "none" } : { kind: "unsure" };
	}

	async make({ draft, account, sprint, ...order }: Order): Promise<Created> {
		await answerTime();
		if (account !== ACCOUNT) return refused("other-account");
		const made = await this.#add(order);
		if (made.kind !== "made") return made;
		const { key } = made.kept.ticket;
		this.#drafts.set(`${draft.property} ${draft.id}`, key);
		// Its board shows every ticket, so the sprint has only to be one of the project.
		const isThere = sprint === null || (await this.sprints(order.project)).some(({ id }) => id === sprint);
		return { kind: "done", key, href: "", sprint: isThere ? null : new Failure("gone").trouble };
	}

	/** Straight to "done", or first to the last status before it, as far as the workflow has a way. */
	async finish(key: string, goal: string | null, fields: readonly FieldEntry[]): Promise<Finished> {
		const kept = this.#find(key);
		const columns = isPier(key) ? PIER_COLUMNS : COLUMNS;
		for (;;) {
			await answerTime();
			const { ticket } = kept;
			const { status: from } = ticket;
			if (from.stage === "done") return { kind: "done", status: from };
			const ways = waysOf(ticket).filter(({ id }) => !id.startsWith("back"));
			const way =
				ways.find(({ status: to }) => (goal === null ? to.stage === "done" : to.id === goal)) ?? ways.at(-1);
			if (way === undefined) return { kind: "stands", status: from, why: "no-way" };
			const isFilled = fields.some(({ id, value }) => id === REASON.id && value !== null);
			if (way.needs.length > 0 && !isFilled) return { kind: "needs", status: from, fields: [REASON] };
			if (!(await this.#isAllowed([key]))) return refused("not-ticked");
			this.#set(kept, statusIn(columns, way.status), "status", from.name, way.status.name, ME);
		}
	}

	async link(key: string, { id, title, url }: Parameters<Source["link"]>[1]): Promise<Linked> {
		await answerTime();
		this.#find(key);
		if (!(await this.#isAllowed([key]))) return refused("not-ticked");
		const its = this.#links.get(key) ?? new Map();
		this.#links.set(key, its.set(id, { title, url }));
		return { kind: "done" };
	}

	/** Makes a ticket in the first status. Without a value that Jira wants, or with one that it does not have, it makes none. */
	async #add({ project, type, title, description, epic, fields }: Omit<Order, "draft" | "account" | "sprint">) {
		const its = (await this.types(project)).find((one) => one.type.id === type);
		if (its === undefined) return refused("refused");
		const given = new Map(fields.flatMap(({ id, value }) => (value === null ? [] : [[id, value] as const])));
		const missing = its.fields.filter(({ id, required }) => required && !given.has(id));
		if (missing.length > 0) return { kind: "needs" as const, fields: missing };
		const picked = given.get(PIER_OF_BUG.id);
		const pier = PIER_OF_BUG.choices?.find(({ id }) => picked?.kind === "picked" && picked.picked[0]?.id === id);
		if (picked !== undefined && pier === undefined) return refused("refused");
		if (epic !== null && epicsAt(epic)[epic] === undefined) return refused("gone");
		if (!(await this.#allows(project)) || (epic !== null && !(await this.#isAllowed([epic]))))
			return refused("not-ticked");
		const row = { at: 0, who: null, epic, labels: [], summary: title, days: 0 } as const;
		const { mark } = its.type;
		const kept =
			project === PIER
				? pierKeptOf({ ...row, type: mark as PierRow["type"] }, this.#pierNext++)
				: keptOf({ ...row, type: mark, level: 3, points: null }, this.#tideNext++);
		const now = time(Date.now());
		kept.ticket = { ...kept.ticket, ...cardOf(given), since: now, updated: now };
		if (pier !== undefined) kept.others = [...(kept.others ?? []), pickedIn(PIER_OF_BUG, [pier])];
		kept.details = {
			...kept.details,
			...{ comments: [], history: [], subtasks: [], links: [], description: blocksOf(description) },
		};
		const { key } = kept.ticket;
		this.#setList(key, [...this.#listOf(key), kept]);
		this.#changedAt = Date.now();
		return { kind: "made" as const, kept };
	}

	/** Whether the projects of all these tickets are ticked now. */
	async #isAllowed(keys: readonly string[]): Promise<boolean> {
		const answers = await Promise.all(keys.map((key) => this.#allows(projectOf(key))));
		return answers.every((one) => one);
	}

	/** Somebody else moves a card one column on. */
	#live(): void {
		this.#lifeAt = Date.now();
		const ready = this.#tide.filter(({ ticket }) => ticket.assignee?.id !== "mo" && ticket.status.stage !== "done");
		const kept = ready[Math.floor(Math.random() * ready.length)];
		if (kept === undefined) return;
		const way = waysFrom(kept.ticket).find(({ needs, id }) => needs.length === 0 && !id.startsWith("back"));
		if (way === undefined) return;
		const by = kept.ticket.assignee ?? ME;
		this.#set(kept, statusIn(COLUMNS, way.status), "status", kept.ticket.status.name, way.status.name, by);
	}

	/** The tickets of the project of `key`. */
	#listOf(key: string): Kept[] {
		return isPier(key) ? this.#pier : this.#tide;
	}

	#setList(key: string, next: Kept[]): void {
		if (isPier(key)) this.#pier = next;
		else this.#tide = next;
	}

	#kept(key: string): Kept | undefined {
		return this.#listOf(key).find(({ ticket }) => ticket.key === key);
	}

	#find(key: string): Kept {
		const kept = this.#kept(key);
		if (kept === undefined) throw new Failure("gone");
		return kept;
	}

	#set(kept: Kept, now: Partial<Ticket>, field: string, from: string, to: string, by: Person | null): void {
		const change: Change = { id: crypto.randomUUID(), by, at: time(Date.now()), field, from, to };
		kept.details = { ...kept.details, history: [change, ...kept.details.history] };
		this.#touch(kept, now);
	}

	#touch(kept: Kept, now: Partial<Ticket>): void {
		this.#changedAt = Date.now();
		kept.ticket = { ...kept.ticket, ...now, updated: time(this.#changedAt) };
	}
}

const ME = personOf("mo");

const answerTime = () => new Promise((done) => setTimeout(done, ANSWER_MS));

const refused = (why: Why) => ({ kind: "refused", trouble: { why, detail: "" } }) as const;

/** The id of the project Pier; the other one is Tide. */
const PIER = "2";

const isPier = (key: string) => key.startsWith("PIER-");

const projectOf = (key: string) => (isPier(key) ? PIER : "1");

const epicsAt = (key: string) => (isPier(key) ? PIER_EPICS : EPICS);

const waysOf = (ticket: Ticket) => (isPier(ticket.key) ? pierWaysFrom(ticket) : waysFrom(ticket));

/** The one account of the demo. */
const ACCOUNT = "demo";

const SEARCH_MAX = 20;

const seenOf = ({ ticket: { key, summary, type, status: now, priority } }: Kept): SeenTicket => ({
	project: projectOf(key),
	ticket: { key, href: "", title: summary, type, status: now, priority: priority?.name ?? "" } satisfies FoundTicket,
});

/** What the fields of a new ticket put on its card. */
function cardOf(given: ReadonlyMap<string, FieldValue>): Partial<Ticket> {
	const textIn = (id: string) => {
		const value = given.get(id);
		return value?.kind === "text" ? value.text : undefined;
	};
	const pickedIn = (id: string) => {
		const value = given.get(id);
		return value?.kind === "picked" ? value.picked[0]?.id : undefined;
	};
	const priority = PRIORITIES.find(({ id }) => id === pickedIn(PRIORITY.id));
	const labels = given.get(LABELS.id);
	const points = textIn(POINTS.id);
	return {
		...(priority === undefined ? {} : { priority }),
		...(labels?.kind === "words" ? { labels: [...labels.words] } : {}),
		...(points === undefined ? {} : { points: Number(points) }),
		assignee: personOf(pickedIn(ASSIGNEE.id) ?? null),
		due: textIn(DUE.id) ?? null,
	};
}

/** The few forms of Markdown that a text of a new ticket has: headings, lists and lines. */
const blocksOf = (markdown: string): Block[] =>
	markdown.split("\n").flatMap((line): Block[] => {
		if (line.trim() === "") return [];
		const heading = /^(#{1,6})\s+(.*)$/.exec(line);
		if (heading !== null)
			return [{ kind: "heading", level: heading[1]?.length ?? 1, spans: [text(heading[2] ?? "")] }];
		const item = /^\s*(?:[-*+]|(\d+\.))\s+(.*)$/.exec(line);
		if (item !== null) return [{ kind: "item", depth: 0, mark: item[1] ?? "", spans: [text(item[2] ?? "")] }];
		return [{ kind: "text", depth: 0, spans: [text(line)] }];
	});

const epicsOf = (map: Readonly<Record<string, { readonly name: string; readonly hue: Hue }>>, tickets: Ticket[]) =>
	Object.entries(map).map(([key, { name, hue }]) => {
		const its = tickets.filter((one) => one.epic === key);
		const done = its.filter((one) => one.status.stage === "done").length;
		return { key, name, hue, stage: "doing" as const, done, all: its.length };
	});

/** What a new status changes on a card. */
const statusIn = (columns: readonly Column[], to: Status) => ({
	status: to,
	column: columns.find(({ statuses }) => statuses.some(({ id }) => id === to.id))?.id ?? "",
	since: time(Date.now()),
});

/**
 * The workflow: one step on or any step back. From Ready there is no way to Testing and later, the review has two
 * statuses, and a flagged ticket needs a reason before it is done.
 */
function waysFrom({ status: now, flagged }: Ticket): Transition[] {
	const all = [READY, PROGRESS, CODE, DESIGN, TESTING, RELEASE, DONE];
	const at = all.indexOf(all.find(({ id }) => id === now.id) ?? READY);
	return all.flatMap((to, place): Transition[] => {
		if (to.id === now.id) return [];
		const isBack = place < at;
		if (!isBack && now === READY && place > 3) return [];
		const needs = to === DONE && flagged ? ["Reason"] : [];
		return [
			{ id: `${isBack ? "back" : "on"}-${to.id}`, name: isBack ? `Back to ${to.name}` : to.name, status: to, needs },
		];
	});
}

function pierWaysFrom({ status: now }: Ticket): Transition[] {
	const all = [PIER_TODO, PIER_DOING, PIER_REVIEW, PIER_DONE];
	return all
		.filter((to) => to.id !== now.id)
		.map((to) => ({ id: `pier-${to.id}`, name: to.name, status: to, needs: [] }));
}

function commentsFor(key: string, count: number, created: number, now: number, at: number): Comment[] {
	return Array.from({ length: count }, (_, step): Comment => {
		const words = SAYINGS[(at + step) % SAYINGS.length] ?? "";
		return {
			id: `${key}-c${step}`,
			by: PERSONS[(at + step) % PERSONS.length] ?? null,
			at: time(created + ((step + 1) * (now - created)) / (count + 1)),
			body: [{ kind: "text", depth: 0, spans: [text(words)] }],
		};
	});
}

/** The ticket of a Tide row, with details that fit to it. */
function keptOf(row: (typeof ROWS)[number], at: number): Kept {
	const now = Date.now();
	const key = `TIDE-${at + 11}`;
	const since = now - row.days * DAY - ((at * 47) % 600) * 60_000;
	const its = COLUMNS[row.at]?.statuses[row.at === 2 && at % 3 === 0 ? 1 : 0] ?? READY;
	const [done, all] = row.subtasks ?? [0, 0];
	const others = ROWS.length;
	const created = since - (6 + (at % 5)) * DAY;
	const by = (step: number) => PERSONS[(at + step) % PERSONS.length] ?? null;
	const comments = commentsFor(key, row.comments ?? 0, created, now, at);
	const ticket: Ticket = {
		key,
		summary: row.summary,
		type: typeOf(row.type),
		...statusIn(COLUMNS, its),
		since: time(since),
		priority: PRIORITIES[row.level - 1] ?? null,
		assignee: personOf(row.who),
		points: row.points,
		labels: [...row.labels],
		epic: row.epic,
		subtasks: row.subtasks === undefined ? null : { done, all },
		flagged: row.flagged ?? false,
		due: row.due === undefined ? null : localDay(new Date(now + row.due * DAY).toISOString()),
		comments: comments.length,
		links: row.links ?? 0,
		updated: time(Math.max(since, comments.at(-1)?.at ?? 0)),
	};
	return {
		ticket,
		details: {
			href: "",
			parent: null,
			reporter: by(3),
			created: time(created),
			description: descriptionOf(row.summary, row.type),
			subtasks: Array.from({ length: all }, (_, step): TicketRow => {
				const its = step < done ? DONE : step === done ? PROGRESS : READY;
				const name = STEPS[step % STEPS.length] ?? "";
				return { key: `TIDE-${200 + at * 10 + step}`, summary: name, type: typeOf("subtask"), status: its };
			}),
			links: Array.from({ length: row.links ?? 0 }, (_, step) => {
				const other = (at + 7 * (step + 1)) % others;
				const found = ROWS[other];
				return {
					says: step % 2 === 0 ? "blocks" : "relates to",
					ticket: {
						key: `TIDE-${other + 11}`,
						summary: found?.summary ?? "",
						type: typeOf(found?.type ?? "task"),
						status: COLUMNS[found?.at ?? 0]?.statuses[0] ?? READY,
					},
				};
			}),
			comments,
			isServiceDesk: false,
			history: [
				{ id: `${key}-h2`, by: by(1), at: time(since), field: "status", from: "Ready", to: its.name },
				{
					id: `${key}-h1`,
					by: by(3),
					at: time(created + DAY),
					field: "assignee",
					from: "",
					to: personOf(row.who)?.name ?? "",
				},
			],
			time: { spent: row.points === null ? null : row.points * 5400, estimate: (row.points ?? 1) * 7200 },
			others: [],
			session: null,
		},
		others: [pickedIn(RELEASE_OF_TICKET, at % 3 === 0 ? RELEASES.slice(0, 1) : [])],
	};
}

/** The ticket of a Harbour ops row: sparse Kanban data with no points, no due date, and Medium priority. */
function pierKeptOf(row: PierRow, at: number): Kept {
	const now = Date.now();
	const key = `PIER-${at + 10}`;
	const since = now - row.days * DAY - ((at * 37) % 480) * 60_000;
	const its = PIER_COLUMNS[row.at]?.statuses[0] ?? PIER_TODO;
	const created = since - (3 + (at % 6)) * DAY;
	const by = (step: number) => PERSONS[(at + step) % PERSONS.length] ?? null;
	const comments = commentsFor(key, row.comments ?? 0, created, now, at);
	const ticket: Ticket = {
		key,
		summary: row.summary,
		type: typeOf(row.type),
		...statusIn(PIER_COLUMNS, its),
		since: time(since),
		priority: MEDIUM,
		assignee: personOf(row.who),
		points: null,
		labels: [...row.labels],
		epic: row.epic,
		subtasks: null,
		flagged: false,
		due: null,
		comments: comments.length,
		links: 0,
		updated: time(Math.max(since, comments.at(-1)?.at ?? 0)),
	};
	return {
		ticket,
		details: {
			href: "",
			parent: null,
			reporter: by(2),
			created: time(created),
			description: [{ kind: "text", depth: 0, spans: [text(`${row.summary}.`)] }],
			subtasks: [],
			links: [],
			comments,
			isServiceDesk: false,
			history: [{ id: `${key}-h1`, by: by(1), at: time(since), field: "status", from: "To Do", to: its.name }],
			time: { spent: null, estimate: null },
			others: [],
			session: null,
		},
	};
}

const STEPS = [
	"Draw the screen for a small phone",
	"Write the call to the booking service",
	"Keep the answer on the phone",
	"Try it on the car deck",
	"Words in five languages",
	"Tell the crew",
	"Measure it for a week",
	"Clear the old way away",
	"Ask two families to try it",
];

function descriptionOf(summary: string, type: TypeMark): Block[] {
	if (type === "bug")
		return [
			{
				kind: "text",
				depth: 0,
				spans: [text(`${summary}. `), text("Seen by the crew on three sailings.", ["strong"])],
			},
			{ kind: "heading", level: 3, spans: [text("Steps")] },
			{ kind: "item", depth: 0, mark: "1.", spans: [text("Open a booking for today.")] },
			{
				kind: "item",
				depth: 0,
				mark: "2.",
				spans: [text("Switch the network off for "), text("30 s", ["code"]), text(".")],
			},
			{ kind: "item", depth: 0, mark: "3.", spans: [text("Switch it on and look at the list.")] },
			{ kind: "panel", tone: "warning", spans: [text("Only on the car deck, where the network comes and goes.")] },
			{ kind: "code", language: "text", text: "sync: 409 conflict, booking has version 7, phone sent 6" },
		];
	return [
		{ kind: "text", depth: 0, spans: [text("As a guest I want this, so that I am on board without a counter.")] },
		{ kind: "heading", level: 3, spans: [text("Done when")] },
		{ kind: "item", depth: 0, mark: "[x]", spans: [text("It works with one hand on a small phone.")] },
		{ kind: "item", depth: 0, mark: "[ ]", spans: [text("It works in "), text("flight mode", ["em"]), text(".")] },
		{ kind: "item", depth: 0, mark: "[ ]", spans: [text("The crew sees the result within a minute.")] },
		{ kind: "quote", spans: [text("Nobody reads a manual on a moving ship.")] },
	];
}
