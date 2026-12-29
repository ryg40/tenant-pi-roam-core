// Reads one Jira card, full ticket details (description, comments, history, transitions), and assignable people.

import { blocksOf } from "./adf.ts";
import { Failure } from "./failure.ts";
import { type BoardMeta, cardFieldsOf, isIssueEpic, statusOf, ticketOf, ticketRowOf } from "./jira-board-parse.ts";
import type { JiraBoardRead } from "./jira-board-read.ts";
import { epochOf, intOrNull, type JiraCore, personOf } from "./jira-core.ts";
import type { Board, Change, Comment, Details, Person, Status, Ticket, TicketRow, Transition } from "./own.ts";
import { at, listAt, textAt } from "./request.ts";
import { wikiBlocks } from "./wiki.ts";

/** Additional fields fetched for ticket details. */
const DETAIL_FIELDS = [
	"description",
	"comment",
	"reporter",
	"created",
	"timespent",
	"timeoriginalestimate",
	"subtasks",
	"issuelinks",
] as const;

/** Maximum history entries kept on ticket details. */
const HISTORY_MAX = 100;

/** Page size and page cap when loading comments past the inline cap. */
const COMMENTS_PAGE_SIZE = 100;
const COMMENTS_PAGES_MAX = 10;

/** Reads single tickets, full details, and assignable users. */
export class JiraTicket {
	readonly #core: JiraCore;
	readonly #boardRead: JiraBoardRead;

	constructor(core: JiraCore, boardRead: JiraBoardRead) {
		this.#core = core;
		this.#boardRead = boardRead;
	}

