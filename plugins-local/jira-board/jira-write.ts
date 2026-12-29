// Executes non-retried Jira writes: move (transition + optional rank), edit, comment, and create.

import { adfOf } from "./adf.ts";
import { Failure } from "./failure.ts";
import type { BoardMeta } from "./jira-board-parse.ts";
import type { JiraBoardRead } from "./jira-board-read.ts";
import { type JiraCore, numOrNull, personOf } from "./jira-core.ts";
import { parseTransitions } from "./jira-ticket.ts";
import type { Board, Edit, Fresh, Move, Outcome, Trouble, Why } from "./own.ts";
import { at, listAt, textAt } from "./request.ts";

/** Timeout for pre-write guard reads. */
const PRE_READ_MS = 30_000;

/** Carries out Jira write actions without retrying mutating requests. */
export class JiraWrite {
	readonly #core: JiraCore;
	readonly #boardRead: JiraBoardRead;

	constructor(core: JiraCore, boardRead: JiraBoardRead) {
		this.#core = core;
		this.#boardRead = boardRead;
	}

	/** Moves a card into another column and/or reorders it within a column. */
	async move(board: Board, move: Move): Promise<Outcome> {
		const target = board.columns.find((col) => col.id === move.column);
		// The person saw a board with other columns.
		if (target === undefined) return { kind: "changed" };
		const targetIds = new Set(target.statuses.map((status) => status.id));
		const signal = AbortSignal.timeout(PRE_READ_MS);
		const encoded = encodeURIComponent(move.key);
		const [meta, issueRaw, transitionsRaw] = await Promise.all([
			this.#boardRead.metaOf(board.id, board.project.key, signal),
			this.#core.read("rest", `issue/${encoded}`, signal, { fields: "status" }).then((a) => this.#core.good(a)),
			this.#core
				.read("rest", `issue/${encoded}/transitions`, signal, { expand: "transitions.fields" })
				.then((a) => this.#core.good(a)),
		]);
		const nowStatusId = textAt(issueRaw, "fields", "status", "id");
		if (nowStatusId !== move.seen) return { kind: "changed" };
		// With a `way` the person chose another status, which can be one of the same column.
		if (move.way === null && targetIds.has(nowStatusId)) {
			if (move.beside === null) return { kind: "done" };
			return this.#rank(move.key, move.beside, meta.rankFieldId);
		}
		const ways = parseTransitions(transitionsRaw, meta.statusMap).filter((way) => targetIds.has(way.status.id));
		if (ways.length === 0) return { kind: "refused", trouble: { why: "no-way", detail: "" } };
		const chosen = chooseTransition(ways, move.way);
		if (chosen === "no-way") return { kind: "refused", trouble: { why: "no-way", detail: "" } };
		if (chosen === "choose") return { kind: "choose", ways };
		if (chosen.needs.length > 0) return { kind: "needs", fields: chosen.needs };
		const sent = await this.#core.write("rest", `issue/${encodeURIComponent(move.key)}/transitions`, "POST", {
			transition: { id: chosen.id },
		});
		if (sent.kind === "unknown") return { kind: "unknown" };
		if (sent.kind === "refused") return sent;
		if (move.beside !== null) {
			// The card is in the column by now: a failed rank takes only its place away.
			const rank = await this.#rank(move.key, move.beside, meta.rankFieldId);
			if (rank.kind === "refused") return { kind: "unplaced", trouble: rank.trouble };
			if (rank.kind !== "done") return { kind: "unplaced", trouble: new Failure("lost").trouble };
		}
		return { kind: "done" };
	}

	/** Checks one field against `edit.was` and updates it when unchanged. */
	async edit(board: Board, key: string, edit: Edit): Promise<Outcome> {
		const signal = AbortSignal.timeout(PRE_READ_MS);
		const meta = await this.#boardRead.metaOf(board.id, board.project.key, signal);
		const fieldId = fieldIdForEdit(edit, meta);
		if (fieldId === undefined) return { kind: "refused", trouble: { why: "refused", detail: "no points field" } };
		const current = this.#core.good(
			await this.#core.read("rest", `issue/${encodeURIComponent(key)}`, signal, { fields: fieldId }),
		);
		const fields = at(current, "fields");
		if (!matchesWas(edit, fields, fieldId, this.#core.isCloud)) return { kind: "changed" };
		const sent = await this.#core.write("rest", `issue/${encodeURIComponent(key)}`, "PUT", {
			fields: { [fieldId]: valueForEdit(edit, this.#core.isCloud) },
		});
		return sent.kind === "ok" ? { kind: "done" } : sent;
	}

	/** Posts a comment using ADF on Cloud or plain wiki text on Data Center. */
	async comment(key: string, text: string): Promise<Outcome> {
		const body = { body: this.#core.isCloud ? adfOf(text) : text };
		const sent = await this.#core.write("rest", `issue/${encodeURIComponent(key)}/comment`, "POST", body);
		return sent.kind === "ok" ? { kind: "done" } : sent;
	}

	/** Creates an issue, then puts it into the sprint of the board and into the requested column, each by a request. */
	async create(board: Board, fresh: Fresh): Promise<{ readonly outcome: Outcome; readonly key: string }> {
		let epic: Record<string, unknown> = {};
		if (fresh.epic !== null && this.#core.isCloud) epic = { parent: { key: fresh.epic } };
		else if (fresh.epic !== null) {
			const signal = AbortSignal.timeout(PRE_READ_MS);
			const { epicLinkField } = await this.#boardRead.metaOf(board.id, board.project.key, signal);
			// Without its epic it would be another ticket than the person asked for.
			if (epicLinkField === undefined) {
				return { outcome: { kind: "refused", trouble: { why: "refused", detail: "no epic field" } }, key: "" };
			}
			epic = { [epicLinkField]: fresh.epic };
		}
		const fields: Record<string, unknown> = {
			project: { key: board.project.key },
			issuetype: { id: fresh.type },
			summary: fresh.summary,
			...epic,
		};
		const sent = await this.#core.write("rest", "issue", "POST", { fields });
		if (sent.kind === "unknown") return { outcome: { kind: "unknown" }, key: "" };
		if (sent.kind === "refused") return { outcome: sent, key: "" };
		const key = textAt(sent.answer.value, "key");
		if (key === "") return { outcome: { kind: "unknown" }, key: "" };
		// The ticket exists from here on: what fails now must not read as a ticket that was not made.
		const sprint = board.style === "sprints" ? await this.#intoSprint(board.sprint, key) : undefined;
		const column = troubleOf(await this.#intoColumn(board, key, fresh.column));
		if (sprint === undefined && column === undefined) return { outcome: { kind: "done" }, key };
		const lacks = [
			...(sprint === undefined ? [] : (["sprint"] as const)),
			...(column === undefined ? [] : (["column"] as const)),
		];
		return { outcome: { kind: "made", key, lacks, trouble: sprint ?? column ?? null }, key };
	}

	/** Puts a new ticket into `sprint`. The answer is as of `troubleOf`. */
	async #intoSprint(sprint: Board["sprint"], key: string): Promise<Trouble | null | undefined> {
		if (sprint === null) return null;
		const path = `sprint/${encodeURIComponent(sprint.id)}/issue`;
		const sent = await this.#core.write("agile", path, "POST", { issues: [key] });
		return sent.kind === "ok" ? undefined : troubleOf(sent);
	}

	/** Moves a new ticket out of its first status when that is not in `column`. */
	async #intoColumn(board: Board, key: string, column: string): Promise<Outcome> {
		try {
			const signal = AbortSignal.timeout(PRE_READ_MS);
			const answer = await this.#core.read("rest", `issue/${encodeURIComponent(key)}`, signal, { fields: "status" });
			const seen = textAt(this.#core.good(answer), "fields", "status", "id");
			const target = board.columns.find(({ id }) => id === column);
			if (target?.statuses.some(({ id }) => id === seen)) return { kind: "done" };
			return await this.move(board, { key, column, seen, way: null, beside: null });
		} catch (error) {
			if (!(error instanceof Failure)) throw error;
			return { kind: "refused", trouble: error.trouble };
		}
	}

	async #rank(
		key: string,
		beside: NonNullable<Move["beside"]>,
		rankCustomFieldId: number | undefined,
	): Promise<Outcome> {
		const body = {
			issues: [key],
			[beside.side === "before" ? "rankBeforeIssue" : "rankAfterIssue"]: beside.key,
			...(rankCustomFieldId === undefined ? {} : { rankCustomFieldId }),
		};
		const sent = await this.#core.write("agile", "issue/rank", "PUT", body);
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
		case "choose":
		case "needs":
			return null;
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

function fieldIdForEdit(edit: Edit, meta: BoardMeta): string | undefined {
	switch (edit.kind) {
		case "summary":
			return "summary";
		case "labels":
			return "labels";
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

function matchesWas(edit: Edit, fields: unknown, fieldId: string, isCloud: boolean): boolean {
	switch (edit.kind) {
		case "summary":
			return textAt(fields, "summary") === edit.was;
		case "labels": {
			const current = new Set(
				(listAt(fields, "labels") ?? []).filter((one): one is string => typeof one === "string"),
			);
			const expected = new Set(edit.was);
			return current.size === expected.size && [...expected].every((label) => current.has(label));
		}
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

function valueForEdit(edit: Edit, isCloud: boolean): unknown {
	switch (edit.kind) {
		case "summary":
			return edit.now;
		case "labels":
			return [...edit.now];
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
