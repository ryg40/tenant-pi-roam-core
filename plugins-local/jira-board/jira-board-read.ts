// Reads Jira boards, board metadata (cached 10 minutes per board), ticket lists, and incremental changes.

import { Failure } from "./failure.ts";
import {
	type BoardMeta,
	buildEpics,
	cardFieldsOf,
	collectTicketsAndEpics,
	discoverFields,
	type EpicSeed,
	epicSeedFromRow,
	epicSeedsFromBoard,
	hueOf,
	isIssueEpic,
	parseColumns,
	parsePriorities,
	parseProjectStatuses,
	parseSprint,
	sameTicket,
	seedParentEpic,
	sortByKeys,
	ticketOf,
} from "./jira-board-parse.ts";
import { type JiraCore, numOrNull, personOf, rowsOf } from "./jira-core.ts";
import { boardJql, changedJql } from "./jql.ts";
import type { Board, BoardRef, Sprint, TicketType } from "./own.ts";
import { at, listAt, textAt } from "./request.ts";
import type { BoardRead } from "./source.ts";

/** The answer to a read that a board can do without. `isSure`: Jira gave or refused it, so it is not asked again soon. */
type Optional<T> = { readonly value: T; readonly isSure: boolean };

type CacheEntry = {
	readonly at: number;
	readonly meta: BoardMeta;
	/** Whether each optional read behind it is sure: if not, the next read of the board asks for the missing ones. */
	readonly isSure: boolean;
};

type SiteMetaCache = {
	readonly at: number;
	readonly fields: Optional<unknown>;
	readonly priorities: Optional<unknown>;
	readonly me: Optional<unknown>;
};

type ProjectMetaCache = {
	readonly at: number;
	readonly statusesRaw: unknown;
	readonly createFields: Optional<ReadonlySet<string>>;
};

/** How long static board metadata stays cached in memory. */
const META_TTL_MS = 10 * 60_000;

/** Page size and page cap when listing boards. */
const BOARDS_PAGE_SIZE = 50;
const BOARDS_PAGES_MAX = 10;

/** Page size, ticket cap, page cap, and batch width when listing board tickets. */
const TICKETS_PAGE_SIZE = 100;
const TICKETS_MAX = 2_000;
const TICKETS_PAGES_MAX = 40;
const TICKETS_BATCH = 3;

/** Page cap when listing board epics. */
const EPICS_PAGES_MAX = 10;

/** Page size and page cap when reading createmeta fields. */
const CREATEMETA_PAGE_SIZE = 100;
const CREATEMETA_PAGES_MAX = 10;

/** Maximum changed tickets allowed before forcing a full board read. */
const CHANGES_LIMIT = 30;

/** Reads board lists, full boards, and incremental updates using a shared `JiraCore`. */
export class JiraBoardRead {
	readonly #core: JiraCore;
	readonly #project: string | undefined;
	readonly #doneDays: number;
	readonly #metaCache = new Map<string, CacheEntry>();
	#siteCache: SiteMetaCache | undefined;
	readonly #projectCache = new Map<string, ProjectMetaCache>();

	constructor(core: JiraCore, scope: { readonly project: string | undefined; readonly doneDays: number }) {
		this.#core = core;
		this.#project = scope.project;
		this.#doneDays = scope.doneDays;
	}

