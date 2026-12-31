// What an owner's page reads: the stored pages of artifactr and the Walkr sessions that wait, or why they can't be read.

import {
	arr,
	bool,
	EpochMs,
	int,
	lit,
	method,
	nullable,
	obj,
	oneOf,
	opt,
	type ParamsOf,
	Server,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { artifactsPlugin } from "./plugin.ts";

/** artifactr's slug rule, without the old slugs that start with `-` and read as an option. */
export const SLUG_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9_-]{31}$/;

/** The slug of a stored page. */
export const Slug = str({ pattern: SLUG_PATTERN.source });

/** Safe thumbnail key segment: non-empty, never `.` or `..`, and safe in a URL path segment. */
export const THUMB_KEY_PATTERN = /^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,127}$/;

/** The key of a stored page's thumbnail. */
export const ThumbKey = str({ pattern: THUMB_KEY_PATTERN.source });

/** Allowed sort columns and direction matching servr's `list.ts`. */
export const SortColumn = oneOf("created", "name", "type", "repo", "updated", "size");
export type SortColumn = Static<typeof SortColumn>;
export const SortDirection = oneOf("ascending", "descending");
export type SortDirection = Static<typeof SortDirection>;

/** Filter limits enforced on the search box (`maxlength`), repo names (`TEXT_MAX`), and single-entry route slugs. */
export const FILTER_WORDS_MAX = 500;
export const FILTER_REPO_MAX = 200;
export const ENTRY_SLUG_MAX = 200;
export const PAGE_NUMBER_MAX = 1_000_000;

/** Why a program or a store gave no answer; each has its words in `messages.ts`. */
export const Why = oneOf(
	"config",
	"no-program",
	"no-servr",
	"timeout",
	"connection",
	"refused",
	"unreadable",
	"gone",
	"changed",
	"interrupted",
	"too-large",
	"busy",
);

/** Why a program or a store gave no answer. */
export type Why = Static<typeof Why>;

/** A failed read: why, and the program's own last words or `""`. */
export const Failure = obj({ why: Why, detail: str() });

/** A failed read. */
export type Failure = Static<typeof Failure>;

/** One stored page, with the names and values of servr (`ArtifactrItem` of its `openapi.json`), which servr's page reads. */
export const StoredPage = obj({
	/** As the store has it: only what `Slug` takes can be opened. */
	slug: str(),
	title: str(),
	file: str(),
	/** `""`: none. */
	repo: str(),
	type: oneOf("HTML", "Markdown", "Other"),
	/** Each time is a UTC time as text. */
	created: str(),
	updated: nullable(str()),
	/** The content, and the last move to the archive or back: a change names both, and the store refuses it for others. */
	version: str(),
	moveId: str(),
	revision: int(),
	size: int(),
	archived: bool(),
	archivedAt: opt(str()),
	titleFrom: opt(str()),
	/** A time, or `never`. */
	expires: opt(str()),
	/** The key of its picture; `null`: it has none. */
	thumbnail: nullable(str()),
});

/** One stored page. */
export type StoredPage = Static<typeof StoredPage>;

/** Whether two stored pages hold identical fields, without serializing. */
export function sameStoredPage(a: StoredPage, b: StoredPage): boolean {
	if (a === b) return true;
	return (
		a.slug === b.slug &&
		a.title === b.title &&
		a.file === b.file &&
		a.repo === b.repo &&
		a.type === b.type &&
		a.created === b.created &&
		a.updated === b.updated &&
		a.version === b.version &&
		a.moveId === b.moveId &&
		a.revision === b.revision &&
		a.size === b.size &&
		a.archived === b.archived &&
		a.archivedAt === b.archivedAt &&
		a.titleFrom === b.titleFrom &&
		a.expires === b.expires &&
		a.thumbnail === b.thumbnail
	);
}

