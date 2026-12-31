// The writes of the board, none of them repeated: move (transition + optional rank), edit, comment, create, and the web link.

import { adfOf } from "./adf.ts";
import type { Linked } from "./contract.server.ts";
import { Failure } from "./failure.ts";
import { changeFor, fieldChange, sameValue } from "./field-value.ts";
import { type GatedWrites, PRE_READ_MS } from "./gate.ts";
import { issuePath } from "./ids.ts";
import type { BoardMeta } from "./jira-board-parse.ts";
import type { JiraBoardRead } from "./jira-board-read.ts";
import { type JiraCore, numOrNull, personOf, type WriteAnswer } from "./jira-core.ts";
import { holdsEpic, parseTransitions, wordsIn } from "./jira-ticket.ts";
import type { JiraMake } from "./make.ts";
import type { Audience, Board, Edit, Fresh, Move, Outcome, Trouble, Why } from "./own.ts";
import { at, listAt, textAt } from "./request.ts";
import { writeComment } from "./service-desk.ts";
import type { Shows } from "./source.ts";

/** The property of a ticket with the id of the draft that it was made from on the board. The name stays for ever. */
const PROPERTY = "tenant.jira-board";

/** Carries out Jira write actions without retrying mutating requests. */
export class JiraWrite {
	readonly #core: JiraCore;
	readonly #boardRead: JiraBoardRead;
	readonly #writes: GatedWrites;
	readonly #make: JiraMake;

	constructor(core: JiraCore, boardRead: JiraBoardRead, writes: GatedWrites, make: JiraMake) {
		this.#core = core;
		this.#boardRead = boardRead;
		this.#writes = writes;
		this.#make = make;
	}

