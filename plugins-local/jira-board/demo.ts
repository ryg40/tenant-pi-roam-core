// The demo (`"way": "demo"`): a made-up Jira in the memory of the server, on which every action works. It has a workflow
// of its own, so that a move can also be refused, ask for a way or need a field, and its people move cards themselves.

import type { EpochMs } from "@earendil-works/pi-roam/v1";
import { EPICS, PEOPLE, PIER_EPICS, PIER_ROWS, type PierRow, ROWS, SAYINGS } from "./demo-data.ts";
import { Failure } from "./failure.ts";
import type {
	Block,
	Board,
	BoardRef,
	Change,
	Column,
	Comment,
	Details,
	Edit,
	Fresh,
	Hue,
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
} from "./own.ts";
import type { BoardRead, Source } from "./source.ts";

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

const typeOf = (mark: TypeMark): TicketType => ({ id: mark, name: mark[0]?.toUpperCase() + mark.slice(1), mark });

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

/** What the demo keeps of a ticket beside its card. */
type Kept = { ticket: Ticket; details: Omit<Details, "ticket" | "transitions" | "epic"> };

/** The made-up Jira. */
export class DemoJira implements Source {
	/** In the order of the rank. */
	#tide: Kept[] = ROWS.map((row, at) => keptOf(row, at));
	#pier: Kept[] = PIER_ROWS.map((row, at) => pierKeptOf(row, at));
	#tideNext = ROWS.length + 20;
	#pierNext = PIER_ROWS.length + 10;
	#lifeAt = Date.now();
	#changedAt = Date.now();

	async boards(): Promise<readonly BoardRef[]> {
		return BOARDS;
	}

