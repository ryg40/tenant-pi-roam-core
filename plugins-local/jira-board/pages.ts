// The lists of Jira that come in pages, and its search.

import { Failure } from "./failure.ts";
import { type ApiKind, type JiraCore, numOrNull, rowsOf } from "./jira-core.ts";
import { at, listAt, textAt } from "./request.ts";

/** The rows that one page asks for. Jira can give fewer. */
const PAGE = 100;

/** The most pages: a list with more is not read, as a part of it would look like all of it. */
const PAGES_MAX = 50;

/** All rows of a list. `names`: how Cloud and Data Center call the rows. */
export async function allRows(
	core: JiraCore,
	api: ApiKind,
	path: string,
	names: readonly string[],
	signal: AbortSignal,
	query: Readonly<Record<string, string>> = {},
): Promise<readonly unknown[]> {
	const rows: unknown[] = [];
	for (let page = 0; page < PAGES_MAX; page += 1) {
		const place = { startAt: String(rows.length), maxResults: String(PAGE) };
		const value = core.good(await core.read(api, path, signal, { ...query, ...place }));
		const found = names.map((name) => listAt(value, name)).find((list) => list !== undefined);
		if (found === undefined) throw new Failure("unreadable", "Jira");
		rows.push(...found);
		const total = numOrNull(at(value, "total"));
		const isLast = at(value, "isLast") ?? at(value, "last") ?? (total === null ? true : undefined);
		if (found.length === 0 || isLast === true || (total !== null && rows.length >= total)) return rows;
	}
	throw new Failure("unreadable", "Jira");
}

/** One search. `from`: the `next` of the page before. */
export type Search = {
	readonly jql: string;
	readonly fields: readonly string[];
	readonly max: number;
	/** Properties of the tickets to give along; Data Center has them only at the ticket. */
	readonly properties?: readonly string[];
	readonly from?: string;
};

/** A page of tickets; `next` is `""` on the last one. */
export async function searchPage(
	core: JiraCore,
	{ jql, fields, max, properties, from }: Search,
	signal: AbortSignal,
): Promise<{ readonly rows: readonly unknown[]; readonly next: string }> {
	const body = { jql, fields, maxResults: max };
	if (core.isCloud) {
		const more = {
			...(properties === undefined ? {} : { properties }),
			...(from === undefined ? {} : { nextPageToken: from }),
		};
		const value = core.good(await core.read("rest", "search/jql", signal, {}, { ...body, ...more }));
		return { rows: rowsOf(value, "issues"), next: textAt(value, "nextPageToken") };
	}
	const startAt = Number(from ?? 0);
	const value = core.good(await core.read("rest", "search", signal, {}, { ...body, startAt }));
	const rows = rowsOf(value, "issues");
	const end = startAt + rows.length;
	return { rows, next: rows.length > 0 && end < (numOrNull(at(value, "total")) ?? 0) ? String(end) : "" };
}

/** `text` as a text in JQL. */
export const quoted = (text: string) => `"${text.replace(/[\\"]/g, "\\$&")}"`;