	/** Moves a card into another column and/or reorders it within a column. */
	async move(board: Board, move: Move): Promise<Outcome> {
		const target = board.columns.find((col) => col.id === move.column);
		// The person saw a board with other columns.
		if (target === undefined) return { kind: "changed" };
		const targetIds = new Set(target.statuses.map((status) => status.id));
		const signal = AbortSignal.timeout(PRE_READ_MS);
		const path = issuePath(move.key);
		const [meta, issueRaw, transitionsRaw] = await Promise.all([
			this.#boardRead.metaOf(board.id, board.project.id, signal),
			this.#core.read("rest", path, signal, { fields: "status" }).then((a) => this.#core.good(a)),
			this.#core
				.read("rest", `${path}/transitions`, signal, { expand: "transitions.fields" })
				.then((a) => this.#core.good(a)),
		]);
		const nowStatusId = textAt(issueRaw, "fields", "status", "id");
		if (nowStatusId !== move.seen) return { kind: "changed" };
		// With a `way` the person chose another status, which can be one of the same column.
		if (move.way === null && targetIds.has(nowStatusId)) {
			if (move.beside === null) return { kind: "done" };
			return this.#rank(move, move.beside, meta.rankFieldId);
		}
		const ways = parseTransitions(transitionsRaw, meta.statusMap).filter((way) => targetIds.has(way.status.id));
		if (ways.length === 0) return { kind: "refused", trouble: { why: "no-way", detail: "" } };
		const chosen = chooseTransition(ways, move.way);
		if (chosen === "no-way") return { kind: "refused", trouble: { why: "no-way", detail: "" } };
		if (chosen === "choose") return { kind: "choose", ways };
		if (chosen.needs.length > 0) return { kind: "needs", fields: chosen.needs };
		const body = { transition: { id: chosen.id } };
		const sent = await this.#writes.write("rest", `${path}/transitions`, "POST", body, { tickets: [move.key] });
		if (sent.kind === "unknown") return { kind: "unknown" };
		if (sent.kind === "refused") return sent;
		if (move.beside !== null) {
			// The card is in the column by now: a failed rank takes only its place away.
			const rank = await this.#rank(move, move.beside, meta.rankFieldId).catch(refusalOf);
			if (rank.kind === "refused") return { kind: "unplaced", trouble: rank.trouble };
			if (rank.kind !== "done") return { kind: "unplaced", trouble: new Failure("lost").trouble };
		}
		return { kind: "done" };
	}

	/**
	 * Changes one field, or the title and the description, when they still are what `edit.was` says; of the labels only what
	 * the person changed. `shows` is asked for a field after the read.
	 */
	async edit(board: Board, key: string, edit: Edit, shows: Shows): Promise<Outcome> {
		const signal = AbortSignal.timeout(PRE_READ_MS);
		if (edit.kind === "field") return this.#editField(board, key, edit, shows, signal);
		const path = issuePath(key);
		if (edit.kind === "labels") {
			// The whole list would erase a label that somebody else gave meanwhile.
			const labels = [
				...edit.now.filter((label) => !edit.was.includes(label)).map((label) => ({ add: label })),
				...edit.was.filter((label) => !edit.now.includes(label)).map((label) => ({ remove: label })),
			];
			if (labels.length === 0) return { kind: "done" };
			return outcomeOf(await this.#writes.write("rest", path, "PUT", { update: { labels } }, { tickets: [key] }));
		}
		if (edit.kind === "description") {
			const answer = await this.#core.read("rest", path, signal, { fields: "summary,description,project" });
			const fields = at(this.#core.good(answer), "fields");
			const words = wordsIn(fields, this.#core.isCloud);
			if (words.mark !== edit.was) return { kind: "changed" };
			const { title, description } = words.put(edit.now);
			const touched = { projects: [textAt(fields, "project", "id")] };
			const body = { fields: { summary: title, description } };
			return outcomeOf(await this.#writes.write("rest", path, "PUT", body, touched));
		}
		const meta = await this.#boardRead.metaOf(board.id, board.project.id, signal);
		const fieldId = fieldIdForEdit(edit, meta);
		if (fieldId === undefined) return { kind: "refused", trouble: { why: "refused", detail: "no points field" } };
		const answer = await this.#core.read("rest", path, signal, { fields: `${fieldId},project` });
		const fields = at(this.#core.good(answer), "fields");
		if (!matchesWas(edit, fields, fieldId, this.#core.isCloud)) return { kind: "changed" };
		const body = { fields: { [fieldId]: valueForEdit(edit, this.#core.isCloud) } };
		const touched = { projects: [textAt(fields, "project", "id")] };
		return outcomeOf(await this.#writes.write("rest", path, "PUT", body, touched));
	}

	/** Changes a field by what Jira says of it right now: whether this person can change it, its type and its value. */
	async #editField(
		board: Board,
		key: string,
		{ id, was, now }: FieldOf<"field">,
		shows: Shows,
		signal: AbortSignal,
	): Promise<Outcome> {
		const { isCloud } = this.#core;
		const path = issuePath(key);
		const meta = await this.#boardRead.metaOf(board.id, board.project.id, signal);
		// The last two say whether the field holds the epic.
		const fields = [
			...new Set([id, "project", "parent", ...(meta.epicLinkField === undefined ? [] : [meta.epicLinkField])]),
		].join(",");
		const answer = await this.#core.read("rest", path, signal, { fields, expand: "editmeta" });
		const issue = this.#core.good(answer);
		if (!shows(id, holdsEpic(id, at(issue, "fields"), meta, isCloud)))
			return { kind: "refused", trouble: { why: "rights", detail: "" } };
		const its = fieldChange(id, at(issue, "editmeta", "fields", id), at(issue, "fields", id), isCloud);
		if (its.kind === "none") return { kind: "refused", trouble: { why: "rights", detail: "" } };
		// Somebody gave the text a table meanwhile, for one.
		if (its.kind === "in-jira" || !sameValue(its.field.value, was)) return { kind: "changed" };
		const change = changeFor(its.field, now, isCloud);
		if (change.kind === "needed") return { kind: "needs", fields: [its.field.name] };
		const touched = { projects: [textAt(issue, "fields", "project", "id")], tickets: change.tickets };
		return outcomeOf(await this.#writes.write("rest", path, "PUT", change.body, touched));
	}

	/** Writes a comment. In a service desk project `audience` says who reads it. */
	async comment(key: string, text: string, audience: Audience): Promise<Outcome> {
		const signal = AbortSignal.timeout(PRE_READ_MS);
		const answer = await this.#core.read("rest", issuePath(key), signal, { fields: "project" });
		const project = at(this.#core.good(answer), "fields", "project");
		return writeComment(this.#core, this.#writes, { key, project, adf: adfOf(text), wiki: text, audience });
	}

	/** Puts a web link at a ticket. Jira changes the link with the same id and makes no second one. */
	async link(
		key: string,
		{ id, title, url }: { readonly id: string; readonly title: string; readonly url: string },
	): Promise<Linked> {
		const body = { globalId: id, object: { url, title } };
		const sent = await this.#writes.write("rest", `${issuePath(key)}/remotelink`, "POST", body, { tickets: [key] });
		return sent.kind === "ok" ? { kind: "done" } : sent;
	}

	/** Makes a ticket, then puts it into the sprint of the board and into the requested column, each by a request. */
	async create(board: Board, fresh: Fresh): Promise<{ readonly outcome: Outcome; readonly key: string }> {
		const hasSprints = board.style === "sprints";
		const made = await this.#make.make({
			project: board.project.id,
			draft: { property: PROPERTY, id: fresh.draft },
			account: null,
			type: fresh.type,
			title: fresh.summary,
			description: fresh.description,
			epic: fresh.epic,
			sprint: hasSprints ? (board.sprint?.id ?? null) : null,
			fields: fresh.fields,
		});
		if (made.kind === "needs")
			return { outcome: { kind: "needs", fields: made.fields.map(({ name }) => name) }, key: "" };
		if (made.kind !== "done") return { outcome: made, key: "" };
		const { key } = made;
		// `undefined`: it is where it was asked for.
		const sprint = hasSprints && board.sprint === null ? null : (made.sprint ?? undefined);
		const column = troubleOf(await this.#intoColumn(board, key, fresh.column));
		if (sprint === undefined && column === undefined) return { outcome: { kind: "done" }, key };
		const lacks = [
			...(sprint === undefined ? [] : (["sprint"] as const)),
			...(column === undefined ? [] : (["column"] as const)),
		];
		return { outcome: { kind: "made", key, lacks, trouble: sprint ?? column ?? null }, key };
	}

	/** Moves a new ticket out of its first status when that is not in `column`. */
	async #intoColumn(board: Board, key: string, column: string): Promise<Outcome> {
		try {
			const signal = AbortSignal.timeout(PRE_READ_MS);
			const answer = await this.#core.read("rest", issuePath(key), signal, { fields: "status" });
			const seen = textAt(this.#core.good(answer), "fields", "status", "id");
			const target = board.columns.find(({ id }) => id === column);
			if (target?.statuses.some(({ id }) => id === seen)) return { kind: "done" };
			return await this.move(board, { key, column, seen, way: null, beside: null });
		} catch (error) {
			return refusalOf(error);
		}
	}

	async #rank(
		{ key }: Move,
		beside: NonNullable<Move["beside"]>,
		rankCustomFieldId: number | undefined,
	): Promise<Outcome> {
		const body = {
			issues: [key],
			[beside.side === "before" ? "rankBeforeIssue" : "rankAfterIssue"]: beside.key,
			...(rankCustomFieldId === undefined ? {} : { rankCustomFieldId }),
		};
		const touched = { tickets: [key, beside.key] };
		const sent = await this.#writes.write("agile", "issue/rank", "PUT", body, touched);
		if (sent.kind !== "ok") return sent;
		if (sent.answer.status === 207) {
			const entries = listAt(sent.answer.value, "entries");
			if (entries === undefined || entries.length === 0) return { kind: "unknown" };
			const bad = entries.filter(
				(entry) => (numOrNull(at(entry, "status")) ?? 200) >= 400 || (listAt(entry, "errors")?.length ?? 0) > 0,
			);
			if (bad.length > 0) {
				const firstStatus = numOrNull(at(bad[0], "status")) ?? 400;
				const detail = bad
					.map((entry) => {
						const errors = (listAt(entry, "errors") ?? []).map(String).join("; ");
						const entryStatus = numOrNull(at(entry, "status"));
						return errors !== "" ? errors : entryStatus === null ? "" : `Jira ${entryStatus}`;
					})
					.filter((text) => text !== "")
					.join("; ");
				return { kind: "refused", trouble: new Failure(rankWhyOf(firstStatus), detail).trouble };
			}
		}
		return { kind: "done" };
	}
}

const outcomeOf = (sent: WriteAnswer): Outcome => (sent.kind === "ok" ? { kind: "done" } : sent);

/** A failed read as an answer, for a step after which something is written already. */
function refusalOf(error: unknown): Extract<Outcome, { kind: "refused" }> {
	if (!(error instanceof Failure)) throw error;
	return { kind: "refused", trouble: error.trouble };
}

/** Why `outcome` is not done: `undefined` when it is, `null` when it has no words of its own. */
function troubleOf(outcome: Outcome): Trouble | null | undefined {
	switch (outcome.kind) {
		case "done":
			return undefined;
		case "refused":
		case "unplaced":
		case "made":
			return outcome.trouble;
		case "unknown":
			return new Failure("lost").trouble;
		case "changed":
		case "moved":
		case "choose":
		case "needs":
			return null;
		default:
			return outcome satisfies never;
	}
}

function rankWhyOf(status: number): Why {
	if (status === 429 || status === 503) return "busy";
	if (status >= 500) return "server";
	if (status === 403) return "rights";
	if (status === 404) return "gone";
	return "refused";
}

function chooseTransition(
	ways: ReturnType<typeof parseTransitions>,
	requestedWay: string | null,
): ReturnType<typeof parseTransitions>[number] | "no-way" | "choose" {
	if (requestedWay !== null) {
		return ways.find((way) => way.id === requestedWay) ?? "no-way";
	}
	const [first, second] = ways;
	if (first === undefined) return "no-way";
	// Two ways into one status are not the same: each has its own resolution and rules in Jira.
	return second === undefined ? first : "choose";
}

type FieldOf<K extends Edit["kind"]> = Extract<Edit, { kind: K }>;

/** A change of one value that has a kind of its own. */
type OneValue = Exclude<Edit, { kind: "labels" | "description" | "field" }>;

function fieldIdForEdit(edit: OneValue, meta: BoardMeta): string | undefined {
	switch (edit.kind) {
		case "summary":
			return "summary";
		case "priority":
			return "priority";
		case "assignee":
			return "assignee";
		case "points":
			return meta.pointsField;
		case "due":
			return "duedate";
	}
}

function matchesWas(edit: OneValue, fields: unknown, fieldId: string, isCloud: boolean): boolean {
	switch (edit.kind) {
		case "summary":
			return textAt(fields, "summary") === edit.was;
		case "priority":
			return (textAt(fields, "priority", "id") || null) === edit.was;
		case "assignee":
			return (personOf(at(fields, "assignee"), isCloud)?.id ?? null) === edit.was;
		case "points":
			return numOrNull(at(fields, fieldId)) === edit.was;
		case "due":
			return (textAt(fields, "duedate") || null) === edit.was;
	}
}

function valueForEdit(edit: OneValue, isCloud: boolean): unknown {
	switch (edit.kind) {
		case "summary":
			return edit.now;
		case "priority":
			return { id: edit.now };
		case "assignee":
			return edit.now === null ? null : isCloud ? { accountId: edit.now } : { name: edit.now };
		case "points":
			return edit.now;
		case "due":
			return edit.now;
	}
}
