// Turns Jira's answers into the values of the board: columns, fields, cards, epics, priorities and sprints.

import { standardOf } from "./field-value.ts";
import { epochOrNull, intOrNull, numOrNull, personOf } from "./jira-core.ts";
import type {
	Board,
	Column,
	Epic,
	Hue,
	Person,
	Priority,
	Sprint,
	Stage,
	Status,
	Ticket,
	TicketRow,
	TicketType,
	TypeMark,
} from "./own.ts";
import { at, listAt, textAt } from "./request.ts";
import type { TypeFields } from "./source.ts";

/** Discovered field ids and cached static metadata for one board. */
export type BoardMeta = {
	readonly columns: readonly Column[];
	readonly columnByStatus: ReadonlyMap<string, string>;
	readonly statusMap: ReadonlyMap<string, Status>;
	readonly types: readonly TicketType[];
	readonly priorities: readonly Priority[];
	readonly priorityById: ReadonlyMap<string, Priority>;
	readonly can: Board["can"];
	readonly me: Person | null;
	readonly pointsField: string | undefined;
	readonly epicLinkField: string | undefined;
	readonly epicColorField: string | undefined;
	readonly issueColorField: string | undefined;
	readonly flaggedField: string | undefined;
	readonly rankField: string | undefined;
	readonly rankFieldId: number | undefined;
	/** The custom fields that an open ticket shows without a setting: sprints, request type and time limits. */
	readonly standardFields: readonly string[];
	useUpdatedFallback: boolean;
};

/** An epic before its tickets are counted. */
export type EpicSeed = {
	readonly key: string;
	readonly name: string;
	readonly hue: Hue;
	readonly stage: Stage;
};

const BASE_CARD_FIELDS = [
	"summary",
	"issuetype",
	"status",
	"priority",
	"assignee",
	"labels",
	"parent",
	"subtasks",
	"duedate",
	"statuscategorychangedate",
	"created",
	"updated",
	"comment",
	"issuelinks",
] as const;

/** Returns the issue field list needed to populate card views. */
export function cardFieldsOf(meta: BoardMeta): readonly string[] {
	const fields: string[] = [...BASE_CARD_FIELDS];
	for (const extra of [
		meta.pointsField,
		meta.epicLinkField,
		meta.epicColorField,
		meta.issueColorField,
		meta.flaggedField,
		meta.rankField,
	]) {
		if (extra !== undefined && !fields.includes(extra)) fields.push(extra);
	}
	return fields;
}

/** Parses one Jira issue payload into a board `Ticket`, or `undefined` if excluded from columns. */
export function ticketOf(row: unknown, meta: BoardMeta, isCloud: boolean, requireColumn = true): Ticket | undefined {
	const key = textAt(row, "key");
	const fields = at(row, "fields");
	if (key === "" || fields === undefined) return undefined;
	if (isIssueEpic(fields) || at(fields, "issuetype", "subtask") === true) return undefined;
	const status = statusOf(at(fields, "status"), meta.statusMap);
	const column = meta.columnByStatus.get(status.id);
	if (requireColumn && column === undefined) return undefined;
	const priority = priorityOf(at(fields, "priority"), meta.priorityById);
	const rawPoints = meta.pointsField === undefined ? undefined : at(fields, meta.pointsField);
	const labels = (listAt(fields, "labels") ?? []).filter((one): one is string => typeof one === "string");
	const updated = epochOrNull(at(fields, "updated")) ?? 0;
	const since = epochOrNull(at(fields, "statuscategorychangedate")) ?? updated;
	const commentTotal = intOrNull(at(fields, "comment", "total")) ?? listAt(fields, "comment", "comments")?.length ?? 0;
	const flaggedValue = meta.flaggedField === undefined ? undefined : at(fields, meta.flaggedField);
	return {
		key,
		summary: textAt(fields, "summary"),
		type: ticketTypeOf(at(fields, "issuetype")),
		status,
		column: column ?? "",
		priority,
		assignee: personOf(at(fields, "assignee"), isCloud),
		points: numOrNull(rawPoints),
		labels,
		epic: epicKeyOf(fields, meta),
		subtasks: subtaskCountsOf(listAt(fields, "subtasks")),
		flagged: Array.isArray(flaggedValue) ? flaggedValue.length > 0 : Boolean(flaggedValue),
		due: textAt(fields, "duedate") || null,
		since: since as Ticket["since"],
		comments: commentTotal,
		links: listAt(fields, "issuelinks")?.length ?? 0,
		updated: updated as Ticket["updated"],
	};
}