	/** Lists boards visible to the account, filtered by `scope.project` when set. */
	async boards(signal: AbortSignal): Promise<readonly BoardRef[]> {
		const raw: unknown[] = [];
		for (let page = 0; page < BOARDS_PAGES_MAX; page += 1) {
			const query: Record<string, string> = {
				startAt: String(raw.length),
				maxResults: String(BOARDS_PAGE_SIZE),
				...(this.#project === undefined ? {} : { projectKeyOrId: this.#project }),
			};
			const value = this.#core.good(await this.#core.read("agile", "board", signal, query));
			const rows = rowsOf(value, "values");
			raw.push(...rows);
			const total = numOrNull(at(value, "total"));
			const isLast = at(value, "isLast");
			if (rows.length === 0 || isLast === true || (total !== null && raw.length >= total)) break;
			if (isLast === undefined && total === null) break;
		}
		const withProject = raw.filter((row) => textAt(row, "location", "projectKey") !== "");
		return Promise.all(withProject.map((row) => this.#boardRefOf(row, signal)));
	}

	/** Reads one full board with its columns, active sprint, tickets, epics, and metadata. */
	async board(id: string, signal: AbortSignal): Promise<BoardRead> {
		const boardRaw = this.#core.good(await this.#core.read("agile", `board/${encodeURIComponent(id)}`, signal));
		const projectKey = textAt(boardRaw, "location", "projectKey");
		const projectName = textAt(boardRaw, "location", "projectName") || projectKey;
		const name = textAt(boardRaw, "name");
		const boardType = textAt(boardRaw, "type");
		const [meta, sprintInfo, boardEpics] = await Promise.all([
			this.#sureMetaOf(id, projectKey, signal),
			this.#sprintState(id, boardType, signal),
			this.#fetchBoardEpics(id, signal),
		]);
		const { style, sprint } = sprintInfo;
		const { rows, partial } =
			style === "sprints" && sprint === null
				? { rows: [], partial: false }
				: await this.#fetchAllIssues(id, sprint?.id ?? null, style, meta, signal);
		const { tickets, epics } = collectTicketsAndEpics(rows, meta, this.#core.isCloud, boardEpics);
		const board: Board = {
			id,
			name,
			project: { key: projectKey, name: projectName },
			style,
			columns: [...meta.columns],
			tickets,
			epics,
			types: [...meta.types],
			priorities: [...meta.priorities],
			sprint,
			doneDays: style === "flow" ? this.#doneDays : null,
			can: meta.can,
			me: meta.me,
		};
		return { board, partial };
	}

	/** Returns an updated board when only a small set of tickets changed; otherwise `undefined`. */
	async changes(last: Board, since: number, signal: AbortSignal): Promise<Board | undefined> {
		const entry = this.#metaCache.get(last.id);
		if (entry === undefined || Date.now() - entry.at >= META_TTL_MS) return undefined;
		if (last.style === "sprints" && last.sprint === null) {
			const { sprint } = await this.#sprintState(last.id, "scrum", signal);
			return sprint === null ? last : undefined;
		}
		let meta = entry.meta;
		if (!entry.isSure) {
			meta = await this.#sureMetaOf(last.id, last.project.key, signal);
			if (this.#metaCache.get(last.id)?.isSure === true) return undefined;
		}
		const doneDays = last.doneDays ?? this.#doneDays;
		const path = issueEndpointOf(last.id, last.sprint?.id ?? null);
		const fields = cardFieldsOf(meta).join(",");
		const firstBase = boardJql(last.style, doneDays, meta.useUpdatedFallback);
		let answer = await this.#core.read("agile", path, signal, {
			startAt: "0",
			maxResults: String(TICKETS_PAGE_SIZE),
			fields,
			jql: changedJql(firstBase, since),
		});
		if (last.style === "flow" && !meta.useUpdatedFallback && answer.status === 400) {
			const fallbackBase = boardJql(last.style, doneDays, true);
			const retry = await this.#core.read("agile", path, signal, {
				startAt: "0",
				maxResults: String(TICKETS_PAGE_SIZE),
				fields,
				jql: changedJql(fallbackBase, since),
			});
			// Only latch the fallback when it succeeds, so a broken board filter does not stick to `updated`.
			if (retry.status >= 200 && retry.status < 300) {
				meta.useUpdatedFallback = true;
				answer = retry;
			}
		}
		const value = this.#core.good(answer);
		const issues = rowsOf(value, "issues");
		const total = numOrNull(at(value, "total"));
		const maxResults = numOrNull(at(value, "maxResults")) ?? TICKETS_PAGE_SIZE;
		const isLast = at(value, "isLast");
		if (
			issues.length >= TICKETS_PAGE_SIZE ||
			(total !== null && total > issues.length) ||
			isLast === false ||
			(total === null && isLast !== true && maxResults > 0 && issues.length >= maxResults)
		)
			return undefined;
		return this.#applyChanges(last, meta, issues, doneDays, path, signal);
	}

	/** Returns cached static board metadata, fetching it when missing or older than 10 minutes. */
	async metaOf(boardId: string, projectKey: string, signal: AbortSignal): Promise<BoardMeta> {
		const cached = this.#metaCache.get(boardId);
		if (cached !== undefined && Date.now() - cached.at < META_TTL_MS) return cached.meta;
		return this.#readMeta(boardId, projectKey, signal);
	}

	/** `metaOf` for a read of the board: it asks again for what failed. A write does not wait for that. */
	async #sureMetaOf(boardId: string, projectKey: string, signal: AbortSignal): Promise<BoardMeta> {
		const isSure = this.#metaCache.get(boardId)?.isSure ?? false;
		return isSure ? this.metaOf(boardId, projectKey, signal) : this.#readMeta(boardId, projectKey, signal);
	}

