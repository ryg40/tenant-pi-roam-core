// Moves a ticket to the status for finished work, step by step. Each step reads the ticket first, so it can run again at
// any time: it goes on from where the ticket is, never back, and never to the same status twice.

import type { Finished } from "./contract.server.ts";
import { Failure } from "./failure.ts";
import { filled, jiraFieldOf } from "./field-value.ts";
import { type GatedWrites, NOT_TICKED, PRE_READ_MS } from "./gate.ts";
import { issuePath, numberId } from "./ids.ts";
import { statusOf } from "./jira-board-parse.ts";
import type { JiraCore } from "./jira-core.ts";
import type { FieldEntry, JiraField, Status } from "./own.ts";
import { fieldRowsOf, type ProjectRead } from "./project-read.ts";
import { at, listAt, textAt } from "./request.ts";

/** A way out of the present status, with the fields that it asks for. One that it only offers stays as it is. */
type Way = { readonly id: string; readonly to: Status; readonly fields: readonly JiraField[] };

/** A ticket as it is right before a step. */
type Place = { readonly project: string; readonly status: Status; readonly ways: readonly Way[] };

type Stop = Extract<Finished, { kind: "stands" }>["why"];

/** Finishes tickets over a shared `JiraCore`. */
export class JiraFinish {
	readonly #core: JiraCore;
	readonly #writes: GatedWrites;
	readonly #projects: ProjectRead;

	constructor(core: JiraCore, writes: GatedWrites, projects: ProjectRead) {
		this.#core = core;
		this.#writes = writes;
		this.#projects = projects;
	}

	/**
	 * `goal`: the id of the "done" status, `null`: the only one of the project. `entries` has values for the fields that the
	 * ways ask for; one that no way asks for is left out, as one answer counts for many tickets. A `Failure` is an answer
	 * here: a step before it can have moved the ticket.
	 */
	async finish(key: string, goal: string | null, entries: readonly FieldEntry[]): Promise<Finished> {
		try {
			return await this.#steps(key, goal, entries);
		} catch (error) {
			if (!(error instanceof Failure)) throw error;
			return { kind: "refused", trouble: error.trouble };
		}
	}

