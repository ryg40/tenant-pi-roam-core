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

/** The most pictures of one call: servr shows at most 15 pages at a time. */
export const PICTURES_MAX = 15;

/** One picture request: the slug and the thumbnail key that the reader saw. */
export const PictureRequest = obj({ slug: Slug, key: str() });

/** One picture request. */
export type PictureRequest = Static<typeof PictureRequest>;

/** Why the page asks the server to check freshness: opening the list (2 s) or a periodic poll (15 s). */
export const SyncWhen = oneOf("open", "poll");

/** Why the page asks the server to check freshness. */
export type SyncWhen = Static<typeof SyncWhen>;

/** The result of a forced store refresh: whether the read succeeded, its list number, and the unopened slugs. */
export const RefreshResult = obj({ ok: bool(), nth: int(), unopened: nullable(arr(str())) });

/** The result of a forced store refresh. */
export type RefreshResult = Static<typeof RefreshResult>;

/** Whether the scripts of an HTML page run: only when the owner asked for it on this page. */
export const Scripts = oneOf("off", "on");

/** Whether the scripts of an HTML page run. */
export type Scripts = Static<typeof Scripts>;

/** An opened page: an address for one load of the sandboxed frame, or the text of a Markdown page. */
export const Opened = union([obj({ kind: lit("html"), url: str() }), obj({ kind: lit("markdown"), text: str() })]);

/** An opened page. */
export type Opened = Static<typeof Opened>;

/** The stored pages, for owners only. They are read while a page holds this. */
export const StoredPages = artifactsPlugin.remote("pages", {
	version: 2,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { list: PageList },
	methods: {
		/** Reads the list and the count of `UnopenedPages` anew; the answer comes when both have it. */
		refresh: method(undefined, RefreshResult),
		/** Reads anew only when the last real read is older than the gate for `when` or failed. */
		sync: method(SyncWhen),
		/** The content of a page of the list at the displayed `version`. */
		open: method(obj({ slug: Slug, version: str(), scripts: Scripts }), Opened),
		/** An address that saves the file of a page of the list at `version`, for one load. */
		download: method(obj({ slug: Slug, version: str() }), obj({ url: str() })),
		/** Changes one or more pages of the list in one store call. */
		changes: method(Changes, ChangesResult),
		/** The pictures of pages of the list as JPEG in base64, in their order; `null` for a page without one. */
		pictures: method(arr(PictureRequest, { max: PICTURES_MAX }), arr(nullable(str()))),
	},
});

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
