// Pages of the list for servr's page: the same search, order and cut as servr's server makes (`artifactr_page` in
// `servr_server.py`). They are made here from the whole list, which the Pi's page holds, so a press shows at once.

import type { PageList, StoredPage } from "./own.ts";
import type { ListPage } from "./servr-ui/artifactr-ui.d.ts";

/** A list that was read. */
export type ReadList = Extract<PageList, { readonly kind: "read" }>;

/** How many rows a page has, as tiles and as rows. */
const SIZE = { gallery: 12, rows: 15 } as const;

/** The page of `list` that `query` asks for; `unopened`: the slugs with the mark "NEW", as far as they are known. */
export function listPage(
	list: ReadList,
	seq: number,
	archiveSeq: number,
	archived: boolean,
	query: string,
	unopened: readonly string[] | null,
): ListPage {
	const params = new URLSearchParams(query);
	const chosen: StoredPage[] = [];
	const repos = new Map<string, number>();
	for (const page of list.pages) {
		if (page.archived !== archived) continue;
		chosen.push(page);
		repos.set(page.repo, (repos.get(page.repo) ?? 0) + 1);
	}
	const predicate = matching(params, archived ? null : unopened);
	const matched = predicate === null ? chosen : chosen.filter(predicate);
	const found = ordered(matched, params, archived);
	const size = !archived && params.get("view") === "gallery" ? SIZE.gallery : SIZE.rows;
	const pages = Math.max(1, Math.ceil(found.length / size));
	const asked = params.get("page") ?? "1";
	const page = Math.min(/^[1-9]\d{0,8}$/.test(asked) ? Number(asked) : 1, pages);
	return {
		...listState(seq, archiveSeq),
		retention: list.retention,
		counts: countsOf(list),
		page,
		pages,
		total: found.length,
		repos: [...repos].map(([name, count]) => ({ name, count })),
		items: found.slice((page - 1) * size, page * size),
		next: null,
	};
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
function matching(params: URLSearchParams, unopened: readonly string[] | null): ((page: StoredPage) => boolean) | null {
	const rawFilter = params.get("filter") ?? "";
	const repo = params.get("repo");
	// As servr: with nothing unopened, "New only" hides no row.
	const only = params.get("new") === "1" && unopened !== null && unopened.length > 0 ? new Set(unopened) : undefined;
	if (rawFilter === "" && repo === null && only === undefined) return null;
	const all = rawFilter.toLowerCase().match(/repo:"[^"]*"|\S+/g) ?? [];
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
function ordered(pages: readonly StoredPage[], params: URLSearchParams, archived: boolean): readonly StoredPage[] {
	if (params.get("group") === "repo") {
		// Those without a repo come last; within a repo, input order (newest first) stays stable.
		return pages.toSorted(
			(a, b) =>
				Number(a.repo === "") - Number(b.repo === "") ||
				compared(a.repo.toLowerCase(), b.repo.toLowerCase()) ||
				compared(a.repo, b.repo),
		);
	}
	const column = params.get("sort") ?? (archived ? "created" : "updated");
	const way = params.get("dir") === "asc" ? 1 : -1;
	if (column === "created") {
		return pages.toSorted(
			(a, b) => way * (Date.parse(a.created) - Date.parse(b.created) || compared(a.slug, b.slug)),
		);
	}
	const value = VALUES[column] ?? changedAt;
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
