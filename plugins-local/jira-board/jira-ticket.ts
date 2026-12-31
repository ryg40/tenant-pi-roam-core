// Reads one Jira card, full ticket details (description, comments, history, transitions).

import { blocksOf } from "./adf.ts";
import { cloudWords, type Words, wikiWords } from "./description.ts";
import { Failure } from "./failure.ts";
import { fieldChange, shownValue } from "./field-value.ts";
import { hrefOf } from "./find.ts";
import { issuePath } from "./ids.ts";
import {
	type BoardMeta,
	cardFieldsOf,
	isIssueEpic,
	statusOf,
	ticketOf,
	ticketRowOf,
	ticketTypeOf,
} from "./jira-board-parse.ts";
import type { JiraBoardRead } from "./jira-board-read.ts";
import { epochOf, intOrNull, type JiraCore, personOf } from "./jira-core.ts";
import type { Board, Change, Comment, Details, FieldChange, Status, Ticket, TicketRow, Transition } from "./own.ts";
import { at, listAt, textAt } from "./request.ts";
import { audienceOf, type ProjectKind, projectKind } from "./service-desk.ts";
import type { SeenWords, TicketWords } from "./source.ts";
import { wikiBlocks } from "./wiki.ts";

/** How a ticket ended: `others` begins with these. */
const ENDED = ["resolution", "resolutiondate"] as const;

const NO_CHANGE: FieldChange = { kind: "none" };