	async #steps(key: string, goal: string | null, entries: readonly FieldEntry[]): Promise<Finished> {
		const been = new Set<string>();
		for (;;) {
			const signal = AbortSignal.timeout(PRE_READ_MS);
			const { project, status, ways } = await this.#look(key, signal);
			if (!(await this.#writes.allows(project))) return NOT_TICKED;
			if (status.stage === "done") return { kind: "done", status };
			const stands = (why: Stop): Finished => ({ kind: "stands", status, why });
			// A rule of the workflow brought it back.
			if (been.has(status.id)) return stands("no-way");
			been.add(status.id);
			const [only, other] = goal === null ? await this.#projects.goals(project, signal) : [];
			if (other !== undefined) return stands("goal");
			const target = goal ?? only?.id;
			if (target === undefined) return stands("no-way");
			if (ways.length === 0) return stands((await this.#mayMove(key, signal)) ? "no-way" : "rights");
			let next = ways.filter(({ to }) => to.id === target);
			if (next.length === 0) {
				const columns = await this.#columnsOf(project, status.id, signal);
				if (columns === undefined) return stands("no-way");
				next = furthest(ways, columns, status.id, target).filter(({ to }) => !been.has(to.id));
			}
			const [way, second] = next;
			if (way === undefined) return stands("no-way");
			// Two ways into one status are not the same: each has its own rules in Jira.
			if (second !== undefined) return stands("ways");
			const { values, tickets, needs } = filled(way.fields, entries, this.#core.isCloud);
			if (needs.length > 0) return { kind: "needs", status, fields: [...needs] };
			const body = { transition: { id: way.id }, ...changeOf(values) };
			const touched = { tickets: [key, ...tickets] };
			const sent = await this.#writes.write("rest", `${issuePath(key)}/transitions`, "POST", body, touched);
			if (sent.kind === "unknown") return sent;
			if (sent.kind === "refused") return sent.trouble.why === "rights" ? stands("rights") : sent;
		}
	}

	async #look(key: string, signal: AbortSignal): Promise<Place> {
		const path = issuePath(key);
		const [ticket, ways] = await Promise.all([
			this.#core.read("rest", path, signal, { fields: "status,project" }).then((a) => this.#core.good(a)),
			this.#core
				.read("rest", `${path}/transitions`, signal, { expand: "transitions.fields" })
				.then((a) => this.#core.good(a)),
		]);
		return {
			project: textAt(ticket, "fields", "project", "id"),
			status: statusOf(at(ticket, "fields", "status"), new Map()),
			ways: (listAt(ways, "transitions") ?? []).map((way) => ({
				id: textAt(way, "id"),
				to: statusOf(at(way, "to"), new Map()),
				fields: fieldRowsOf(at(way, "fields"))
					.filter(([, row]) => at(row, "required") === true && at(row, "hasDefaultValue") !== true)
					.map(([id, row]) => jiraFieldOf(id, row, true)),
			})),
		};
	}

	/** Jira shows no way at all to an account that may not move the ticket. */
	async #mayMove(key: string, signal: AbortSignal): Promise<boolean> {
		const query = { issueKey: key, permissions: "TRANSITION_ISSUES" };
		const value = this.#core.good(await this.#core.read("rest", "mypermissions", signal, query));
		return at(value, "permissions", "TRANSITION_ISSUES", "havePermission") !== false;
	}

	/**
	 * The statuses of each column from left to right, by their ids, of the first board of the project that shows `status`;
	 * `undefined`: none does, so nobody knows which way leads on.
	 */
	async #columnsOf(
		project: string,
		status: string,
		signal: AbortSignal,
	): Promise<readonly (readonly string[])[] | undefined> {
		for (const board of await this.#projects.boardsOf(project, signal)) {
			const path = `board/${numberId(textAt(board, "id"))}/configuration`;
			const config = this.#core.good(await this.#core.read("agile", path, signal));
			const columns = (listAt(config, "columnConfig", "columns") ?? []).map((column) =>
				(listAt(column, "statuses") ?? []).map((one) => textAt(one, "id")),
			);
			if (placeOf(columns, status) >= 0) return columns;
		}
		return undefined;
	}
}

/** The column of a status, -1 for none. */
const placeOf = (columns: readonly (readonly string[])[], status: string) =>
	columns.findIndex((ids) => ids.includes(status));

/** The ways into the column furthest to the right that is before the finished one and right of `now`. */
function furthest(
	ways: readonly Way[],
	columns: readonly (readonly string[])[],
	now: string,
	goal: string,
): readonly Way[] {
	const from = placeOf(columns, now);
	const end = placeOf(columns, goal);
	const on = ways.filter(({ to }) => {
		const place = placeOf(columns, to.id);
		return to.stage !== "done" && place > from && (end < 0 || place < end);
	});
	const last = Math.max(...on.map(({ to }) => placeOf(columns, to.id)));
	return on.filter(({ to }) => placeOf(columns, to.id) === last);
}

/** `values` for a ticket that is there: what a list has already stays, and one value takes the place of the old one. */
function changeOf(values: Readonly<Record<string, unknown>>): { readonly fields?: object; readonly update?: object } {
	const all = Object.entries(values);
	const lists = all.flatMap(([id, value]) => (Array.isArray(value) ? [[id, value.map((add) => ({ add }))]] : []));
	const others = all.filter(([, value]) => !Array.isArray(value));
	return {
		...(others.length === 0 ? {} : { fields: Object.fromEntries(others) }),
		...(lists.length === 0 ? {} : { update: Object.fromEntries(lists) }),
	};
}