/** Converts a Jira status object into a `Status`, preferring cached project metadata. */
export function statusOf(raw: unknown, statusMap: ReadonlyMap<string, Status>): Status {
	const id = textAt(raw, "id");
	const known = statusMap.get(id);
	if (known !== undefined) return known;
	return {
		id,
		name: textAt(raw, "name") || id,
		stage: stageOf(textAt(raw, "statusCategory", "key")),
	};
}

/** Converts a Jira issue object into a compact `TicketRow` for subtasks, parents, and links. */
export function ticketRowOf(raw: unknown, statusMap: ReadonlyMap<string, Status>): TicketRow {
	const fields = at(raw, "fields");
	return {
		key: textAt(raw, "key"),
		summary: textAt(fields, "summary"),
		type: ticketTypeOf(at(fields, "issuetype")),
		status: statusOf(at(fields, "status"), statusMap),
	};
}

/** Whether a Jira issue `fields` object represents an epic. */
export function isIssueEpic(fields: unknown): boolean {
	return isEpicType(textAt(fields, "issuetype", "name"), numOrNull(at(fields, "issuetype", "hierarchyLevel")));
}

/** Maps a Jira status category key into the board's three progress stages. */
export function stageOf(categoryKey: string): Stage {
	if (categoryKey === "new") return "new";
	if (categoryKey === "done") return "done";
	return "doing";
}

/** Maps English and German Jira issue type names into a `TypeMark`. */
export function typeMarkOf(name: string, subtask: boolean, hierarchyLevel: number | null): TypeMark {
	if (subtask) return "subtask";
	if (isEpicType(name, hierarchyLevel)) return "epic";
	switch (name.trim().toLowerCase()) {
		case "bug":
		case "fehler":
			return "bug";
		case "story":
			return "story";
		case "task":
		case "aufgabe":
			return "task";
		case "feature":
		case "new feature":
		case "improvement":
			return "feature";
		default:
			return "other";
	}
}

/** Maps Jira epic and issue colour tokens into a `Hue`. */
export function hueOf(raw: string): Hue {
	const lower = raw.trim().toLowerCase();
	if (lower === "") return "grey";
	const ghx: Readonly<Record<string, Hue>> = {
		"ghx-label-1": "orange",
		"ghx-label-2": "yellow",
		"ghx-label-3": "orange",
		"ghx-label-4": "blue",
		"ghx-label-5": "teal",
		"ghx-label-6": "green",
		"ghx-label-7": "purple",
		"ghx-label-8": "purple",
		"ghx-label-9": "red",
		"ghx-label-10": "blue",
		"ghx-label-11": "teal",
		"ghx-label-12": "grey",
		"ghx-label-13": "green",
		"ghx-label-14": "orange",
		color_1: "orange",
		color_2: "yellow",
		color_3: "orange",
		color_4: "blue",
		color_5: "teal",
		color_6: "green",
		color_7: "purple",
		color_8: "purple",
		color_9: "red",
		color_10: "blue",
		color_11: "teal",
		color_12: "grey",
		color_13: "green",
		color_14: "orange",
	};
	const mapped = ghx[lower];
	if (mapped !== undefined) return mapped;
	if (lower.includes("purple")) return "purple";
	if (lower.includes("blue")) return "blue";
	if (lower.includes("teal")) return "teal";
	if (lower.includes("green")) return "green";
	if (lower.includes("yellow")) return "yellow";
	if (lower.includes("orange")) return "orange";
	if (lower.includes("red")) return "red";
	return "grey";
}

/** Whether a ticket type is an epic: by its level, which Data Center does not have, else by its name. */
export function isEpicType(name: string, hierarchyLevel: number | null): boolean {
	return (hierarchyLevel !== null && hierarchyLevel >= 1) || name.trim().toLowerCase() === "epic";
}

/** Converts a Jira issue type into a `TicketType`. */
export function ticketTypeOf(raw: unknown): TicketType {
	const id = textAt(raw, "id");
	const name = textAt(raw, "name");
	const subtask = at(raw, "subtask") === true;
	const level = numOrNull(at(raw, "hierarchyLevel"));
	return { id, name, mark: typeMarkOf(name, subtask, level) };
}

