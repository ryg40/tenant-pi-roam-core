// Pages of the list for servr's page: the same search, order and cut as servr's server makes (`artifactr_page` in
// `servr_server.py`). Computed on the server from typed `ListQuery` fields so each open transfers only the shown rows.

import {
	FILTER_REPO_MAX,
	FILTER_WORDS_MAX,
	type ListPageData,
	type ListQuery,
	PAGE_NUMBER_MAX,
	type PageList,
	type StoredPage,
	sameStoredPage,
} from "./own.ts";
import type { ListPage, ListView } from "./servr-ui/artifactr-ui.d.ts";

/** A list that was read. */
export type ReadList = Extract<PageList, { readonly kind: "read" }>;

/** How many rows a page has, as tiles and as rows. */
const SIZE = { gallery: 12, rows: 15 } as const;

/** Default unfiltered query for the live or archived list. */
export const defaultListQuery = (archived: boolean): ListQuery => ({
	list: archived ? "archived" : "live",
	gallery: false,
	grouped: false,
	column: "created",
	direction: "descending",
	words: "",
	hasRepo: false,
	repo: "",
	newOnly: false,
	page: 1,
});

/** Converts servr's parsed `ListView` into canonical `ListQuery` params, or `null` past the limits (no truncation). */
export function listQueryFromView(view: ListView, archived: boolean): ListQuery | null {
	if (view.words.length > FILTER_WORDS_MAX || (view.repo !== null && view.repo.length > FILTER_REPO_MAX)) return null;
	const page = Number.isSafeInteger(view.page) && view.page >= 1 ? Math.min(view.page, PAGE_NUMBER_MAX) : 1;
	return {
		list: archived ? "archived" : "live",
		gallery: !archived && view.gallery,
		grouped: view.grouped,
		column: view.grouped ? "created" : view.column,
		direction: view.grouped ? "descending" : view.direction,
		words: view.words,
		hasRepo: view.repo !== null,
		repo: view.repo ?? "",
		newOnly: !archived && view.newOnly,
		page,
	};
}

/** Wire-shaped page of `list` for typed `query`; `unopened` is read only when `newOnly` is set on the live list. */
export function listPageData(
	list: ReadList,
	seq: number,
	archiveSeq: number,
	query: ListQuery,
	unopened: readonly string[] | null,
): ListPageData {
	const archived = query.list === "archived";
	const chosen: StoredPage[] = [];
	const repos = new Map<string, number>();
	for (const page of list.pages) {
		if (page.archived !== archived) continue;
		chosen.push(page);
		repos.set(page.repo, (repos.get(page.repo) ?? 0) + 1);
	}
	const predicate = matching(query, archived ? null : unopened);
	const matched = predicate === null ? chosen : chosen.filter(predicate);
	const found = ordered(matched, query);
	const size = !archived && query.gallery ? SIZE.gallery : SIZE.rows;
	const pages = Math.max(1, Math.ceil(found.length / size));
	const page = Math.min(Math.max(1, query.page), pages);
	return {
		...listState(seq, archiveSeq),
		retention: list.retention,
		counts: countsOf(list),
		page,
		pages,
		total: found.length,
		repos: [...repos].map(([name, count]) => ({ name, count })),
		items: found.slice((page - 1) * size, page * size),
	};
}

/** Whether `a` and `b` have the same retention and identical archived rows in order, without allocating. */
export function sameArchive(a: ReadList, b: ReadList): boolean {
	if (a.retention !== b.retention) return false;
	let i = 0;
	let j = 0;
	for (;;) {
		while (i < a.pages.length && !a.pages[i]!.archived) i++;
		while (j < b.pages.length && !b.pages[j]!.archived) j++;
		if (i === a.pages.length || j === b.pages.length) return i === a.pages.length && j === b.pages.length;
		if (!sameStoredPage(a.pages[i]!, b.pages[j]!)) return false;
		i++;
		j++;
	}
}

/** What tells two lists apart: `archiveState` moves only when retention or an archived row changed. */
export function listState(seq: number, archiveSeq = seq): { readonly state: string; readonly archiveState: string } {
	return { state: String(seq), archiveState: String(archiveSeq) };
}

/** How many pages are live and archived. */
export function countsOf(list: ReadList): ListPage["counts"] {
	let archived = 0;
	for (const page of list.pages) if (page.archived) archived++;
	return { live: list.pages.length - archived, archived };
}

/** Whether a page has the repo, the words and the mark that are looked for. Returns `null` when nothing filters. */
function matching(query: ListQuery, unopened: readonly string[] | null): ((page: StoredPage) => boolean) | null {
	const repo = query.hasRepo ? query.repo : null;
	// As servr: with nothing unopened, "New only" hides no row.
	const only = query.newOnly && unopened !== null && unopened.length > 0 ? new Set(unopened) : undefined;
	if (query.words === "" && repo === null && only === undefined) return null;
	const all = query.words.toLowerCase().match(/repo:"[^"]*"|\S+/g) ?? [];
	const names = all
		.filter((word) => word.startsWith("repo:"))
		.map((word) => /^repo:"(.*)"$/.exec(word)?.[1] ?? word.slice(5));
	const words = all.filter((word) => !word.startsWith("repo:"));
	if (names.length === 0 && words.length === 0 && repo === null && only === undefined) return null;
	return (page) => {
		if (only?.has(page.slug) === false || (repo !== null && page.repo !== repo)) return false;
		if (names.length > 0 && !names.every((name) => name === page.repo.toLowerCase())) return false;
		if (words.length === 0) return true;
		const text = `${page.title} ${page.file} ${page.repo} ${page.type}`.toLowerCase();
		return words.every((word) => text.includes(word));
	};
}

/** `pages`, newest first, in the order that is asked for; single-pass sort with exact `artifactr_page` tie-breaking. */
function ordered(pages: readonly StoredPage[], query: ListQuery): readonly StoredPage[] {
	if (query.grouped) {
		// Those without a repo come last; within a repo, input order (newest first) stays stable.
		return pages.toSorted(
			(a, b) =>
				Number(a.repo === "") - Number(b.repo === "") ||
				compared(a.repo.toLowerCase(), b.repo.toLowerCase()) ||
				compared(a.repo, b.repo),
		);
	}
	const way = query.direction === "ascending" ? 1 : -1;
	if (query.column === "created") {
		return pages.toSorted(
			(a, b) => way * (Date.parse(a.created) - Date.parse(b.created) || compared(a.slug, b.slug)),
		);
	}
	const value = VALUES[query.column] ?? changedAt;
	return pages.toSorted(
		(a, b) => way * compared(value(a), value(b)) || changedAt(b) - changedAt(a) || compared(b.slug, a.slug),
	);
}

const changedAt = (page: StoredPage) => Date.parse(page.updated ?? page.created);

/** What each column is ordered by; every other name is the last change. */
const VALUES: Readonly<Record<string, (page: StoredPage) => string | number>> = {
	name: ({ title }) => title.toLowerCase(),
	type: ({ type }) => type,
	repo: ({ repo }) => repo.toLowerCase(),
	size: ({ size }) => size,
};

const compared = <Value extends string | number>(a: Value, b: Value) => (a < b ? -1 : a > b ? 1 : 0);
