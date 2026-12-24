// What an owner's page reads: the stored pages of artifactr and the Walkr sessions that wait, or why they can't be read.

import {
	arr,
	bool,
	EpochMs,
	lit,
	method,
	nullable,
	obj,
	oneOf,
	Server,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { artifactsPlugin } from "./plugin.ts";

/** The slug of a stored page. artifactr's own rule, without the old slugs that start with `-` and read as an option. */
export const Slug = str({ pattern: "^[A-Za-z0-9_][A-Za-z0-9_-]{31}$" });

/** Why a program or a store gave no answer; each has its words in `messages.ts`. */
export const Why = oneOf(
	"config",
	"no-program",
	"timeout",
	"connection",
	"refused",
	"unreadable",
	"gone",
	"too-large",
	"busy",
);

/** Why a program or a store gave no answer. */
export type Why = Static<typeof Why>;

/** A failed read: why, and the program's own last words or `""`. */
export const Failure = obj({ why: Why, detail: str() });

/** A failed read. */
export type Failure = Static<typeof Failure>;

/** One stored page, as `artifactr --json list` names it. */
export const StoredPage = obj({
	/** As artifactr gives it: only what `Slug` takes can be opened. */
	slug: str(),
	title: str(),
	repo: nullable(str()),
	/** From the file name, as artifactr decides it at the upload. */
	type: oneOf("html", "markdown", "unknown"),
	created: EpochMs,
	/** `null`: it stays. */
	expires: nullable(EpochMs),
	archived: bool(),
});

/** One stored page. */
export type StoredPage = Static<typeof StoredPage>;

/** The stored pages, newest first. `failure`: the last read failed, and `pages` are those of `at`. */
export const PageList = union([
	obj({ kind: lit("reading") }),
	obj({ kind: lit("failed"), failure: Failure }),
	obj({ kind: lit("read"), pages: arr(StoredPage), at: EpochMs, failure: nullable(Failure) }),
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

/** The waiting Walkr sessions, newest first, as `PageList`. */
export const SessionList = union([
	obj({ kind: lit("reading") }),
	obj({ kind: lit("failed"), failure: Failure }),
	obj({ kind: lit("read"), sessions: arr(WalkrSession), at: EpochMs, failure: nullable(Failure) }),
]);

/** The waiting Walkr sessions. */
export type SessionList = Static<typeof SessionList>;

/** Which page goes to the archive or back. */
export const SetArchived = obj({ slug: Slug, archived: bool() });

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
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { list: PageList },
	methods: {
		/** Reads the list and the count of `UnopenedPages` again; the answer comes when both have it. */
		refresh: method(),
		/** The content of a page of the list. */
		open: method(obj({ slug: Slug, scripts: Scripts }), Opened),
		/** Moves a page of the list to the archive or back; `list` shows it once artifactr confirmed it. */
		setArchived: method(SetArchived),
	},
});

/** The pages that the owner has not opened yet, for owners only: the number at the link, and "New" on the rows. */
export const UnopenedPages = artifactsPlugin.remote("unopened", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	/** `slugs` is `null` before the first read and where servr keeps no count. `failed`: no one knows them now. */
	state: { slugs: nullable(arr(str())), failed: bool() },
	methods: {},
});

/** The waiting Walkr sessions, for owners only. They are read while a page holds this. */
export const WalkrSessions = artifactsPlugin.remote("walkr", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { list: SessionList },
	methods: { refresh: method() },
});