	async #readMeta(boardId: string, projectKey: string, signal: AbortSignal): Promise<BoardMeta> {
		const cached = this.#metaCache.get(boardId);
		const [configRaw, siteMeta, projectMeta] = await Promise.all([
			this.#core
				.read("agile", `board/${encodeURIComponent(boardId)}/configuration`, signal)
				.then((answer) => this.#core.good(answer)),
			this.#siteMetaOf(signal),
			this.#projectMetaOf(projectKey, signal),
		]);
		const { statusMap, types } = parseProjectStatuses(projectMeta.statusesRaw);
		const { columns, columnByStatus } = parseColumns(configRaw, statusMap);
		const discovered = discoverFields(siteMeta.fields.value, configRaw);
		const { priorities, priorityById } = parsePriorities(siteMeta.priorities.value);
		const me = personOf(siteMeta.me.value, this.#core.isCloud);
		const createFields = projectMeta.createFields.value;
		const can: Board["can"] = {
			rank: discovered.rankFieldId !== undefined,
			priority: createFields.has("priority"),
			points: discovered.pointsField !== undefined && createFields.has(discovered.pointsField),
		};
		const meta: BoardMeta = {
			columns,
			columnByStatus,
			statusMap,
			types,
			priorities,
			priorityById,
			can,
			me,
			...discovered,
			useUpdatedFallback: cached?.meta.useUpdatedFallback ?? false,
		};
		const optional = [siteMeta.fields, siteMeta.priorities, siteMeta.me, projectMeta.createFields];
		this.#metaCache.set(boardId, { at: Date.now(), meta, isSure: optional.every((one) => one.isSure) });
		return meta;
	}

	async #siteMetaOf(signal: AbortSignal): Promise<SiteMetaCache> {
		const last = this.#siteCache;
		const kept = last !== undefined && Date.now() - last.at < META_TTL_MS ? last : undefined;
		const [fields, priorities, me] = await Promise.all([
			kept?.fields.isSure ? kept.fields : this.#readOptional("field", signal),
			kept?.priorities.isSure ? kept.priorities : this.#readPriorities(signal),
			kept?.me.isSure ? kept.me : this.#readOptional("myself", signal),
		]);
		const entry: SiteMetaCache = { at: kept?.at ?? Date.now(), fields, priorities, me };
		this.#siteCache = entry;
		return entry;
	}