	async board(id: string): Promise<BoardRead> {
		const ref = BOARDS.find((one) => one.id === id);
		if (ref === undefined) throw new Failure("gone");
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
							id: "42",
							name: "Sprint 42 · Spring tide",
							goal: "A family books, pays and boards without a counter.",
							state: "active",
							start: time(now - 9 * DAY),
							end: time(now + 5 * DAY),
						},
			doneDays: ref.style === "flow" ? 14 : null,
			can: { rank: true, points: true, priority: true },
			me: personOf("mo"),
		};
		return { board, partial: false };
	}

	#pierBoard(ref: BoardRef): Board {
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
		return this.#listOf(board.id).find(({ ticket }) => ticket.key === key)?.ticket;
	}

	async details(board: Board, key: string): Promise<Details> {
		const isPier = board.id === "3";
		const { ticket, details } = this.#find(board.id, key);
		const epicMap = isPier ? PIER_EPICS : EPICS;
		const epic = ticket.epic === null ? undefined : epicMap[ticket.epic];
		return {
			...details,
			ticket,
			epic: epic === undefined || ticket.epic === null ? null : { key: ticket.epic, name: epic.name },
			transitions: isPier ? pierWaysFrom(ticket) : waysFrom(ticket),
		};
	}

	async people(_board: Board, part: string): Promise<readonly Person[]> {
		return PERSONS.filter(({ name }) => name.toLowerCase().includes(part.trim().toLowerCase()));
	}

	async move(board: Board, { key, column, seen, way, beside }: Move): Promise<Outcome> {
		await answerTime();
		const isPier = board.id === "3";
		const columns = isPier ? PIER_COLUMNS : COLUMNS;
		const kept = this.#find(board.id, key);
		const { ticket } = kept;
		if (ticket.status.id !== seen) return { kind: "changed" };
		// With a `way` the person chose another status, which can be one of the same column.
		if (way !== null || ticket.column !== column) {
			const its = columns.find((one) => one.id === column)?.statuses ?? [];
			const ways = (isPier ? pierWaysFrom(ticket) : waysFrom(ticket)).filter(({ status: to }) =>
				its.some(({ id }) => id === to.id),
			);
			const chosen = way === null && ways.length === 1 ? ways[0] : ways.find(({ id }) => id === way);
			if (ways.length === 0 || (way !== null && chosen === undefined)) return refused("no-way");
			if (chosen === undefined) return { kind: "choose", ways };
			if (chosen.needs.length > 0) return { kind: "needs", fields: chosen.needs };
			this.#set(kept, statusIn(columns, chosen.status), "status", ticket.status.name, chosen.status.name, ME);
		}
		if (beside !== null) {
			const list = this.#listOf(board.id);
			const rest = list.filter((one) => one !== kept);
			const at = rest.findIndex((one) => one.ticket.key === beside.key);
			if (at < 0) {
				const trouble = new Failure("gone").trouble;
				return kept.ticket.status.id === seen ? { kind: "refused", trouble } : { kind: "unplaced", trouble };
			}
			this.#setList(board.id, rest.toSpliced(beside.side === "before" ? at : at + 1, 0, kept));
			this.#changedAt = Date.now();
		}
		return { kind: "done" };
	}

	async edit(board: Board, key: string, edit: Edit): Promise<Outcome> {
		await answerTime();
		const kept = this.#find(board.id, key);
		const { ticket } = kept;
		const priorities = board.id === "3" ? PIER_PRIORITIES : PRIORITIES;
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
		}
		return { kind: "done" };
	}

	async comment(key: string, words: string): Promise<Outcome> {
		await answerTime();
		const kept = this.#find(key.startsWith("PIER-") ? "3" : "1", key);
		const body: Block[] = words.split(/\n{2,}/).map((part) => ({ kind: "text", depth: 0, spans: [text(part)] }));
		const comment: Comment = { id: crypto.randomUUID(), by: ME, at: time(Date.now()), body };
		kept.details = { ...kept.details, comments: [...kept.details.comments, comment] };
		this.#touch(kept, { comments: kept.details.comments.length });
		return { kind: "done" };
	}

	/** As in Jira, a ticket begins in the first status, and the workflow has to have a way from there. */
	async create(board: Board, { column, type, summary, epic }: Fresh) {
		await answerTime();
		const isPier = board.id === "3";
		const columns = isPier ? PIER_COLUMNS : COLUMNS;
		const types = isPier ? PIER_TYPES : board.id === "2" ? [typeOf("bug")] : TYPES;
		const its = columns[0]?.statuses[0];
		const foundType = types.find(({ id }) => id === type);
		if (its === undefined || foundType === undefined) return { outcome: refused("refused"), key: "" };
		const epics = isPier ? PIER_EPICS : EPICS;
		if (epic !== null && epics[epic] === undefined) return { outcome: refused("refused"), key: "" };
		const now = time(Date.now());
		const kept = isPier
			? pierKeptOf(
					{
						at: 0,
						type: foundType.mark as PierRow["type"],
						who: null,
						epic,
						labels: [],
						summary,
						days: 0,
					},
					this.#pierNext++,
				)
			: keptOf(
					{ at: 0, type: foundType.mark, level: 3, who: null, epic, points: null, labels: [], summary, days: 0 },
					this.#tideNext++,
				);
		kept.ticket = { ...kept.ticket, ...statusIn(columns, its), since: now, updated: now };
		kept.details = { ...kept.details, comments: [], history: [], subtasks: [], links: [], description: [] };
		this.#setList(board.id, [...this.#listOf(board.id), kept]);
		this.#changedAt = Date.now();
		const { key } = kept.ticket;
		const moved = await this.move(board, { key, column, seen: its.id, way: null, beside: null });
		if (moved.kind === "done") return { outcome: moved, key };
		const trouble = moved.kind === "refused" ? moved.trouble : null;
		return { outcome: { kind: "made" as const, key, lacks: ["column" as const], trouble }, key };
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

	#listOf(boardId: string): Kept[] {
		return boardId === "3" ? this.#pier : this.#tide;
	}

	#setList(boardId: string, next: Kept[]): void {
		if (boardId === "3") this.#pier = next;
		else this.#tide = next;
	}

	#find(boardId: string, key: string): Kept {
		const kept = this.#listOf(boardId).find(({ ticket }) => ticket.key === key);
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

const refused = (why: "no-way" | "refused"): Outcome => ({ kind: "refused", trouble: { why, detail: "" } });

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
		due: row.due === undefined ? null : new Date(now + row.due * DAY).toISOString().slice(0, 10),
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
			session: null,
		},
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
			history: [{ id: `${key}-h1`, by: by(1), at: time(since), field: "status", from: "To Do", to: its.name }],
			time: { spent: null, estimate: null },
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
