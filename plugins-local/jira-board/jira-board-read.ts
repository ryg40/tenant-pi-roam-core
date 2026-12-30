// Reads Jira boards, board metadata (cached 10 minutes per board), ticket lists, and incremental changes.

import { Failure } from "./failure.ts";
import { homeOf } from "./home.ts";
import { numberId } from "./ids.ts";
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
	parseProjectStatuses,
	parseSprint,
	prioritiesOf,
	sameTicket,
	seedParentEpic,
	sortByKeys,
	ticketOf,
} from "./jira-board-parse.ts";
import { type JiraCore, numOrNull, personOf, rowsOf } from "./jira-core.ts";
import { boardJql, changedJql } from "./jql.ts";
import type { Board, BoardRef, Sprint } from "./own.ts";
import { allRows } from "./pages.ts";
import type { ProjectRead } from "./project-read.ts";
import { type Answer, at, listAt, textAt } from "./request.ts";
import type { BoardRead, TypeFields } from "./source.ts";

/** The answer to a read that a board can do without. `isSure`: Jira gave or refused it, so it is not asked again soon. */
type Optional<T> = { readonly value: T | undefined; readonly isSure: boolean };

const NO_TYPES: Optional<readonly TypeFields[]> = { value: undefined, isSure: true };

type CacheEntry = {
	readonly at: number;
	readonly meta: BoardMeta;
	/** Whether each optional read behind it is sure: if not, the next read of the board asks for the missing ones. */
	readonly isSure: boolean;
};

/** How long static board metadata stays cached in memory. */
const META_TTL_MS = 10 * 60_000;

/** Page size, ticket cap, page cap, and batch width when listing board tickets. */
const TICKETS_PAGE_SIZE = 100;
const TICKETS_MAX = 2_000;
const TICKETS_PAGES_MAX = 40;
const TICKETS_BATCH = 3;

/** Page cap when listing board epics. */
const EPICS_PAGES_MAX = 10;

/** Maximum changed tickets allowed before forcing a full board read. */
const CHANGES_LIMIT = 30;

/** Reads board lists, full boards, and incremental updates using a shared `JiraCore`. */
export class JiraBoardRead {
	readonly #core: JiraCore;
	readonly #projects: ProjectRead;
	readonly #doneDays: number;
	readonly #metaCache = new Map<string, CacheEntry>();

	constructor(core: JiraCore, projects: ProjectRead, scope: { readonly doneDays: number }) {
		this.#core = core;
		this.#projects = projects;
		this.#doneDays = scope.doneDays;
	}