	/** Reads one card; returns `undefined` for 404 or when its status belongs to no column. */
	async ticket(board: Board, key: string, signal: AbortSignal): Promise<Ticket | undefined> {
		const meta = await this.#boardRead.metaOf(board.id, board.project.key, signal);
		const answer = await this.#core.read("rest", `issue/${encodeURIComponent(key)}`, signal, {
			fields: cardFieldsOf(meta).join(","),
		});
		if (answer.status === 404) return undefined;
		const value = this.#core.good(answer);
		return ticketOf(value, meta, this.#core.isCloud);
	}

	/** Reads full ticket details alongside transition field requirements. */
	async details(board: Board, key: string, signal: AbortSignal): Promise<Details> {
		const meta = await this.#boardRead.metaOf(board.id, board.project.key, signal);
		const fields = detailFieldsOf(meta).join(",");
		const encoded = encodeURIComponent(key);
		const [issueRaw, transitionsRaw] = await Promise.all([
			this.#core
				.read("rest", `issue/${encoded}`, signal, { expand: "changelog", fields })
				.then((answer) => this.#core.good(answer)),
			this.#core
				.read("rest", `issue/${encoded}/transitions`, signal, { expand: "transitions.fields" })
				.then((answer) => this.#core.good(answer)),
		]);
		const ticket = ticketOf(issueRaw, meta, this.#core.isCloud, false);
		if (ticket === undefined) throw new Failure("unreadable", "Jira");
		const issueFields = at(issueRaw, "fields");
		const { epic, parent } = parseEpicAndParent(board, ticket, issueFields, meta.statusMap);
		const comments = await this.#loadComments(encoded, issueFields, signal);
		return {
			ticket,
			href: `${this.#core.site}/browse/${encoded}`,
			epic,
			parent,
			reporter: personOf(at(issueFields, "reporter"), this.#core.isCloud),
			created: epochOf(at(issueFields, "created")),
			description: this.#blocksOf(at(issueFields, "description")),
			subtasks: (listAt(issueFields, "subtasks") ?? []).map((row) => ticketRowOf(row, meta.statusMap)),
			links: parseLinks(issueFields, meta.statusMap),
			comments,
			history: parseHistory(issueRaw, this.#core.isCloud),
			time: {
				spent: intOrNull(at(issueFields, "timespent")),
				estimate: intOrNull(at(issueFields, "timeoriginalestimate")),
			},
			transitions: parseTransitions(transitionsRaw, meta.statusMap),
			session: null,
		};
	}

	/** Searches assignable people for the board's project without returning email addresses. */
	async people(board: Board, text: string, signal: AbortSignal): Promise<readonly Person[]> {
		const query = {
			project: board.project.key,
			[this.#core.isCloud ? "query" : "username"]: text,
			maxResults: "20",
		};
		const value = this.#core.good(await this.#core.read("rest", "user/assignable/search", signal, query));
		const rows = Array.isArray(value) ? value : [];
		const people: Person[] = [];
		for (const row of rows) {
			if (this.#core.isCloud && textAt(row, "accountType") !== "atlassian") continue;
			const person = personOf(row, this.#core.isCloud);
			if (person !== null) people.push(person);
		}
		return people;
	}

	#blocksOf(raw: unknown) {
		return this.#core.isCloud ? blocksOf(raw) : wikiBlocks(typeof raw === "string" ? raw : "");
	}

	async #loadComments(encodedKey: string, fields: unknown, signal: AbortSignal): Promise<Comment[]> {
		const inline = listAt(fields, "comment", "comments") ?? [];
		const total = intOrNull(at(fields, "comment", "total")) ?? inline.length;
		if (total <= inline.length) return this.#parseCommentRows(inline);
		// Jira Cloud caps inline `fields.comment.comments` at 20, so page the comment resource for the full list.
		const rows: unknown[] = [];
		for (let page = 0; page < COMMENTS_PAGES_MAX && rows.length < total; page += 1) {
			const value = this.#core.good(
				await this.#core.read("rest", `issue/${encodedKey}/comment`, signal, {
					startAt: String(rows.length),
					maxResults: String(COMMENTS_PAGE_SIZE),
				}),
			);
			const batch = listAt(value, "comments") ?? [];
			if (batch.length === 0) break;
			rows.push(...batch);
			const pageTotal = intOrNull(at(value, "total"));
			if (pageTotal !== null && rows.length >= pageTotal) break;
		}
		return this.#parseCommentRows(rows.length > 0 ? rows : inline);
	}

	#parseCommentRows(list: readonly unknown[]): Comment[] {
		return list
			.map(
				(row): Comment => ({
					id: textAt(row, "id"),
					by: personOf(at(row, "author"), this.#core.isCloud),
					at: epochOf(at(row, "created")),
					body: this.#blocksOf(at(row, "body")),
				}),
			)
			.sort((a, b) => a.at - b.at);
	}
}

/** Parses `transitions` (with `transitions.fields` expanded) into `Transition[]`. */
export function parseTransitions(raw: unknown, statusMap: ReadonlyMap<string, Status>): Transition[] {
	const list = listAt(raw, "transitions") ?? [];
	const ways = list.map((item): Transition => {
		const fieldsRaw = at(item, "fields");
		const entries = typeof fieldsRaw === "object" && fieldsRaw !== null ? Object.entries(fieldsRaw) : [];
		const needs: string[] = [];
		for (const [fieldId, spec] of entries) {
			if (at(spec, "required") === true && at(spec, "hasDefaultValue") !== true) {
				needs.push(textAt(spec, "name") || fieldId);
			}
		}
		return {
			id: textAt(item, "id"),
			name: textAt(item, "name"),
			status: statusOf(at(item, "to"), statusMap),
			needs,
		};
	});
	return toldApart(
		toldApart(ways, (way) => way.status.name),
		(way) => way.id,
	);
}

/** `ways` with `more` behind each name that several have: a workflow can use one name for two transitions. */
function toldApart(ways: readonly Transition[], more: (way: Transition) => string): Transition[] {
	return ways.map((way) =>
		ways.some((other) => other !== way && other.name === way.name)
			? { ...way, name: `${way.name} (${more(way)})` }
			: way,
	);
}

function detailFieldsOf(meta: BoardMeta): readonly string[] {
	const fields = [...cardFieldsOf(meta)];
	for (const extra of DETAIL_FIELDS) {
		if (!fields.includes(extra)) fields.push(extra);
	}
	return fields;
}

function parseEpicAndParent(
	board: Board,
	ticket: Ticket,
	fields: unknown,
	statusMap: ReadonlyMap<string, Status>,
): { readonly epic: Details["epic"]; readonly parent: TicketRow | null } {
	const rawParent = at(fields, "parent");
	if (rawParent !== undefined && isIssueEpic(at(rawParent, "fields"))) {
		const key = textAt(rawParent, "key");
		const name = textAt(rawParent, "fields", "summary") || board.epics.find((one) => one.key === key)?.name || key;
		return { epic: key === "" ? null : { key, name }, parent: null };
	}
	const parent = rawParent !== undefined && textAt(rawParent, "key") !== "" ? ticketRowOf(rawParent, statusMap) : null;
	if (ticket.epic === null) return { epic: null, parent };
	const known = board.epics.find((one) => one.key === ticket.epic);
	return { epic: { key: ticket.epic, name: known?.name ?? ticket.epic }, parent };
}

function parseLinks(fields: unknown, statusMap: ReadonlyMap<string, Status>): Details["links"] {
	const links: { says: string; ticket: TicketRow }[] = [];
	for (const link of listAt(fields, "issuelinks") ?? []) {
		const outward = at(link, "outwardIssue");
		if (outward !== undefined) {
			links.push({
				says: textAt(link, "type", "outward") || textAt(link, "type", "name"),
				ticket: ticketRowOf(outward, statusMap),
			});
			continue;
		}
		const inward = at(link, "inwardIssue");
		if (inward !== undefined) {
			links.push({
				says: textAt(link, "type", "inward") || textAt(link, "type", "name"),
				ticket: ticketRowOf(inward, statusMap),
			});
		}
	}
	return links;
}

function parseHistory(issueRaw: unknown, isCloud: boolean): Change[] {
	const histories = listAt(issueRaw, "changelog", "histories") ?? [];
	const changes: Change[] = [];
	for (const entry of histories) {
		const historyId = textAt(entry, "id");
		const by = personOf(at(entry, "author"), isCloud);
		const when = epochOf(at(entry, "created"));
		const items = listAt(entry, "items") ?? [];
		for (let i = 0; i < items.length; i += 1) {
			const item = items[i];
			const field = textAt(item, "field");
			if (field === "description") continue;
			changes.push({
				id: `${historyId}-${i}`,
				by,
				at: when,
				field,
				from: textAt(item, "fromString") || textAt(item, "from"),
				to: textAt(item, "toString") || textAt(item, "to"),
			});
		}
	}
	return changes.sort((a, b) => b.at - a.at).slice(0, HISTORY_MAX);
}
