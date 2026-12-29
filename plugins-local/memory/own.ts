// What an owner's page reads: the catalogue of the memories, one memory, a search, and how the server is.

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
	Server,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { memoryPlugin } from "./plugin.ts";

/** Why OpenViking gave no answer; each has its words in `messages.ts`. No text of the server goes to the page. */
export const Why = oneOf(
	"config",
	"unreachable",
	"timeout",
	"denied",
	"not-found",
	"refused",
	"unreadable",
	"too-large",
	"busy",
);

/** Why OpenViking gave no answer. */
export type Why = Static<typeof Why>;

/** One memory in a list. */
export const MemoryRow = obj({
	/** Below the user's space; `placeOf` says its project, kind and name. */
	path: str(),
	/** `null`: the catalogue that was read does not have it. */
	modified: nullable(EpochMs),
});

/** One memory in a list. */
export type MemoryRow = Static<typeof MemoryRow>;

/** One project with its kinds. */
export const Project = obj({
	/** `""`: the user's own memories. */
	project: str(),
	total: int(),
	kinds: arr(obj({ kind: str(), total: int() })),
});

/** One project with its kinds. */
export type Project = Static<typeof Project>;

/** What memories there are. `failure`: the last read failed, and the rest is of `at`. */
export const Catalogue = union([
	obj({ kind: lit("unread") }),
	obj({ kind: lit("reading") }),
	obj({ kind: lit("failed"), failure: Why }),
	obj({
		kind: lit("read"),
		at: EpochMs,
		failure: nullable(Why),
		/** The project with the newest memory first. */
		projects: arr(Project),
		/** The server had more than one read takes. */
		partial: bool(),
	}),
]);

/** What memories there are. */
export type Catalogue = Static<typeof Catalogue>;

/** The server as the last check found it. */
export const ServerState = obj({
	/** `null`: not checked yet. */
	at: nullable(EpochMs),
	/** Its host name and port; `null`: no usable configuration. */
	host: nullable(str()),
	reachable: bool(),
	version: nullable(str()),
	/** The OpenViking user of the key; `null`: the server named none. */
	user: nullable(str()),
	/** The parts that the server calls not ready. */
	notReady: arr(str()),
	/** The last request of this plugin that failed since the plugin started. */
	lastError: nullable(obj({ at: EpochMs, why: Why })),
});

/** The server as the last check found it. */
export type ServerState = Static<typeof ServerState>;

/** How a search looks: by meaning (OpenViking's `find`) or for the exact words (its `grep`). */
export const SearchBy = oneOf("meaning", "text");

/** How a search looks. */
export type SearchBy = Static<typeof SearchBy>;

/** The most characters of a search. */
export const QUERY_MAX = 500;

/** What a search found. */
export const Found = obj({
	hits: arr(obj({ path: str(), modified: nullable(EpochMs), snippet: str() })),
	/** There may be more than these. */
	more: bool(),
});

/** What a search found. */
export type Found = Static<typeof Found>;

/** One memory. */
export const Memory = obj({
	/** OpenViking's own address of it. */
	uri: str(),
	/** As the server gives it: a privacy reference stays a reference. */
	text: str(),
	modified: nullable(EpochMs),
});

/** One memory. */
export type Memory = Static<typeof Memory>;

/** The reads, the same on the reader and on what a page holds. */
export const reads = {
	/** For a page or a panel that opens: starts what `refresh` does, unless one went well in the last minute. */
	begin: method(),
	/** Reads the catalogue and checks the server again; the answer comes when the state has them. */
	refresh: method(),
	/** The rows of the catalogue from `from` on, the newest first; `null`: every project, every kind. */
	rows: method(
		obj({ project: nullable(str()), kind: nullable(str()), from: int({ min: 0 }) }),
		obj({ rows: arr(MemoryRow), total: int() }),
	),
	/** One memory. */
	open: method(obj({ path: str({ max: 2048 }) }), Memory),
	/** Searches every project. */
	search: method(obj({ text: str({ min: 1, max: QUERY_MAX }), by: SearchBy }), Found),
};

/** The memories, for owners only. Holding this reads nothing: a lost link holds it again. `begin` and `refresh` read. */
export const Memories = memoryPlugin.remote("memories", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { catalogue: Catalogue, server: ServerState },
	methods: reads,
});

/** The public address of servr's own server, for owners only; `null`: servr has none. */
export const ServrAddress = memoryPlugin.remote("servr-address", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { origin: nullable(str()) },
});