export function parseProjectStatuses(raw: unknown): {
	readonly statusMap: Map<string, Status>;
	readonly types: TicketType[];
} {
	const statusMap = new Map<string, Status>();
	const types: TicketType[] = [];
	const seenTypes = new Set<string>();
	const list = Array.isArray(raw) ? raw : [];
	for (const entry of list) {
		const id = textAt(entry, "id");
		const name = textAt(entry, "name");
		const subtask = at(entry, "subtask") === true;
		const level = numOrNull(at(entry, "hierarchyLevel"));
		if (id !== "" && !subtask && !isEpicType(name, level) && !seenTypes.has(id)) {
			seenTypes.add(id);
			types.push({ id, name, mark: typeMarkOf(name, subtask, level) });
		}
		for (const statusRaw of listAt(entry, "statuses") ?? []) {
			const sid = textAt(statusRaw, "id");
			if (sid === "" || statusMap.has(sid)) continue;
			statusMap.set(sid, {
				id: sid,
				name: textAt(statusRaw, "name") || sid,
				stage: stageOf(textAt(statusRaw, "statusCategory", "key")),
			});
		}
	}
	return { statusMap, types };
}

export function parseColumns(
	configRaw: unknown,
	statusMap: ReadonlyMap<string, Status>,
): { readonly columns: Column[]; readonly columnByStatus: Map<string, string> } {
	const rawCols = listAt(configRaw, "columnConfig", "columns") ?? [];
	const hasLimits = textAt(configRaw, "columnConfig", "constraintType") !== "none";
	const columns: Column[] = [];
	const columnByStatus = new Map<string, string>();
	for (let i = 0; i < rawCols.length; i += 1) {
		const col = rawCols[i];
		const statuses: Status[] = [];
		for (const s of listAt(col, "statuses") ?? []) {
			const sid = textAt(s, "id");
			if (sid === "") continue;
			statuses.push(statusMap.get(sid) ?? { id: sid, name: sid, stage: "doing" });
		}
		const id = statuses.length === 0 ? `none-${i}` : statuses.map((status) => status.id).join("_");
		for (const status of statuses) columnByStatus.set(status.id, id);
		columns.push({
			id,
			name: textAt(col, "name"),
			statuses,
			stage: columnStageOf(statuses, i, rawCols.length),
			min: hasLimits ? intOrNull(at(col, "min")) : null,
			max: hasLimits ? intOrNull(at(col, "max")) : null,
		});
	}
	return { columns, columnByStatus };
}

function columnStageOf(statuses: readonly Status[], index: number, total: number): Stage {
	if (statuses.length === 0) {
		if (index === 0) return "new";
		if (index === total - 1) return "done";
		return "doing";
	}
	const first = statuses[0]?.stage ?? "doing";
	return statuses.every((status) => status.stage === first) ? first : "doing";
}

export function discoverFields(
	fieldsRaw: unknown,
	configRaw: unknown,
): Pick<
	BoardMeta,
	| "pointsField"
	| "epicLinkField"
	| "epicColorField"
	| "issueColorField"
	| "flaggedField"
	| "rankField"
	| "rankFieldId"
	| "standardFields"
> {
	const list = Array.isArray(fieldsRaw) ? fieldsRaw : [];
	let pointsField: string | undefined;
	let epicLinkField: string | undefined;
	let epicColorField: string | undefined;
	let issueColorField: string | undefined;
	let flaggedField: string | undefined;
	for (const field of list) {
		const id = textAt(field, "id");
		if (id === "") continue;
		const name = nameOf(field);
		const custom = textAt(field, "schema", "custom");
		if (pointsField === undefined && isPoints(field)) pointsField = id;
		if (epicLinkField === undefined && custom.endsWith(":gh-epic-link")) epicLinkField = id;
		if (epicColorField === undefined && custom.endsWith(":gh-epic-color")) epicColorField = id;
		if (issueColorField === undefined && custom.endsWith(":jsw-issue-color")) issueColorField = id;
		if (flaggedField === undefined && name === "flagged") flaggedField = id;
	}
	pointsField = estimationOf(configRaw) ?? pointsField;
	const { rankField, rankFieldId } = parseRankField(at(configRaw, "ranking", "rankCustomFieldId"));
	return {
		pointsField,
		epicLinkField,
		epicColorField,
		issueColorField,
		flaggedField,
		rankField,
		rankFieldId,
		standardFields: standardOf(list),
	};
}

const nameOf = (field: unknown) => textAt(field, "name").trim().toLowerCase();