	async #projectMetaOf(projectKey: string, signal: AbortSignal): Promise<ProjectMetaCache> {
		const cached = this.#projectCache.get(projectKey);
		if (cached?.createFields.isSure && Date.now() - cached.at < META_TTL_MS) return cached;
		const statusesRaw = this.#core.good(
			await this.#core.read("rest", `project/${encodeURIComponent(projectKey)}/statuses`, signal),
		);
		const { types } = parseProjectStatuses(statusesRaw);
		const createFields = await this.#readCreateMeta(projectKey, types.slice(0, 2), signal);
		const entry: ProjectMetaCache = { at: Date.now(), statusesRaw, createFields };
		this.#projectCache.set(projectKey, entry);
		return entry;
	}

	async #readPriorities(signal: AbortSignal): Promise<Optional<unknown>> {
		if (!this.#core.isCloud) return this.#readOptional("priority", signal);
		const found = await this.#readOptional("priority/search", signal);
		// Cloud `priority/search` can require `manage:jira-configuration`; `/priority` still works for read tokens.
		return found.value === undefined && found.isSure ? this.#readOptional("priority", signal) : found;
	}

	async #boardRefOf(row: unknown, signal: AbortSignal): Promise<BoardRef> {
		const id = textAt(row, "id");
		const name = textAt(row, "name");
		const projectKey = textAt(row, "location", "projectKey");
		const projectName = textAt(row, "location", "projectName") || projectKey;
		const boardType = textAt(row, "type");
		const style =
			boardType === "scrum" ? "sprints" : boardType === "simple" ? await this.#simpleStyle(id, signal) : "flow";
		return { id, name, project: { key: projectKey, name: projectName }, style };
	}

	async #simpleStyle(id: string, signal: AbortSignal): Promise<"sprints" | "flow"> {
		const answer = await this.#core.read("agile", `board/${encodeURIComponent(id)}/sprint`, signal, {
			state: "active",
			maxResults: "1",
		});
		if (answer.status === 200) return "sprints";
		// Without the right to see its sprints (403, 404) the board stays in the list: one board must not hide the others.
		if (answer.status === 400 || answer.status === 403 || answer.status === 404) return "flow";
		this.#core.good(answer);
		return "flow";
	}

	async #sprintState(
		id: string,
		boardType: string,
		signal: AbortSignal,
	): Promise<{ readonly style: "sprints" | "flow"; readonly sprint: Sprint | null }> {
		if (boardType !== "scrum" && boardType !== "simple") return { style: "flow", sprint: null };
		const answer = await this.#core.read("agile", `board/${encodeURIComponent(id)}/sprint`, signal, {
			state: "active",
			maxResults: "1",
		});
		if (boardType === "simple" && answer.status === 400) return { style: "flow", sprint: null };
		const value = this.#core.good(answer);
		const first = listAt(value, "values")?.[0];
		return { style: "sprints", sprint: first === undefined ? null : parseSprint(first) };
	}

	async #fetchBoardEpics(boardId: string, signal: AbortSignal): Promise<Map<string, EpicSeed>> {
		const seeds = new Map<string, EpicSeed>();
		let startAt = 0;
		for (let page = 0; page < EPICS_PAGES_MAX; page += 1) {
			try {
				const answer = await this.#core.read("agile", `board/${encodeURIComponent(boardId)}/epic`, signal, {
					startAt: String(startAt),
					maxResults: "50",
				});
				if (answer.status === 400 || answer.status === 404) return seeds;
				const value = this.#core.good(answer);
				const rows = listAt(value, "values") ?? [];
				for (const row of rows) {
					const key = textAt(row, "key");
					if (key === "") continue;
					seeds.set(key, {
						key,
						name: textAt(row, "summary") || textAt(row, "name") || key,
						hue: hueOf(textAt(row, "color", "key")),
						stage: at(row, "done") === true ? "done" : "doing",
					});
				}
				const total = numOrNull(at(value, "total"));
				const isLast = at(value, "isLast");
				startAt += rows.length;
				if (rows.length === 0 || isLast === true || (total !== null && startAt >= total)) break;
				if (isLast === undefined && total === null) break;
			} catch (error) {
				if (error instanceof Failure && error.why === "busy") throw error;
				return seeds;
			}
		}
		return seeds;
	}

	async #fetchAllIssues(
		boardId: string,
		sprintId: string | null,
		style: "sprints" | "flow",
		meta: BoardMeta,
		signal: AbortSignal,
	): Promise<{ readonly rows: unknown[]; readonly partial: boolean }> {
		const path = issueEndpointOf(boardId, sprintId);
		const fields = cardFieldsOf(meta).join(",");
		const queryFor = (startAt: number, useFallback: boolean): Record<string, string> => {
			const jql = boardJql(style, this.#doneDays, useFallback);
			return {
				startAt: String(startAt),
				maxResults: String(TICKETS_PAGE_SIZE),
				fields,
				...(jql === "" ? {} : { jql }),
			};
		};
		let firstAnswer = await this.#core.read("agile", path, signal, queryFor(0, meta.useUpdatedFallback));
		if (style === "flow" && !meta.useUpdatedFallback && firstAnswer.status === 400) {
			const retry = await this.#core.read("agile", path, signal, queryFor(0, true));
			if (retry.status >= 200 && retry.status < 300) {
				meta.useUpdatedFallback = true;
				firstAnswer = retry;
			}
		}
		const firstValue = this.#core.good(firstAnswer);
		const firstRows = rowsOf(firstValue, "issues");
		const all = [...firstRows];
		const total = numOrNull(at(firstValue, "total"));
		const isLast = at(firstValue, "isLast");
		if (total === null) {
			let partial = false;
			if (isLast === false && firstRows.length > 0) {
				let startAt = firstRows.length;
				let done = false;
				for (let page = 1; page < TICKETS_PAGES_MAX && all.length < TICKETS_MAX; page += 1) {
					try {
						const value = this.#core.good(
							await this.#core.read("agile", path, signal, queryFor(startAt, meta.useUpdatedFallback)),
						);
						const pageRows = rowsOf(value, "issues");
						all.push(...pageRows);
						startAt += pageRows.length;
						if (pageRows.length === 0 || at(value, "isLast") === true) {
							done = true;
							break;
						}
					} catch {
						partial = true;
						done = true;
						break;
					}
				}
				if (!done) partial = true;
			}
			return withoutDoubles(all, partial);
		}
		const step = firstRows.length > 0 ? firstRows.length : TICKETS_PAGE_SIZE;
		const limit = Math.min(total, TICKETS_MAX);
		const offsets: number[] = [];
		for (
			let start = firstRows.length, page = 1;
			start < limit && page < TICKETS_PAGES_MAX;
			start += step, page += 1
		) {
			offsets.push(start);
		}
		const lastPlanned = firstRows.length + offsets.length * step;
		let partial = lastPlanned < total;
		for (let i = 0; i < offsets.length; i += TICKETS_BATCH) {
			const chunk = offsets.slice(i, i + TICKETS_BATCH);
			const results = await Promise.allSettled(
				chunk.map((startAt) =>
					this.#core
						.read("agile", path, signal, queryFor(startAt, meta.useUpdatedFallback))
						.then((answer) => rowsOf(this.#core.good(answer), "issues")),
				),
			);
			for (const result of results) {
				if (result.status === "fulfilled") all.push(...result.value);
				else partial = true;
			}
		}
		return withoutDoubles(all, partial);
	}

	async #applyChanges(
		last: Board,
		meta: BoardMeta,
		issues: readonly unknown[],
		doneDays: number,
		path: string,
		signal: AbortSignal,
	): Promise<Board | undefined> {
		const prevByKey = new Map(last.tickets.map((ticket) => [ticket.key, ticket]));
		const nextByKey = new Map(prevByKey);
		const epicSeeds = epicSeedsFromBoard(last.epics);
		let changedCount = 0;
		let orderMayChange = false;
		for (const row of issues) {
			const fields = at(row, "fields");
			const key = textAt(row, "key");
			if (key === "") continue;
			if (isIssueEpic(fields)) {
				epicSeeds.set(key, epicSeedFromRow(key, fields, meta));
				continue;
			}
			if (at(fields, "issuetype", "subtask") === true) continue;
			const parsed = ticketOf(row, meta, this.#core.isCloud);
			if (parsed === undefined) {
				if (nextByKey.delete(key)) changedCount += 1;
				continue;
			}
			seedParentEpic(epicSeeds, parsed.epic, at(fields, "parent"));
			const prev = prevByKey.get(key);
			if (prev === undefined) {
				nextByKey.set(key, parsed);
				changedCount += 1;
				orderMayChange = true;
			} else if (!sameTicket(prev, parsed)) {
				nextByKey.set(key, parsed);
				changedCount += 1;
				orderMayChange = true;
			}
		}
		if (changedCount === 0) return last;
		if (changedCount > CHANGES_LIMIT) return undefined;
		let tickets = [...nextByKey.values()];
		if (orderMayChange) {
			const baseJql = boardJql(last.style, doneDays, meta.useUpdatedFallback);
			const orderKeys = await this.#fetchOrderKeys(path, baseJql, meta, signal);
			tickets = sortByKeys(tickets, orderKeys);
		}
		const epics = buildEpics(epicSeeds, tickets);
		return { ...last, tickets, epics };
	}

	async #fetchOrderKeys(
		path: string,
		baseJql: string,
		meta: BoardMeta,
		signal: AbortSignal,
	): Promise<readonly string[]> {
		const keys: string[] = [];
		const fields = meta.rankField ?? "status";
		for (let page = 0; page < TICKETS_PAGES_MAX && keys.length < TICKETS_MAX; page += 1) {
			const query: Record<string, string> = {
				startAt: String(keys.length),
				maxResults: String(TICKETS_PAGE_SIZE),
				fields,
				...(baseJql === "" ? {} : { jql: baseJql }),
			};
			const value = this.#core.good(await this.#core.read("agile", path, signal, query));
			const rows = rowsOf(value, "issues");
			for (const row of rows) {
				const key = textAt(row, "key");
				if (key !== "") keys.push(key);
			}
			const total = numOrNull(at(value, "total"));
			const isLast = at(value, "isLast");
			if (rows.length === 0 || isLast === true || (total !== null && keys.length >= total)) break;
			if (isLast === undefined && total === null) break;
		}
		return keys;
	}

	async #readOptional(path: string, signal: AbortSignal): Promise<Optional<unknown>> {
		try {
			return { value: this.#core.good(await this.#core.read("rest", path, signal)), isSure: true };
		} catch (error) {
			return { value: undefined, isSure: isRefusal(error, signal) };
		}
	}

	/** The fields of the create screens. What Jira does not tell turns off the optional fields only. */
	async #readCreateMeta(
		projectKey: string,
		types: readonly TicketType[],
		signal: AbortSignal,
	): Promise<Optional<ReadonlySet<string>>> {
		const found = new Set<string>();
		let isSure = true;
		let needsLegacy = false;
		await Promise.all(
			types.map(async (type) => {
				const path = `issue/createmeta/${encodeURIComponent(projectKey)}/issuetypes/${encodeURIComponent(type.id)}`;
				let startAt = 0;
				for (let page = 0; page < CREATEMETA_PAGES_MAX; page += 1) {
					try {
						const answer = await this.#core.read("rest", path, signal, {
							startAt: String(startAt),
							maxResults: String(CREATEMETA_PAGE_SIZE),
						});
						if (page === 0 && !this.#core.isCloud && answer.status === 404) {
							needsLegacy = true;
							return;
						}
						const value = this.#core.good(answer);
						const fields = listAt(value, "fields") ?? listAt(value, "values") ?? [];
						for (const field of fields) {
							const id = textAt(field, "fieldId") || textAt(field, "key");
							if (id !== "") found.add(id);
						}
						const total = numOrNull(at(value, "total"));
						const isLast = at(value, "isLast");
						startAt += fields.length;
						if (fields.length === 0 || isLast === true || (total !== null && startAt >= total)) break;
						if (isLast === undefined && total === null) break;
					} catch (error) {
						if (!isRefusal(error, signal)) isSure = false;
						break;
					}
				}
			}),
		);
		if (needsLegacy && types.length > 0) {
			try {
				await this.#readLegacyCreateMeta(projectKey, types, found, signal);
			} catch (error) {
				if (!isRefusal(error, signal)) isSure = false;
			}
		}
		return { value: found, isSure };
	}

	async #readLegacyCreateMeta(
		projectKey: string,
		types: readonly TicketType[],
		found: Set<string>,
		signal: AbortSignal,
	): Promise<void> {
		const value = this.#core.good(
			await this.#core.read("rest", "issue/createmeta", signal, {
				projectKeys: projectKey,
				issuetypeIds: types.map((type) => type.id).join(","),
				expand: "projects.issuetypes.fields",
			}),
		);
		for (const project of listAt(value, "projects") ?? []) {
			for (const issueType of listAt(project, "issuetypes") ?? []) {
				const fields = at(issueType, "fields");
				if (typeof fields !== "object" || fields === null) continue;
				for (const id of Object.keys(fields)) found.add(id);
			}
		}
	}
}

/**
 * Whether Jira itself refused an optional read. An end of `signal` is thrown on, as nothing is known then, and a limit of
 * Jira too: the desk keeps the wait that it names.
 */
function isRefusal(error: unknown, signal: AbortSignal): boolean {
	if (signal.aborted || !(error instanceof Failure) || error.why === "busy") throw error;
	return error.why === "rights" || error.why === "gone" || error.why === "refused";
}

/** `rows` with each ticket one time. A rank that changes during a paged read brings one two times and hides another. */
function withoutDoubles(rows: readonly unknown[], partial: boolean): { rows: unknown[]; partial: boolean } {
	const byKey = new Map(rows.map((row) => [textAt(row, "key"), row]));
	return { rows: [...byKey.values()], partial: partial || byKey.size < rows.length };
}

function issueEndpointOf(boardId: string, sprintId: string | null): string {
	return sprintId === null
		? `board/${encodeURIComponent(boardId)}/issue`
		: `board/${encodeURIComponent(boardId)}/sprint/${encodeURIComponent(sprintId)}/issue`;
}
