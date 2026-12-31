// What Jira knows of a project, for the settings and for new tickets: its types with their fields, the statuses for finished
// work, its persons, epics and sprints.

import { Failure } from "./failure.ts";
import { canSet, isStandard, jiraFieldOf, shownForm } from "./field-value.ts";
import { homeOf } from "./home.ts";
import { issuePath, numberId } from "./ids.ts";
import { estimationOf, isEpicType, isPoints, parseProjectStatuses, ticketTypeOf } from "./jira-board-parse.ts";
import { type JiraCore, numOrNull, personOf, rowsOf } from "./jira-core.ts";
import { wordsJql } from "./jql.ts";
import { Kept, SHARED_MS, waitedFor } from "./kept.ts";
import type { JiraField, Person, Status, TicketType } from "./own.ts";
import { allRows, searchPage } from "./pages.ts";
import { at, listAt, textAt } from "./request.ts";
import type { OpenField, ProjectSeen, TypeFields } from "./source.ts";

/** The most epics of one answer. */
const EPICS_MAX = 50;

/** What a new ticket has anyway: a place of its own in the form. */
const OWN_PLACES = new Set(["project", "issuetype", "summary"]);

/** What the ticket beside the board always shows, or can't show as text. */
const ALWAYS_SHOWN = new Set([
	"resolution",
	"comment",
	"issuelinks",
	"subtasks",
	"attachment",
	"worklog",
	"timetracking",
]);

/** A type as Jira has it, with its fields by their ids. */
type TypeRows = { readonly type: TicketType; readonly fields: readonly (readonly [string, unknown])[] };

/** Reads projects over a shared `JiraCore`. A project is named by its id. */
export class ProjectRead {
	readonly #core: JiraCore;
	readonly #types = new Kept<readonly TypeFields[]>();

	constructor(core: JiraCore) {
		this.#core = core;
	}