/** Whether two unopened slug arrays hold the same slugs in the same order. */
export function sameSlugs(a: readonly string[] | null, b: readonly string[] | null): boolean {
	if (a === b) return true;
	if (a === null || b === null || a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
	return true;
}

/**
 * The stored pages, newest first. `nth` counts the lists that differ. `failure`: the last read failed, and `pages` are
 * those of the read before it.
 */
export const PageList = union([
	obj({ kind: lit("reading") }),
	obj({ kind: lit("failed"), failure: Failure }),
	obj({
		kind: lit("read"),
		nth: int(),
		pages: arr(StoredPage),
		/** servr's words for how long a page stays. */
		retention: str(),
		failure: nullable(Failure),
	}),
]);

/** The stored pages. */
export type PageList = Static<typeof PageList>;

/** One Walkr session that waits for the owner. */
export const WalkrSession = obj({
	id: str(),
	mode: oneOf("compare", "feedback"),
	title: str(),
	repo: nullable(str()),
	created: nullable(EpochMs),
	/** The computer that holds it, as artifactr's configuration names it; `null`: this Pi's machine. */
	host: nullable(str()),
	/** The address of servr's Walkr page on that computer: a loopback one, so it opens only there. */
	address: str(),
});

/** One Walkr session that waits for the owner. */
export type WalkrSession = Static<typeof WalkrSession>;

/** The waiting Walkr sessions, newest first. `failure`: the last read failed, and `sessions` are those of `at`. */
export const SessionList = union([
	obj({ kind: lit("reading") }),
	obj({ kind: lit("failed"), failure: Failure }),
	obj({ kind: lit("read"), sessions: arr(WalkrSession), at: EpochMs, failure: nullable(Failure) }),
]);

/** The waiting Walkr sessions. */
export type SessionList = Static<typeof SessionList>;

/** What the owner does with one or more pages. `delete` takes archived pages only. */
export const ChangeAction = oneOf("archive", "restore", "delete", "seen");

/** One write action. */
export type ChangeAction = Static<typeof ChangeAction>;

/** One target of a change, checked against its version and move id on the store. */
export const ChangeTarget = obj({ slug: Slug, version: str(), moveId: str() });

/** One target of a change. */
export type ChangeTarget = Static<typeof ChangeTarget>;

/** The most targets in one wire call: keeps the command argument well below remote shell limits. */
export const CHANGES_MAX = 50;

/** A batch of identical changes applied in one store call. */
export const Changes = obj({ action: ChangeAction, items: arr(ChangeTarget, { min: 1, max: CHANGES_MAX }) });

/** A batch of identical changes. */
export type Changes = Static<typeof Changes>;

/** The store's answer for one target of a batch. `moveId`: the move that it made; `code`: why nothing changed. */
export const ChangeOutcome = union([
	obj({ kind: lit("done"), moveId: opt(str()) }),
	obj({ kind: lit("refused"), code: str() }),
]);

/** The store's answer for one target. */
export type ChangeOutcome = Static<typeof ChangeOutcome>;

/** The store's answer to a batch. `outcomes` matches the request's order; `nth` is the list number after it. */
export const ChangesResult = obj({ outcomes: arr(ChangeOutcome), nth: int() });

/** The store's answer to a batch. */
export type ChangesResult = Static<typeof ChangesResult>;

/** The live and archived page counts. */
export const PageCounts = obj({ live: int(), archived: int() });

/** One repo filter entry with its page count. */
export const RepoCount = obj({ name: str(), count: int() });

/** One page of the list, matching servr's `ArtifactrPage` (minus its constant `next: null`). */
export const ListPageData = obj({
	state: str(),
	archiveState: str(),
	retention: str(),
	counts: PageCounts,
	page: int(),
	pages: int(),
	total: int(),
	repos: arr(RepoCount),
	items: arr(StoredPage),
});

/** One page of the list. */
export type ListPageData = Static<typeof ListPageData>;

/** Summary of the store without the full page array, for status, counts, and change detection. */
export const PageSummary = union([
	obj({ kind: lit("reading") }),
	obj({ kind: lit("failed"), failure: Failure }),
	obj({
		kind: lit("read"),
		nth: int(),
		archiveNth: int(),
		retention: str(),
		counts: PageCounts,
		failure: nullable(Failure),
	}),
]);

/** Summary of the store. */
export type PageSummary = Static<typeof PageSummary>;

/** One server-cut list view, pushed when the held query's list changes. */
export const PagedList = union([
	obj({ kind: lit("reading") }),
	obj({ kind: lit("failed"), failure: Failure }),
	obj({
		kind: lit("read"),
		nth: int(),
		archiveNth: int(),
		failure: nullable(Failure),
		page: ListPageData,
	}),
]);

/** One server-cut list view. */
export type PagedList = Static<typeof PagedList>;

/** One stored page entry, pushed for single-page and split-page viewers without the rest of the store. */
export const EntryState = union([
	obj({ kind: lit("reading") }),
	obj({ kind: lit("failed"), failure: Failure }),
	obj({
		kind: lit("read"),
		nth: int(),
		page: nullable(StoredPage),
		failure: nullable(Failure),
	}),
]);

/** One stored page entry. */
export type EntryState = Static<typeof EntryState>;

/** The most pictures batched in one store program call. */
export const PICTURES_MAX = 15;

/** Why the page asks the server to check freshness: open (2 s), periodic poll (15 s), or reconnect (always). */
export const SyncWhen = oneOf("open", "poll", "reconnect");
export type SyncWhen = Static<typeof SyncWhen>;

/** The most slugs one snapshot lookup (`entries`) resolves per call. */
export const ENTRIES_MAX = 200;

/** Bulk lookup of current rows by slug, optionally pinned to one page and marks revision. */
export const EntriesQuery = obj({
	slugs: arr(Slug, { min: 1, max: ENTRIES_MAX }),
	newOnly: bool(),
	expectedNth: nullable(int()),
	expectedMarksNth: nullable(int()),
});
export type EntriesQuery = Static<typeof EntriesQuery>;

/** Answer to `entries`: matched rows at `(nth, marksNth)`, `changed` if either moved, or `unavailable`. */
export const EntriesResult = union([
	obj({ kind: lit("ok"), nth: int(), marksNth: int(), items: arr(StoredPage) }),
	obj({ kind: lit("changed") }),
	obj({ kind: lit("unavailable") }),
]);
export type EntriesResult = Static<typeof EntriesResult>;

/** One path-scoped thumbnail URL with its remaining lifetime in milliseconds. */
export const PictureAddress = obj({ url: str(), ttlMs: int() });
export type PictureAddress = Static<typeof PictureAddress>;

/** Batch request for path-scoped signed thumbnail URLs (`fresh: true` bypasses server token reuse on retry). */
export const PicturesQuery = obj({
	items: arr(obj({ slug: Slug, key: ThumbKey }), { min: 1, max: PICTURES_MAX }),
	fresh: opt(bool()),
});
export type PicturesQuery = Static<typeof PicturesQuery>;

/** The result of a forced store refresh: status, page and marks revisions, unopened slugs, and any failure. */
export const RefreshResult = obj({
	ok: bool(),
	nth: int(),
	marksNth: int(),
	unopened: nullable(arr(str())),
	failure: nullable(Failure),
});
export type RefreshResult = Static<typeof RefreshResult>;

/** An opened page: an address for one load of the sandboxed frame, or the text of a Markdown page. */
export const Opened = union([obj({ kind: lit("html"), url: str() }), obj({ kind: lit("markdown"), text: str() })]);
export type Opened = Static<typeof Opened>;

/** The stored pages desk, for owners only: status summary plus refresh, bulk lookup, opens, writes, and thumb auth. */
export const StoredPages = artifactsPlugin.remote("pages", {
	version: 3,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { summary: PageSummary },
	methods: {
		/** Reads the list and the count of `UnopenedPages` anew. */
		refresh: method(undefined, RefreshResult),
		/** Reads anew only when the last real read is older than the gate for `when` or failed (always on `reconnect`). */
		sync: method(SyncWhen, int()),
		/** Looks up current rows for up to `ENTRIES_MAX` slugs against one snapshot of the store. */
		entries: method(EntriesQuery, EntriesResult),
		/** Issues path-scoped signed thumbnail URLs (one token per `(slug, key)`) for the calling sign-in. */
		pictures: method(PicturesQuery, arr(nullable(PictureAddress))),
		/** The content of a page of the list at the displayed `version`. */
		open: method(obj({ slug: Slug, version: str() }), Opened),
		/** An address that saves the file of a page of the list at `version`, for one load. */
		download: method(obj({ slug: Slug, version: str() }), obj({ url: str() })),
		/** Changes one or more pages of the list in one store call. */
		changes: method(Changes, ChangesResult),
	},
});

/** One server-cut page of the live or archived list, keyed by typed filter fields. */
export const StoredList = artifactsPlugin.remote(
	"list",
	{
		version: 1,
		params: {
			list: oneOf("live", "archived"),
			gallery: bool(),
			grouped: bool(),
			column: SortColumn,
			direction: SortDirection,
			words: str({ max: FILTER_WORDS_MAX }),
			hasRepo: bool(),
			repo: str({ max: FILTER_REPO_MAX }),
			newOnly: bool(),
			page: int({ min: 1, max: PAGE_NUMBER_MAX }),
		},
		hostAddress: () => Server(),
		admission: obj({}),
		state: { view: PagedList },
		methods: {},
	},
	{ linger: false },
);

/** One typed query for `StoredList`. */
export type ListQuery = ParamsOf<typeof StoredList>;

/** Whether two typed list queries hold identical fields. */
export function sameListQuery(a: ListQuery, b: ListQuery): boolean {
	return (
		a === b ||
		(a.list === b.list &&
			a.gallery === b.gallery &&
			a.grouped === b.grouped &&
			a.column === b.column &&
			a.direction === b.direction &&
			a.words === b.words &&
			a.hasRepo === b.hasRepo &&
			a.repo === b.repo &&
			a.newOnly === b.newOnly &&
			a.page === b.page)
	);
}

/** One stored page's metadata by slug, for the single-page and split-page viewers. */
export const StoredPageEntry = artifactsPlugin.remote(
	"entry",
	{
		version: 1,
		params: { slug: str({ max: ENTRY_SLUG_MAX }) },
		hostAddress: () => Server(),
		admission: obj({}),
		state: { entry: EntryState },
		methods: {},
	},
	{ linger: false },
);

/** The most new arrivals carried for one full store read. */
export const ARRIVALS_MAX = 3;

/** What a toast needs for one newly arrived stored page. */
export const Arrival = obj({ slug: Slug, title: str(), repo: str() });

/** One newly arrived stored page. */
export type Arrival = Static<typeof Arrival>;

/**
 * Newly arrived live pages from the latest full store read after a prior full read (at most `ARRIVALS_MAX`, newest
 * first). `seq` is `0` before the first full read or while the last read failed.
 */
export const Arrivals = obj({ seq: int(), items: arr(Arrival, { max: ARRIVALS_MAX }) });

/** Newly arrived live pages from one full read. */
export type Arrivals = Static<typeof Arrivals>;

/** Shared empty arrival value while reading or after a failed read. */
export const NO_ARRIVALS: Arrivals = { seq: 0, items: [] };

/**
 * The pages that the owner has not opened yet and newly arrived pages for toasts, for owners only: the number at the
 * link, "New" on the rows, and arrival toasts on every page.
 */
export const UnopenedPages = artifactsPlugin.remote("unopened", {
	version: 2,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	/**
	 * `slugs` is `null` before the first read and where servr keeps no count. `failed`: no one knows them now.
	 * `arrivals`: at most `ARRIVALS_MAX` new pages from the last full read (`seq: 0` while reading or failed).
	 */
	state: { slugs: nullable(arr(str())), failed: bool(), arrivals: Arrivals },
	methods: {},
});

/** The waiting Walkr sessions, for owners only. They are read while a page holds this. */
export const WalkrSessions = artifactsPlugin.remote("walkr", {
	version: 2,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { list: SessionList },
	methods: { refresh: method() },
});

/** The public address of servr's own server, for owners only; `null`: servr has none. */
export const ServrAddress = artifactsPlugin.remote("servr-address", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { origin: nullable(str()) },
});

/** Whether the plugin has something to show here, for owners only: without it, its page has no entry. */
export const PageEntry = artifactsPlugin.remote("page-entry", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { shows: bool() },
});