/** Additional fields fetched for ticket details. */
const DETAIL_FIELDS = [
	"project",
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

/** Reads single tickets and full details. */
export class JiraTicket {
	readonly #core: JiraCore;
	readonly #boardRead: JiraBoardRead;

	constructor(core: JiraCore, boardRead: JiraBoardRead) {
		this.#core = core;
		this.#boardRead = boardRead;
	}

	/** Reads one card; returns `undefined` for 404 or when its status belongs to no column. */
	async ticket(board: Board, key: string, signal: AbortSignal): Promise<Ticket | undefined> {
		const meta = await this.#boardRead.metaOf(board.id, board.project.id, signal);
		const answer = await this.#core.read("rest", issuePath(key), signal, {
			fields: cardFieldsOf(meta).join(","),
		});
		if (answer.status === 404) return undefined;
		const value = this.#core.good(answer);
		return ticketOf(value, meta, this.#core.isCloud);
	}

	/** Reads the title and the description for a text that takes their place. */
	async editable(key: string, signal: AbortSignal): Promise<TicketWords> {
		const answer = await this.#core.read("rest", issuePath(key), signal, { fields: "summary,description,issuetype" });
		const issue = this.#core.good(answer);
		const type = ticketTypeOf(at(issue, "fields", "issuetype"));
		return { key: textAt(issue, "key"), type, words: wordsIn(at(issue, "fields"), this.#core.isCloud) };
	}

	/** Reads full ticket details alongside transition field requirements; `more` are the ids of the fields for `others`. */
	async details(board: Board, key: string, more: readonly string[], signal: AbortSignal): Promise<Details> {
		const meta = await this.#boardRead.metaOf(board.id, board.project.id, signal);
		const others = [...new Set([...ENDED, ...meta.standardFields, ...more])];
		const fields = [...new Set([...detailFieldsOf(meta), ...others])].join(",");
		const path = issuePath(key);
		const [issueRaw, transitionsRaw] = await Promise.all([
			this.#core
				.read("rest", path, signal, { expand: "changelog,names,schema,editmeta", fields })
				.then((answer) => this.#core.good(answer)),
			this.#core
				.read("rest", `${path}/transitions`, signal, { expand: "transitions.fields" })
				.then((answer) => this.#core.good(answer)),
		]);
		const ticket = ticketOf(issueRaw, meta, this.#core.isCloud, false);
		if (ticket === undefined) throw new Failure("unreadable", "Jira");
		const issueFields = at(issueRaw, "fields");
		const { epic, parent } = parseEpicAndParent(board, ticket, issueFields, meta.statusMap);
		const { isCloud } = this.#core;
		const change = (id: string) =>
			fieldChange(id, at(issueRaw, "editmeta", "fields", id), at(issueFields, id), isCloud);
		const epicId = isCloud ? "parent" : meta.epicLinkField;
		const epicChange =
			epicId !== undefined && holdsEpic(epicId, issueFields, meta, isCloud) ? change(epicId) : NO_CHANGE;
		const kind = await projectKind(this.#core, at(issueFields, "project"), signal);
		const comments = await this.#loadComments(path, issueFields, kind, signal);
		return {
			ticket,
			href: hrefOf(this.#core, key),
			epic,
			epicField: epicChange.kind === "here" ? epicChange.field : null,
			parent,
			reporter: personOf(at(issueFields, "reporter"), this.#core.isCloud),
			created: epochOf(at(issueFields, "created")),
			description: this.#blocksOf(at(issueFields, "description")),
			subtasks: (listAt(issueFields, "subtasks") ?? []).map((row) => ticketRowOf(row, meta.statusMap)),
			links: parseLinks(issueFields, meta.statusMap),
			comments,
			isServiceDesk: kind === "service-desk",
			history: parseHistory(issueRaw, this.#core.isCloud),
			time: {
				spent: intOrNull(at(issueFields, "timespent")),
				estimate: intOrNull(at(issueFields, "timeoriginalestimate")),
			},
			transitions: parseTransitions(transitionsRaw, meta.statusMap),
			others: others.flatMap((id) => {
				const value = shownValue(id, at(issueRaw, "schema", id), at(issueFields, id), isCloud);
				// The write takes only a field that the settings show.
				const its = more.includes(id) ? change(id) : NO_CHANGE;
				// One that a person took the value out of stays, to get another one.
				if (value === null && its.kind !== "here") return [];
				return [{ id, name: textAt(issueRaw, "names", id) || id, value, change: its }];
			}),
			session: null,
		};
	}

	/** Reads what stands in one ticket, of any project; `undefined`: Jira does not show it. */
	async words(key: string, signal: AbortSignal): Promise<SeenWords | undefined> {
		const fields = "summary,labels,description,project,attachment,comment";
		const answer = await this.#core.read("rest", issuePath(key), signal, { fields });
		if (answer.status === 404) return undefined;
		const row = this.#core.good(answer);
		const its = at(row, "fields");
		const files = listAt(its, "attachment") ?? [];
		return {
			project: textAt(its, "project", "id"),
			key: textAt(row, "key"),
			title: textAt(its, "summary"),
			labels: (listAt(its, "labels") ?? []).filter((label) => typeof label === "string"),
			description: this.#blocksOf(at(its, "description")),
			pictures: files.filter((file) => textAt(file, "mimeType").startsWith("image/")).length,
			comments: intOrNull(at(its, "comment", "total")) ?? (listAt(its, "comment", "comments") ?? []).length,
		};
	}

	#blocksOf(raw: unknown) {
		return this.#core.isCloud ? blocksOf(raw) : wikiBlocks(typeof raw === "string" ? raw : "");
	}

	async #loadComments(path: string, fields: unknown, kind: ProjectKind, signal: AbortSignal): Promise<Comment[]> {
		const inline = listAt(fields, "comment", "comments") ?? [];
		const total = intOrNull(at(fields, "comment", "total")) ?? inline.length;
		// The rows inside of a ticket need not say who reads them. The list of the comments does, at Data Center by a property.
		const isTold = kind !== "service-desk" || inline.every((row) => audienceOf(row) !== "unknown");
		if (total <= inline.length && isTold) return this.#parseCommentRows(inline, kind);
		// Jira Cloud caps inline `fields.comment.comments` at 20, so page the comment resource for the full list.
		const rows: unknown[] = [];
		for (let page = 0; page < COMMENTS_PAGES_MAX && rows.length < total; page += 1) {
			const value = this.#core.good(
				await this.#core.read("rest", `${path}/comment`, signal, {
					startAt: String(rows.length),
					maxResults: String(COMMENTS_PAGE_SIZE),
					...(kind === "service-desk" && !this.#core.isCloud && { expand: "properties" }),
				}),
			);
			const batch = listAt(value, "comments") ?? [];
			if (batch.length === 0) break;
			rows.push(...batch);
			const pageTotal = intOrNull(at(value, "total"));
			if (pageTotal !== null && rows.length >= pageTotal) break;
		}
		return this.#parseCommentRows(rows.length > 0 ? rows : inline, kind);
	}

	#parseCommentRows(list: readonly unknown[], kind: ProjectKind): Comment[] {
		return list
			.map(
				(row): Comment => ({
					id: textAt(row, "id"),
					by: personOf(at(row, "author"), this.#core.isCloud),
					at: epochOf(at(row, "created")),
					body: this.#blocksOf(at(row, "body")),
					...(kind !== "no-customers" && { audience: shownAudience(row, kind) }),
				}),
			)
			.sort((a, b) => a.at - b.at);
	}
}

/** Jira Cloud calls each comment public in a project without customers too: of an unknown project that says nothing. */
function shownAudience(row: unknown, kind: ProjectKind): NonNullable<Comment["audience"]> {
	const audience = audienceOf(row);
	return kind === "service-desk" || audience === "team" ? audience : "unknown";
}

/** The words of a ticket with `fields`, which have its title and its description. */
export function wordsIn(fields: unknown, isCloud: boolean): Words {
	const title = textAt(fields, "summary");
	return isCloud ? cloudWords(title, at(fields, "description")) : wikiWords(title, textAt(fields, "description"));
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

/** Whether the field `id` is the one that holds the epic of the ticket with `fields`. */
export function holdsEpic(id: string, fields: unknown, meta: BoardMeta, isCloud: boolean): boolean {
	const parent = at(fields, "parent");
	const parentKey = textAt(parent, "key");
	const isEpic = isIssueEpic(at(parent, "fields"));
	const linked = meta.epicLinkField === undefined ? "" : textAt(fields, meta.epicLinkField);
	if (!isCloud) return id === meta.epicLinkField && (!isEpic || parentKey === linked);
	// A parent of another kind is no epic, and a new epic would take its place. The old field of Cloud can have an epic that
	// the parent does not say.
	return id === "parent" && (parentKey === "" ? linked === "" : isEpic);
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
