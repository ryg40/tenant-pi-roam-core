// What an owner's page asks the server: the repositories, the documents of one, a document, a picture that a document
// shows, and the frame of an HTML document. All of it is read only. The page asks again on its own timer, so nothing is
// read while no page shows it.

import {
	arr,
	bool,
	int,
	lit,
	method,
	nullable,
	num,
	obj,
	oneOf,
	Server,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { docsitePlugin } from "./plugin.ts";

/**
 * Why something is not there or cannot be read. `gone`: no such repository, or the file is none of its documents or
 * pictures. `outside`: a link leads to it.
 */
export const Why = oneOf("gone", "outside", "too-large", "no-text", "no-git", "failed");

/** Why something is not there or cannot be read. */
export type Why = Static<typeof Why>;

/** An answer that is none. */
export const Not = obj({ kind: lit("not"), why: Why });

/** An answer that is none. */
export type Not = Static<typeof Not>;

/** The format of a document with the file name or path `name`, by its end; `undefined`: no document ends so. */
export function formatOfName(name: string): "markdown" | "html" | undefined {
	return /\.(?:md|markdown)$/i.test(name) ? "markdown" : /\.html?$/i.test(name) ? "html" : undefined;
}

/** Nothing changed since the answer whose `stamp` the page named. */
const Same = obj({ kind: lit("same") });

/** One repository. */
export const Repository = obj({
	/** Its name in an address: that of its folder, or its whole folder when more than one folder is configured. */
	name: str(),
	/** Its folder as a person reads it, with `~` for the home folder. */
	folder: str(),
	/** How many documents it has. */
	documents: int(),
	/** When the newest commit on one of its branches was made, in milliseconds; 0: it has none. */
	used: num(),
});

/** One repository. */
export type Repository = Static<typeof Repository>;

/**
 * The repositories, the one used last first. `unread`: the configured folders and repositories that cannot be read.
 * `wrongOperations`: the repository for operations that the setting names, when it is none of the list.
 */
export const Repositories = union([
	obj({
		kind: lit("repositories"),
		repositories: arr(Repository),
		unread: arr(str()),
		wrongOperations: nullable(str()),
	}),
	Not,
]);

/** The repositories as the page keeps them. */
export type RepositoriesRead = Exclude<Static<typeof Repositories>, { kind: "not" }>;

/** One document. `above`: the names of the folders, sections and groups that it stands in, the outermost first. */
export const Document = obj({ path: str(), title: str(), above: arr(str()) });

/** One document. */
export type Document = Static<typeof Document>;

/**
 * The documents of a repository in reading order. `operations`: those that the repository for operations, `repository`,
 * holds for it; `null`: no other repository is set for that, or Git cannot read it.
 */
export const Tree = union([
	obj({
		kind: lit("tree"),
		folder: str(),
		documents: arr(Document),
		operations: nullable(obj({ repository: str(), documents: arr(Document) })),
	}),
	Not,
]);

/** The documents as the page keeps them. */
export type TreeRead = Exclude<Static<typeof Tree>, { kind: "not" }>;

/** A document. */
export const Content = union([
	obj({ kind: lit("markdown"), stamp: str(), text: str() }),
	/** Its text goes only into its frame. `beside`: it names a picture, a style or a script outside of itself. */
	obj({ kind: lit("html"), stamp: str(), beside: bool() }),
	Same,
	Not,
]);

/** A document as the page keeps it. */
export type ContentRead = Exclude<Static<typeof Content>, { kind: "same" | "not" }>;

/** A picture; `data` is base64. */
export const Picture = union([obj({ kind: lit("picture"), type: str(), data: str() }), Not]);

/** The address of an HTML document for one load in a frame. */
export const Frame = union([obj({ kind: lit("frame"), url: str() }), Not]);

/** The name of a repository, as `Repository` has it: it can be a whole folder. */
const Name = str({ min: 1, max: 4096 });

/** A path from the root of the repository, with `/` between its parts; the server checks it against Git's list. */
const Path = str({ min: 1, max: 4096 });

/** The documents of the repositories on this computer, for owners only. */
export const Docs = docsitePlugin.remote(
	"docs",
	{
		version: 1,
		params: {},
		hostAddress: () => Server(),
		admission: obj({}),
		methods: {
			repositories: method(obj({}), Repositories),
			tree: method(obj({ repository: Name }), Tree),
			/** `known`: the `stamp` of the answer that the page has, or `""`. */
			document: method(obj({ repository: Name, path: Path, known: str({ max: 100 }) }), Content),
			picture: method(obj({ repository: Name, path: Path }), Picture),
			frame: method(obj({ repository: Name, path: Path }), Frame),
		},
	},
	{ linger: false },
);

/** Whether the plugin has something to show here, for owners only: without it, its page has no entry. */
export const PageEntry = docsitePlugin.remote("page-entry", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { shows: bool() },
});