/** Whether `field` is the one that Jira makes for the points, by its kind, else by the two names that it gives it. */
export function isPoints(field: unknown): boolean {
	const custom = textAt(field, "schema", "custom");
	if (custom.endsWith(":jsw-story-points")) return true;
	return custom.endsWith(":float") && ["story points", "story point estimate"].includes(nameOf(field));
}

/** The field that a board counts its work in; `undefined`: none that a card shows as points. */
export function estimationOf(configRaw: unknown): string | undefined {
	const id = textAt(configRaw, "estimation", "field", "fieldId");
	return id.startsWith("customfield_") ? id : undefined;
}

function parseRankField(raw: unknown): {
	readonly rankField: string | undefined;
	readonly rankFieldId: number | undefined;
} {
	if (typeof raw === "number" && Number.isFinite(raw)) {
		const id = Math.trunc(raw);
		return id > 0
			? { rankField: `customfield_${id}`, rankFieldId: id }
			: { rankField: undefined, rankFieldId: undefined };
	}
	if (typeof raw === "string" && raw.startsWith("customfield_")) {
		const id = Number(raw.slice("customfield_".length));
		const validId = Number.isFinite(id) && id > 0 ? Math.trunc(id) : undefined;
		return validId === undefined
			? { rankField: undefined, rankFieldId: undefined }
			: { rankField: raw, rankFieldId: validId };
	}
	if (typeof raw === "string" && /^\d+$/.test(raw)) {
		const id = Number(raw);
		return id > 0
			? { rankField: `customfield_${id}`, rankFieldId: id }
			: { rankField: undefined, rankFieldId: undefined };
	}
	return { rankField: undefined, rankFieldId: undefined };
}

/** The priorities that new tickets of any of `types` can have, the highest first, as Jira lists them. */
export function prioritiesOf(types: readonly TypeFields[]): {
	readonly priorities: Priority[];
	readonly priorityById: Map<string, Priority>;
} {
	const names = new Map<string, string>();
	for (const { fields } of types)
		for (const { id, name } of fields.find((field) => field.id === "priority")?.choices ?? []) names.set(id, name);
	const count = names.size;
	const all: Priority[] = [...names].map(([id, name], index) => ({
		id,
		name,
		level: count <= 5 ? index + 1 : 1 + Math.round((index * 4) / (count - 1)),
	}));
	const priorityById = new Map(all.map((priority) => [priority.id, priority]));
	return { priorities: all, priorityById };
}

export function parseSprint(raw: unknown): Sprint {
	const stateRaw = textAt(raw, "state");
	const state: Sprint["state"] = stateRaw === "future" || stateRaw === "closed" ? stateRaw : "active";
	return {
		id: textAt(raw, "id"),
		name: textAt(raw, "name"),
		goal: textAt(raw, "goal"),
		state,
		start: epochOrNull(at(raw, "startDate")),
		end: epochOrNull(at(raw, "endDate")),
	};
}

function priorityOf(raw: unknown, priorityById: ReadonlyMap<string, Priority>): Priority | null {
	const id = textAt(raw, "id");
	if (id === "") return null;
	const known = priorityById.get(id);
	if (known !== undefined) return known;
	const name = textAt(raw, "name");
	return name === "" ? null : { id, name, level: null };
}

function epicKeyOf(fields: unknown, meta: BoardMeta): string | null {
	const parent = at(fields, "parent");
	if (parent !== undefined && isIssueEpic(at(parent, "fields"))) {
		const key = textAt(parent, "key");
		if (key !== "") return key;
	}
	if (meta.epicLinkField !== undefined) {
		const key = textAt(fields, meta.epicLinkField);
		if (key !== "") return key;
	}
	return null;
}

function subtaskCountsOf(list: readonly unknown[] | undefined): Ticket["subtasks"] {
	if (list === undefined || list.length === 0) return null;
	let done = 0;
	for (const sub of list) {
		if (stageOf(textAt(sub, "fields", "status", "statusCategory", "key")) === "done") done += 1;
	}
	return { done, all: list.length };
}

