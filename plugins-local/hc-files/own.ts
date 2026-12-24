// What an owner's page reads of the folder of one terminal: its repository, the changes, the files, and the prompts of
// its session. All of it is read only. The page asks again on its own timer, so nothing is read while no page shows it.

import {
	arr,
	bool,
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
import { hcFilesPlugin } from "./plugin.ts";

/** An address of hc: `t7`, or `laptop/t7` on another machine. It never starts with `-`, so it is no option. */
const ADDRESS = "^[A-Za-z0-9][A-Za-z0-9._-]*(?:/[A-Za-z0-9][A-Za-z0-9._-]*)?$";

/** The address of a terminal of hc. */
export const Address = str({ min: 1, max: 128, pattern: ADDRESS });

const addressPattern = new RegExp(ADDRESS);

/** Whether `text` is an address (a trust boundary: the page's URL, hc's list). */
export function isAddress(text: string): boolean {
	return text.length <= 128 && addressPattern.test(text);
}

/** Why something is not there or cannot be read. */
export const Why = oneOf(
	"no-hc",
	"no-terminal",
	"other-machine",
	"no-folder",
	"no-git",
	"no-repository",
	"borrowed",
	"no-base",
	"moved",
	"gone",
	"outside",
	"no-file",
	"timeout",
	"too-large",
	"failed",
);

export type Why = Static<typeof Why>;

/** An answer that is none: `detail` holds a program's own words, or `""`. */
export const Not = obj({ kind: lit("not"), why: Why, detail: str() });

export type Not = Static<typeof Not>;

/** Why a file is named and not shown: its name says that it holds secrets, Git ignores it, or Git cannot say. */
export const Hidden = oneOf("secret", "ignored", "unknown");

export type Hidden = Static<typeof Hidden>;

/** Nothing changed since the answer whose `stamp` the page named. */
const Same = obj({ kind: lit("same") });

/** One live terminal of hc. A text that hc does not give is `""`. */
export const Terminal = obj({ address: str(), name: str(), title: str(), place: str(), folder: str() });

export type Terminal = Static<typeof Terminal>;

/** The terminals of this machine, and how many of other machines there are. */
export const Terminals = union([obj({ kind: lit("terminals"), terminals: arr(Terminal), others: int() }), Not]);

export type Terminals = Static<typeof Terminals>;

/** The Git repository that holds a folder. */
export const Repository = obj({
	/** The name of its main folder: the one that a worktree belongs to. */
	name: str(),
	/** The branch, or `""` for a detached head. */
	branch: str(),
	/** The short id of the head commit, or `""` before the first commit. */
	head: str(),
	/** Whether the folder is a linked worktree. */
	worktree: bool(),
	/** The integration branch, or `""` when none is found. */
	base: str(),
});

export type Repository = Static<typeof Repository>;

/** Where a terminal works: `root` is the root of its repository, or else its folder. */
export const Overview = union([
	obj({
		kind: lit("folder"),
		root: str(),
		/** `root` as a person reads it, with `~` for the home folder. */
		shown: str(),
		/** The terminal's folder below `root`, or `""`. */
		below: str(),
		name: str(),
		title: str(),
		repository: nullable(Repository),
	}),
	Not,
]);

export type Overview = Static<typeof Overview>;

export type Folder = Extract<Overview, { kind: "folder" }>;

/** What the working files are compared with: the index, the head commit, or where the branch left the integration branch. */
export const Against = oneOf("index", "head", "base");

export type Against = Static<typeof Against>;

/** One changed file. The line counts are 0 for a binary file, and for a hidden one. */
export const Change = obj({
	path: str(),
	/** The path before a rename or a copy, or `""`. */
	previous: str(),
	status: oneOf("added", "modified", "deleted", "renamed", "copied", "type", "conflict", "new"),
	additions: int(),
	deletions: int(),
	binary: bool(),
	hidden: nullable(Hidden),
});

export type Change = Static<typeof Change>;

/** The changed files, by path; `cut`: there are more. */
export const Changes = union([obj({ kind: lit("changes"), stamp: str(), files: arr(Change), cut: bool() }), Same, Not]);

/** The changed files as the page keeps them. */
export type ChangesRead = Extract<Static<typeof Changes>, { kind: "changes" }>;

/** The unified diff of one file. */
export const Patch = union([
	obj({ kind: lit("patch"), stamp: str(), text: str(), cut: bool() }),
	obj({ kind: lit("hidden"), why: Hidden }),
	Same,
	Not,
]);

/** The diff of one file as the page keeps it. */
export type PatchRead = Exclude<Static<typeof Patch>, { kind: "same" | "not" }>;

/** One entry of a folder. */
export const Entry = obj({ name: str(), kind: oneOf("folder", "file", "link", "other"), hidden: nullable(Hidden) });

export type Entry = Static<typeof Entry>;

/** The entries of a folder, the folders first; `cut`: there are more. */
export const Listing = union([obj({ kind: lit("entries"), entries: arr(Entry), cut: bool() }), Not]);

export type ListingRead = Exclude<Static<typeof Listing>, { kind: "not" }>;

/** The content of a file. */
export const FileContent = union([
	obj({ kind: lit("text"), stamp: str(), text: str(), size: int() }),
	/** `data` is base64. */
	obj({ kind: lit("picture"), stamp: str(), type: str(), data: str(), size: int() }),
	/** Not text and not a picture that a browser shows, or larger than the limit. */
	obj({ kind: lit("bytes"), stamp: str(), size: int(), large: bool() }),
	obj({ kind: lit("hidden"), why: Hidden }),
	Same,
	Not,
]);

export type FileRead = Exclude<Static<typeof FileContent>, { kind: "same" | "not" }>;

/** The files whose names fit a search, the best first; `cut`: not every file was looked at, or there are more. */
export const Found = union([
	obj({ kind: lit("found"), files: arr(obj({ path: str(), hidden: nullable(Hidden) })), cut: bool() }),
	Not,
]);

export type FoundRead = Exclude<Static<typeof Found>, { kind: "not" }>;

/** A path below the root, with `/` between its parts; the server checks it against the folder. */
const Path = str({ min: 1, max: 4096 });

/** The root that the page shows: the server refuses the call (`moved`) when the terminal works elsewhere now. */
const Root = str({ min: 1, max: 4096 });

/** The `stamp` of the answer that the page has, or `""`. */
const Known = str({ max: 100 });

/** The terminals to choose from, for owners only. */
export const HcTerminals = hcFilesPlugin.remote(
	"terminals",
	{
		version: 1,
		params: {},
		hostAddress: () => Server(),
		admission: obj({}),
		methods: {
			/** With a `folder`: only the terminals that work in it or below it. */
			list: method(obj({ folder: nullable(str({ max: 4096 })) }), Terminals),
		},
	},
	{ linger: false },
);

/** The folder of one terminal, for owners only. */
export const HcFolder = hcFilesPlugin.remote(
	"folder",
	{
		version: 1,
		params: { address: Address },
		hostAddress: () => Server(),
		admission: obj({}),
		methods: {
			overview: method(obj({}), Overview),
			changes: method(obj({ root: Root, against: Against, known: Known }), Changes),
			/** The diff of a file of `changes`; any other path has none. */
			patch: method(obj({ root: Root, against: Against, path: Path, known: Known }), Patch),
			/** The entries of the folder `path`; `""` is the root. */
			list: method(obj({ root: Root, path: str({ max: 4096 }) }), Listing),
			file: method(obj({ root: Root, path: Path, known: Known }), FileContent),
			search: method(obj({ root: Root, query: str({ min: 1, max: 200 }) }), Found),
		},
	},
	{ linger: false },
);