	/** Every project that the account sees. */
	async projects(signal: AbortSignal): Promise<readonly ProjectSeen[]> {
		const rows = this.#core.isCloud
			? await allRows(this.#core, "rest", "project/search", ["values"], signal, { action: "browse" })
			: rowsOf(this.#core.good(await this.#core.read("rest", "project", signal)));
		return rows.map((row) => ({
			id: textAt(row, "id"),
			key: textAt(row, "key"),
			name: textAt(row, "name"),
			style: at(row, "simplified") === true || textAt(row, "style") === "next-gen" ? "team" : "company",
		}));
	}

	/** The types that a new ticket can have, as on the board without epics and subtasks, each with all its fields. */
	types(project: string, signal: AbortSignal): Promise<readonly TypeFields[]> {
		const read = async () => this.#readTypes(numberId(project), AbortSignal.timeout(SHARED_MS));
		return waitedFor(this.#types.read(project, false, read), signal);
	}

	/** Reads the types of the project again next time: Jira refused a ticket, so they can be old. */
	forgetTypes(project: string): void {
		this.#types.forget(project);
	}

	/** The fields that an open ticket has and a new one does not. */
	async openFields(project: string, signal: AbortSignal): Promise<readonly OpenField[]> {
		const types = await this.types(project, signal);
		const known = new Set(["description", ...types.flatMap(({ fields }) => fields.map(({ id }) => id))]);
		const found = new Map<string, OpenField>();
		const newest = await Promise.all(types.map(({ type }) => this.#openFieldsOf(project, type, signal)));
		const add = ([id, row]: readonly [string, unknown], isReadOnly: boolean) => {
			if (found.has(id) || known.has(id) || OWN_PLACES.has(id) || ALWAYS_SHOWN.has(id)) return;
			if (placeOf(id, row) !== "field" || isStandard(id, at(row, "schema"))) return;
			const { name, kind } = jiraFieldOf(id, row, false);
			found.set(id, { id, name, kind, isReadOnly });
		};
		for (const { editable } of newest) for (const field of editable) add(field, !canSet(field[1]));
		// A closed ticket can have no field to change. When all are closed, nothing is known of what is left here.
		const isKnown = newest.some(({ editable }) => editable.length > 0);
		for (const { seen } of newest) for (const field of seen) add(field, isKnown);
		return [...found.values()];
	}

	/** The statuses of the stage "done". */
	async goals(project: string, signal: AbortSignal): Promise<readonly Status[]> {
		const path = `project/${numberId(project)}/statuses`;
		const { statusMap } = parseProjectStatuses(this.#core.good(await this.#core.read("rest", path, signal)));
		return [...statusMap.values()].filter(({ stage }) => stage === "done");
	}

	/** The persons who can have a ticket, by a part of their name. */
	async peopleOf(project: string, text: string, signal: AbortSignal): Promise<readonly Person[]> {
		if (this.#core.isCloud) return this.peopleIn(numberId(project), text, signal);
		// Data Center takes only the key here.
		return this.peopleIn(textAt(await this.#project(project, signal), "key"), text, signal);
	}

	/** `peopleOf` for what Jira takes: the key of the project, at Cloud also its id. */
	async peopleIn(project: string, text: string, signal: AbortSignal): Promise<readonly Person[]> {
		const { isCloud } = this.#core;
		const query = { project, [isCloud ? "query" : "username"]: text, maxResults: "20" };
		return rowsOf(this.#core.good(await this.#core.read("rest", "user/assignable/search", signal, query))).flatMap(
			(row) => (isCloud && textAt(row, "accountType") !== "atlassian" ? [] : (personOf(row, isCloud) ?? [])),
		);
	}

	/** The epics that are not done, by a part of their name. */
	async epics(
		project: string,
		text: string,
		signal: AbortSignal,
	): Promise<readonly { readonly key: string; readonly name: string }[]> {
		const types = (listAt(await this.#project(project, signal), "issueTypes") ?? [])
			.filter((row) => isEpicType(textAt(row, "name"), numOrNull(at(row, "hierarchyLevel"))))
			.map((row) => numberId(textAt(row, "id")));
		if (types.length === 0) return [];
		const named = wordsJql("summary", text, "all");
		const jql = [
			`project = ${project} AND issuetype in (${types.join(", ")}) AND statusCategory != Done`,
			...(named === undefined ? [] : [named]),
		].join(" AND ");
		const search = { jql: `${jql} ORDER BY updated DESC`, fields: ["summary"], max: EPICS_MAX };
		const { rows } = await searchPage(this.#core, search, signal);
		return rows.map((row) => ({ key: textAt(row, "key"), name: textAt(row, "fields", "summary") }));
	}

	/**
	 * The sprints that are not closed, the active ones first: those that a board of this project made. Another one on such a
	 * board belongs to another project, and the gate would refuse it.
	 */
	async sprints(
		project: string,
		signal: AbortSignal,
	): Promise<readonly { readonly id: string; readonly name: string; readonly state: "active" | "future" }[]> {
		const boards = await this.boardsOf(project, signal);
		const lists = await Promise.all(boards.map((board) => this.#sprintsOf(board, signal)));
		return lists
			.flat()
			.map((row) => ({
				id: textAt(row, "id"),
				name: textAt(row, "name"),
				state: textAt(row, "state") === "active" ? ("active" as const) : ("future" as const),
			}))
			.sort((a, b) => Number(b.state === "active") - Number(a.state === "active"));
	}

	/** The boards that belong to the project, as Jira has them. */
	async boardsOf(project: string, signal: AbortSignal): Promise<readonly unknown[]> {
		const query = { projectKeyOrId: numberId(project) };
		const rows = await allRows(this.#core, "agile", "board", ["values"], signal, query);
		const homes = await Promise.all(rows.map((row) => homeOf(this.#core, row, signal)));
		return rows.filter((_, at) => homes[at]?.id === project);
	}

	async #sprintsOf(board: unknown, signal: AbortSignal): Promise<readonly unknown[]> {
		if (textAt(board, "type") === "kanban") return [];
		const id = numberId(textAt(board, "id"));
		try {
			const query = { state: "active,future" };
			const rows = await allRows(this.#core, "agile", `board/${id}/sprint`, ["values"], signal, query);
			return rows.filter((row) => textAt(row, "originBoardId") === id);
		} catch (error) {
			// Jira refuses this for a board without sprints, and for one that the account may not look into.
			if (isRefused(error)) return [];
			throw error;
		}
	}

	async #project(project: string, signal: AbortSignal): Promise<unknown> {
		return this.#core.good(await this.#core.read("rest", `project/${numberId(project)}`, signal));
	}

	async #readTypes(project: string, signal: AbortSignal): Promise<readonly TypeFields[]> {
		const [rows, points] = await Promise.all([this.#typeRowsOf(project, signal), this.#pointsOf(project, signal)]);
		return rows.map(({ type, fields }) => typeFieldsOf(type, fields, points, this.#core.isCloud));
	}

	/**
	 * The field that a card shows as the points, by the rule of the board: the one that the first board of the project with
	 * sprints counts its work in, else (also when the account may not look into that board) the first one of the site by its
	 * kind.
	 */
	async #pointsOf(project: string, signal: AbortSignal): Promise<string | undefined> {
		const counted = await this.#countedOn(project, signal).catch(noneIfRefused);
		if (counted !== undefined) return counted;
		const fields = await this.#core
			.kept("field", signal)
			.then((value) => rowsOf(value))
			.catch(noneIfRefused);
		return textAt(fields?.find(isPoints), "id") || undefined;
	}

	/** The field that the first board of the project with sprints counts its work in. */
	async #countedOn(project: string, signal: AbortSignal): Promise<string | undefined> {
		const board = (await this.boardsOf(project, signal)).find((row) => textAt(row, "type") !== "kanban");
		if (board === undefined) return undefined;
		const path = `board/${numberId(textAt(board, "id"))}/configuration`;
		return estimationOf(this.#core.good(await this.#core.read("agile", path, signal)));
	}

	async #typeRowsOf(project: string, signal: AbortSignal): Promise<readonly TypeRows[]> {
		const path = `issue/createmeta/${project}/issuetypes`;
		const { isCloud } = this.#core;
		const rows = await allRows(this.#core, "rest", path, ["issueTypes", "values"], signal).catch((error) => {
			// Data Center before 8.4 has only the old call.
			if (!isCloud && error instanceof Failure && error.why === "gone") return undefined;
			throw error;
		});
		if (rows === undefined) return this.#oldTypeRowsOf(project, signal);
		return Promise.all(
			rows.filter(isForNew).map(async (row) => {
				const type = ticketTypeOf(row);
				const fields = await allRows(
					this.#core,
					"rest",
					`${path}/${numberId(type.id)}`,
					["fields", "values"],
					signal,
				);
				return {
					type,
					fields: fields.map((field) => [textAt(field, "fieldId") || textAt(field, "key"), field] as const),
				};
			}),
		);
	}

	async #oldTypeRowsOf(project: string, signal: AbortSignal): Promise<readonly TypeRows[]> {
		const query = { projectIds: project, expand: "projects.issuetypes.fields" };
		const value = this.#core.good(await this.#core.read("rest", "issue/createmeta", signal, query));
		return (listAt(listAt(value, "projects")?.[0], "issuetypes") ?? [])
			.filter(isForNew)
			.map((row) => ({ type: ticketTypeOf(row), fields: fieldRowsOf(at(row, "fields")) }));
	}

	/** The fields of the newest ticket of a type: those on its screen for changes, and those that it can show. */
	async #openFieldsOf(
		project: string,
		{ id }: TicketType,
		signal: AbortSignal,
	): Promise<Record<"editable" | "seen", TypeRows["fields"]>> {
		const jql = `project = ${project} AND issuetype = ${id} ORDER BY created DESC`;
		const { rows } = await searchPage(this.#core, { jql, fields: ["summary"], max: 1 }, signal);
		const key = textAt(rows[0], "key");
		if (key === "") return { editable: [], seen: [] };
		const query = { fields: "*all,-comment,-description", expand: "editmeta,names,schema" };
		const value = this.#core.good(await this.#core.read("rest", issuePath(key), signal, query));
		return {
			editable: fieldRowsOf(at(value, "editmeta", "fields")),
			seen: fieldRowsOf(at(value, "schema"))
				.filter(([id, schema]) => isOffered(id, schema))
				.map(([id, schema]) => [id, { name: textAt(value, "names", id), schema }]),
		};
	}
}

/** Whether Jira itself refused a read, so that asking again does not help. */
const isRefused = (error: unknown) => error instanceof Failure && ["refused", "rights", "gone"].includes(error.why);

/** Goes on without an answer that Jira refused. Any other failure stays one. */
function noneIfRefused(error: unknown): undefined {
	if (!isRefused(error)) throw error;
}

/**
 * Whether the settings offer a field that is on no screen: one of an administrator, or a list or a text of Jira itself.
 * The other ones of Jira itself are counters and dates of its own.
 */
const isOffered = (id: string, schema: unknown) =>
	(textAt(schema, "custom") !== "" || ["array", "string"].includes(textAt(schema, "type"))) &&
	shownForm(id, schema) !== undefined;

/** The fields of an answer that has them by their ids. */
export const fieldRowsOf = (fields: unknown): readonly (readonly [string, unknown])[] =>
	typeof fields === "object" && fields !== null ? Object.entries(fields) : [];

const isForNew = (type: unknown) =>
	textAt(type, "id") !== "" &&
	at(type, "subtask") !== true &&
	!isEpicType(textAt(type, "name"), numOrNull(at(type, "hierarchyLevel")));

/** What a field is for a ticket: an epic link, a sprint and a parent are no fields of the form. */
function placeOf(id: string, row: unknown): "parent" | "epic-link" | "sprint" | "field" {
	const custom = textAt(row, "schema", "custom");
	if (id === "parent") return "parent";
	if (custom.endsWith(":gh-epic-link")) return "epic-link";
	return custom.endsWith(":gh-sprint") ? "sprint" : "field";
}

function typeFieldsOf(
	type: TicketType,
	rows: TypeRows["fields"],
	points: string | undefined,
	isCloud: boolean,
): TypeFields {
	let description: TypeFields["description"] = "none";
	let epic: JiraField | null = null;
	const fields: JiraField[] = [];
	for (const [id, row] of rows) {
		if (id === "" || OWN_PLACES.has(id)) continue;
		// Jira takes the reporter from the key. It need not say whether it has a value of its own (`hasDefaultValue`): then its
		// own refusal decides.
		const required = at(row, "required") === true && at(row, "hasDefaultValue") === false && id !== "reporter";
		const field = jiraFieldOf(id, row, required);
		const place = placeOf(id, row);
		if (id === "description") description = required ? "required" : "optional";
		else if (place === (isCloud ? "parent" : "epic-link")) epic = { ...field, kind: "ticket" };
		else if (place === "field") fields.push(field);
		else if (required) fields.push({ ...field, kind: "other" });
	}
	const requestType = rows.find(([id, row]) => shownForm(id, at(row, "schema")) === "request")?.[0] ?? null;
	return { type, description, epic, fields, points: points ?? null, requestType };
}