	/** Lists the boards that the account sees and that belong to a project. */
	async boards(signal: AbortSignal): Promise<readonly BoardRef[]> {
		const rows = await allRows(this.#core, "agile", "board", ["values"], signal);
		const refs = await Promise.all(rows.map((row) => this.#boardRefOf(row, signal)));
		return refs.filter((ref) => ref !== undefined);
	}

	/** Reads one full board with its columns, active sprint, tickets, epics, and metadata. */
	async board(id: string, signal: AbortSignal): Promise<BoardRead> {
		const boardRaw = this.#core.good(await this.#core.read("agile", `board/${numberId(id)}`, signal));
		// Without a project no write from this board passes the gate, and no ticket can be made.
		const project = (await homeOf(this.#core, boardRaw, signal)) ?? { id: "", key: "", name: "" };
		const name = textAt(boardRaw, "name");
		const boardType = textAt(boardRaw, "type");
		const [meta, sprintInfo, boardEpics] = await Promise.all([
			this.#sureMetaOf(id, project.id, signal),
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
			project: { site: this.#core.site, ...project },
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
			meta = await this.#sureMetaOf(last.id, last.project.id, signal);
			if (this.#metaCache.get(last.id)?.isSure === true) return undefined;
		}
		const doneDays = last.doneDays ?? this.#doneDays;
		const path = issueEndpointOf(last.id, last.sprint?.id ?? null);
		const fields = cardFieldsOf(meta).join(",");
		const firstBase = boardJql(last.style, doneDays, meta.useUpdatedFallback);
		let answer = await this.#ticketPage(path, signal, {
			maxResults: String(TICKETS_PAGE_SIZE),
			fields,
			jql: changedJql(firstBase, since),
		});
		if (last.style === "flow" && !meta.useUpdatedFallback && answer.status === 400) {
			const fallbackBase = boardJql(last.style, doneDays, true);
			const retry = await this.#ticketPage(path, signal, {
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
			textAt(value, "nextPageToken") !== "" ||
			(total === null && isLast !== true && maxResults > 0 && issues.length >= maxResults)
		)
			return undefined;
		return this.#applyChanges(last, meta, issues, doneDays, path, signal);
	}

	/** Returns cached static board metadata, fetching it when missing or older than 10 minutes. */
	async metaOf(boardId: string, projectId: string, signal: AbortSignal): Promise<BoardMeta> {
		const cached = this.#metaCache.get(boardId);
		if (cached !== undefined && Date.now() - cached.at < META_TTL_MS) return cached.meta;
		return this.#readMeta(boardId, projectId, signal);
	}

	/** `metaOf` for a read of the board: it asks again for what failed. A write does not wait for that. */
	async #sureMetaOf(boardId: string, projectId: string, signal: AbortSignal): Promise<BoardMeta> {
		const isSure = this.#metaCache.get(boardId)?.isSure ?? false;
		return isSure ? this.metaOf(boardId, projectId, signal) : this.#readMeta(boardId, projectId, signal);
	}

	async #readMeta(boardId: string, projectId: string, signal: AbortSignal): Promise<BoardMeta> {
		const cached = this.#metaCache.get(boardId);
		// A board without a project: its columns show, and it makes nothing.
		const hasProject = projectId !== "";
		const [configRaw, siteFields, account, statusesRaw, typeFields] = await Promise.all([
			this.#core
				.read("agile", `board/${numberId(boardId)}/configuration`, signal)
				.then((answer) => this.#core.good(answer)),
			optional(this.#core.kept("field", signal), signal),
			optional(this.#core.kept("myself", signal), signal),
			hasProject ? this.#core.kept(`project/${numberId(projectId)}/statuses`, signal) : [],
			// What Jira does not tell of new tickets turns off the optional fields only.
			hasProject ? optional(this.#projects.types(projectId, signal), signal) : NO_TYPES,
		]);
		const { statusMap, types } = parseProjectStatuses(statusesRaw);
		const { columns, columnByStatus } = parseColumns(configRaw, statusMap);
		const discovered = discoverFields(siteFields.value, configRaw);
		const forNew = typeFields.value ?? [];
		const { priorities, priorityById } = prioritiesOf(forNew);
		const me = personOf(account.value, this.#core.isCloud);
		const createFields = new Set(forNew.flatMap(({ fields }) => fields.map((field) => field.id)));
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
		const isSure = siteFields.isSure && account.isSure && typeFields.isSure;
		this.#metaCache.set(boardId, { at: Date.now(), meta, isSure });
		return meta;
	}

	async #boardRefOf(row: unknown, signal: AbortSignal): Promise<BoardRef | undefined> {
		const home = await homeOf(this.#core, row, signal);
		if (home === undefined) return undefined;
		const id = textAt(row, "id");
		const boardType = textAt(row, "type");
		const style =
			boardType === "scrum" ? "sprints" : boardType === "simple" ? await this.#simpleStyle(id, signal) : "flow";
		return { id, name: textAt(row, "name"), project: { key: home.key, name: home.name }, style };
	}

	async #simpleStyle(id: string, signal: AbortSignal): Promise<"sprints" | "flow"> {
		const answer = await this.#core.read("agile", `board/${numberId(id)}/sprint`, signal, {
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
		const answer = await this.#core.read("agile", `board/${numberId(id)}/sprint`, signal, {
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
				const answer = await this.#core.read("agile", `board/${numberId(boardId)}/epic`, signal, {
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
		const queryFor = (useFallback: boolean): Record<string, string> => {
			const jql = boardJql(style, this.#doneDays, useFallback);
			return {
				maxResults: String(TICKETS_PAGE_SIZE),
				fields,
				...(jql === "" ? {} : { jql }),
			};
		};
		let firstAnswer = await this.#ticketPage(path, signal, queryFor(meta.useUpdatedFallback));
		if (style === "flow" && !meta.useUpdatedFallback && firstAnswer.status === 400) {
			const retry = await this.#ticketPage(path, signal, queryFor(true));
			if (retry.status >= 200 && retry.status < 300) {
				meta.useUpdatedFallback = true;
				firstAnswer = retry;
			}
		}
		const firstValue = this.#core.good(firstAnswer);
		const query = queryFor(meta.useUpdatedFallback);
		if (this.#core.isCloud) {
			const { rows, partial } = await this.#rowsByToken(path, firstValue, query, signal);
			return withoutDoubles(rows, partial);
		}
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
						const value = this.#core.good(await this.#ticketPage(path, signal, query, String(startAt)));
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
					this.#ticketPage(path, signal, query, String(startAt)).then((answer) =>
						rowsOf(this.#core.good(answer), "issues"),
					),
				),
			);
			for (const result of results) {
				if (result.status === "fulfilled") all.push(...result.value);
				else partial = true;
			}
		}
		return withoutDoubles(all, partial);
	}

	/** One page of tickets, the first one without `from`: the token of Cloud, or the place of the first row. */
	#ticketPage(
		path: string,
		signal: AbortSignal,
		query: Readonly<Record<string, string>>,
		from?: string,
	): Promise<Answer> {
		// Cloud ends the old calls on 30 January 2027 (CHANGE-3193). Data Center does not have the new ones.
		return this.#core.isCloud
			? this.#core.read("software", path, signal, from === undefined ? query : { ...query, nextPageToken: from })
			: this.#core.read("agile", path, signal, { ...query, startAt: from ?? "0" });
	}

	/**
	 * The rows of `first` and of all pages after it, from Cloud: only a page names the next one, and none gives a total. A
	 * page that fails is thrown, so the last board stays. `partial`: a limit left out rows or pages.
	 */
	async #rowsByToken(
		path: string,
		first: unknown,
		query: Readonly<Record<string, string>>,
		signal: AbortSignal,
	): Promise<{ readonly rows: readonly unknown[]; readonly partial: boolean }> {
		const rows = [...rowsOf(first, "issues")];
		const seen = new Set<string>();
		let token = textAt(first, "nextPageToken");
		for (let page = 1; token !== "" && page < TICKETS_PAGES_MAX && rows.length < TICKETS_MAX; page += 1) {
			if (seen.has(token)) throw new Failure("unreadable", "Jira");
			seen.add(token);
			const value = this.#core.good(await this.#ticketPage(path, signal, query, token));
			rows.push(...rowsOf(value, "issues"));
			token = textAt(value, "nextPageToken");
		}
		return { rows: rows.slice(0, TICKETS_MAX), partial: token !== "" || rows.length > TICKETS_MAX };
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
			if (orderKeys === undefined) return undefined;
			tickets = sortByKeys(tickets, orderKeys);
		}
		const epics = buildEpics(epicSeeds, tickets);
		return { ...last, tickets, epics };
	}

	/** The keys of the board in their order; `undefined`: a limit of Cloud cut the read, so there is no whole order. */
	async #fetchOrderKeys(
		path: string,
		baseJql: string,
		meta: BoardMeta,
		signal: AbortSignal,
	): Promise<readonly string[] | undefined> {
		const query: Record<string, string> = {
			maxResults: String(TICKETS_PAGE_SIZE),
			fields: meta.rankField ?? "status",
			...(baseJql === "" ? {} : { jql: baseJql }),
		};
		if (this.#core.isCloud) {
			const first = this.#core.good(await this.#ticketPage(path, signal, query));
			const { rows, partial } = await this.#rowsByToken(path, first, query, signal);
			return partial ? undefined : rows.map((row) => textAt(row, "key"));
		}
		const keys: string[] = [];
		for (let page = 0; page < TICKETS_PAGES_MAX && keys.length < TICKETS_MAX; page += 1) {
			const value = this.#core.good(await this.#ticketPage(path, signal, query, String(keys.length)));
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
}

/** What `read` answers, or that it failed. */
async function optional<T>(read: Promise<T>, signal: AbortSignal): Promise<Optional<T>> {
	try {
		return { value: await read, isSure: true };
	} catch (error) {
		return { value: undefined, isSure: isRefusal(error, signal) };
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
		? `board/${numberId(boardId)}/issue`
		: `board/${numberId(boardId)}/sprint/${numberId(sprintId)}/issue`;
}