export function collectTicketsAndEpics(
	rows: readonly unknown[],
	meta: BoardMeta,
	isCloud: boolean,
	seededEpics?: ReadonlyMap<string, EpicSeed>,
): { readonly tickets: Ticket[]; readonly epics: Epic[] } {
	const epicSeeds = new Map<string, EpicSeed>(seededEpics);
	for (const row of rows) {
		const key = textAt(row, "key");
		const fields = at(row, "fields");
		if (key !== "" && isIssueEpic(fields)) epicSeeds.set(key, epicSeedFromRow(key, fields, meta));
	}
	const tickets: Ticket[] = [];
	for (const row of rows) {
		const ticket = ticketOf(row, meta, isCloud);
		if (ticket === undefined) continue;
		tickets.push(ticket);
		seedParentEpic(epicSeeds, ticket.epic, at(row, "fields", "parent"));
	}
	return { tickets, epics: buildEpics(epicSeeds, tickets) };
}

export function epicSeedFromRow(key: string, fields: unknown, meta: BoardMeta): EpicSeed {
	const rawColor =
		(meta.epicColorField === undefined ? "" : textAt(fields, meta.epicColorField)) ||
		(meta.issueColorField === undefined ? "" : textAt(fields, meta.issueColorField));
	return {
		key,
		name: textAt(fields, "summary") || key,
		hue: hueOf(rawColor),
		stage: stageOf(textAt(fields, "status", "statusCategory", "key")),
	};
}

export function epicSeedsFromBoard(epics: readonly Epic[]): Map<string, EpicSeed> {
	return new Map(
		epics.map((epic) => [epic.key, { key: epic.key, name: epic.name, hue: epic.hue, stage: epic.stage }]),
	);
}

export function seedParentEpic(seeds: Map<string, EpicSeed>, epicKey: string | null, parent: unknown): void {
	if (epicKey === null || seeds.has(epicKey)) return;
	if (parent !== undefined && textAt(parent, "key") === epicKey && isIssueEpic(at(parent, "fields"))) {
		seeds.set(epicKey, {
			key: epicKey,
			name: textAt(parent, "fields", "summary") || epicKey,
			hue: "grey",
			stage: stageOf(textAt(parent, "fields", "status", "statusCategory", "key")),
		});
		return;
	}
	seeds.set(epicKey, { key: epicKey, name: epicKey, hue: "grey", stage: "doing" });
}

export function buildEpics(seeds: ReadonlyMap<string, EpicSeed>, tickets: readonly Ticket[]): Epic[] {
	const counts = new Map<string, { done: number; all: number }>();
	for (const ticket of tickets) {
		if (ticket.epic === null) continue;
		const entry = counts.get(ticket.epic) ?? { done: 0, all: 0 };
		entry.all += 1;
		if (ticket.status.stage === "done") entry.done += 1;
		counts.set(ticket.epic, entry);
	}
	return [...seeds.values()].map((seed) => {
		const count = counts.get(seed.key) ?? { done: 0, all: 0 };
		return { ...seed, done: count.done, all: count.all };
	});
}

export function sortByKeys(tickets: readonly Ticket[], orderKeys: readonly string[]): Ticket[] {
	const byKey = new Map(tickets.map((ticket) => [ticket.key, ticket]));
	const ordered: Ticket[] = [];
	for (const key of orderKeys) {
		const ticket = byKey.get(key);
		if (ticket === undefined) continue;
		ordered.push(ticket);
		byKey.delete(key);
	}
	for (const remaining of byKey.values()) ordered.push(remaining);
	return ordered;
}

export function sameTicket(a: Ticket, b: Ticket): boolean {
	if (
		a.key !== b.key ||
		a.summary !== b.summary ||
		a.column !== b.column ||
		a.points !== b.points ||
		a.epic !== b.epic ||
		a.flagged !== b.flagged ||
		a.due !== b.due ||
		a.since !== b.since ||
		a.comments !== b.comments ||
		a.links !== b.links ||
		a.updated !== b.updated
	)
		return false;
	if (a.type.id !== b.type.id || a.type.name !== b.type.name || a.type.mark !== b.type.mark) return false;
	if (a.status.id !== b.status.id || a.status.name !== b.status.name || a.status.stage !== b.status.stage)
		return false;
	if (
		a.priority?.id !== b.priority?.id ||
		a.priority?.name !== b.priority?.name ||
		a.priority?.level !== b.priority?.level
	)
		return false;
	if (a.assignee?.id !== b.assignee?.id || a.assignee?.name !== b.assignee?.name) return false;
	if (a.subtasks?.done !== b.subtasks?.done || a.subtasks?.all !== b.subtasks?.all) return false;
	if (a.labels.length !== b.labels.length) return false;
	for (let i = 0; i < a.labels.length; i += 1) {
		if (a.labels[i] !== b.labels[i]) return false;
	}
	return true;
}
