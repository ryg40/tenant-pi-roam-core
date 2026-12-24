// What an owner's page reads and calls: the known projects, the worktrees of one, and the orders that make and remove a
// worktree. Each order names the state that the page showed, and the server refuses it when that state is no longer so.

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
	SessionId,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { worktreesPlugin } from "./plugin.ts";

/** Why something cannot be read, or why an order did nothing. */
export const Why = oneOf(
	"no-folder",
	"no-repository",
	"elsewhere",
	"no-git",
	"timeout",
	"failed",
	"cut-off",
	"directory",
	"name",
	"branch-there",
	"branch-gone",
	"checked-out",
	"start-changed",
	"place-changed",
	"folder-taken",
	"outside",
	"branch-only",
	"not-listed",
	"changed",
	"blocked",
	"no-place",
	"other-order",
);

/** Why something cannot be read, or why an order did nothing. */
export type Why = Static<typeof Why>;

/** An answer that is none: `detail` holds a program's own words, a path, or `""`. */
export const Refused = obj({ kind: lit("refused"), why: Why, detail: str() });

/** An answer that is none. */
export type Refused = Static<typeof Refused>;

/** Who works in a folder: a live terminal of hc, or a session of this Pi. */
export const User = union([
	obj({ kind: lit("terminal"), address: str(), name: str() }),
	obj({ kind: lit("session"), session: SessionId, name: str() }),
]);

/** Who works in a folder. */
export type User = Static<typeof User>;

/** The commits that a worktree has and another branch has not. */
export const Ahead = union([
	/** `of`: its upstream, or else the branch of the main checkout. */
	obj({ kind: lit("count"), count: int(), of: str() }),
	/** It has no upstream, and it is the main checkout or this one is on no branch. */
	obj({ kind: lit("alone") }),
	/** Git gave no count. */
	obj({ kind: lit("unknown") }),
]);

/** The commits that a worktree has and another branch has not. */
export type Ahead = Static<typeof Ahead>;

/** One checkout of a repository. A text that Git does not give is `""`. */
export const Worktree = obj({
	path: str(),
	main: bool(),
	/** The main entry of a repository without a checkout of its own. */
	bare: bool(),
	branch: str(),
	/** The commit, whole; `""` before the first one. */
	head: str(),
	/** The reason of the lock, which can be `""`; `null`: not locked. */
	locked: nullable(str()),
	/** Why `git worktree prune` would drop the entry; `null`: it would not. */
	prunable: nullable(str()),
	/** How many files are changed or new; `null`: Git gave no count. */
	changed: nullable(int()),
	ahead: Ahead,
	users: arr(User),
});

/** One checkout of a repository. */
export type Worktree = Static<typeof Worktree>;

/** A branch: its whole reference, its commit, and whether a worktree has it checked out. */
export const Branch = obj({ ref: str(), name: str(), commit: str(), taken: bool() });

/** A branch. */
export type Branch = Static<typeof Branch>;

/** The worktrees of a repository. */
export const Project = obj({
	kind: lit("project"),
	/** The main checkout, by which the page names the project. */
	main: str(),
	name: str(),
	/** The folder in which a new worktree gets its folder; `""`: the configuration names none that can be used. */
	place: str(),
	/** The main checkout first. */
	worktrees: arr(Worktree),
	/** The branches by their last commit, the newest first; the local ones before the ones of remotes. */
	branches: arr(Branch),
	/** Whether there are more branches than the list has. */
	moreBranches: bool(),
	/** Why it is not known who works in the folders; `""`: it is known. */
	usersUnknown: str(),
});

/** The worktrees of a repository. */
export type Project = Static<typeof Project>;

/** A project that a terminal, a session or a project of this Pi works in. */
export const Known = obj({ main: str(), name: str(), linked: int() });

/** A project that a terminal, a session or a project of this Pi works in. */
export type Known = Static<typeof Known>;

/** The projects of this computer that something works in. */
export const Projects = obj({ kind: lit("projects"), projects: arr(Known), unknown: str() });

/** The projects of this computer that something works in. */
export type Projects = Static<typeof Projects>;

/** Why a worktree cannot be removed here. */
export const Blocker = obj({
	why: oneOf(
		"main",
		"locked",
		"prunable",
		"broken",
		"changed",
		"unwatched",
		"unlisted",
		"unfinished",
		"loose",
		"holds",
		"used",
		"users-unknown",
	),
	/** The reason of a lock, a path, or Git's own words; else `""`. */
	detail: str(),
});

/** Why a worktree cannot be removed here. */
export type Blocker = Static<typeof Blocker>;

/** What the removal of a worktree means now. */
export const Removal = obj({
	kind: lit("removal"),
	path: str(),
	branch: str(),
	head: str(),
	/** Names this state: an order with it is refused when the branch, the commit, the lock or the files are others. */
	stamp: str(),
	/** Empty: it can go. */
	blockers: arr(Blocker),
	/** The changed and new files, and how many there are. */
	files: arr(str()),
	fileCount: int(),
	/** What Git ignores there and what goes away with the folder. A folder stands for all that it holds. */
	ignored: arr(str()),
	ignoredCount: int(),
	users: arr(User),
});

/** What the removal of a worktree means now. */
export type Removal = Static<typeof Removal>;

/** A path as the page got it from the server, or as an address names it. */
const Path = str({ min: 1, max: 4096, pattern: "^/[^\\x00]*$" });

/** One order of the owner: a second call with the same id does nothing and answers what became of the first. */
const OrderId = str({ pattern: "^[0-9a-f]{32}$" });

const Commit = str({ pattern: "^[0-9a-f]{40,64}$" });

/** A new worktree. */
export const AddOrder = obj({
	id: OrderId,
	main: Path,
	/** The folder that the page showed: the server makes its own from the branch, and refuses another one. */
	path: Path,
	branch: str({ min: 1, max: 200 }),
	from: union([
		/** The branch is new and starts at `commit`, which the reference `start` has (`HEAD`: of the main checkout). */
		obj({ kind: lit("new"), start: str({ max: 400 }), commit: Commit }),
		/** The branch exists at `commit`, and no worktree has it. */
		obj({ kind: lit("existing"), commit: Commit }),
	]),
});

/** A new worktree. */
export type AddOrder = Static<typeof AddOrder>;

/** How an order for a new worktree ended. `warning`: it is there, but Git ended with an error, as of a hook. */
export const Added = union([obj({ kind: lit("added"), path: str(), warning: str() }), Refused]);

/** How an order for a new worktree ended. */
export type Added = Static<typeof Added>;

/** The end of a worktree, on the state of `Removal` that the page showed. */
export const RemoveOrder = obj({ id: OrderId, main: Path, path: Path, stamp: str({ max: 100 }) });

/** The end of a worktree. */
export type RemoveOrder = Static<typeof RemoveOrder>;

/**
 * How a removal ended. A state that changed comes back as it is now. `removed`: Git's list has the worktree no more.
 * `isLeft`: something is still at its path. `warning`: Git's words when it ended with an error, else `""`.
 */
export const Removed = union([
	obj({ kind: lit("removed"), isLeft: bool(), warning: str() }),
	obj({ kind: lit("again"), now: Removal }),
	Refused,
]);

/** How a removal ended. */
export type Removed = Static<typeof Removed>;

/** A new session of this Pi that works in a worktree. */
export const SessionOrder = obj({ id: OrderId, main: Path, path: Path });

/** A new session of this Pi that works in a worktree. */
export type SessionOrder = Static<typeof SessionOrder>;

/** How an order for a session ended. */
export const Started = union([obj({ kind: lit("started"), session: SessionId }), Refused]);

/** How an order for a session ended. */
export type Started = Static<typeof Started>;

/** The worktrees of this computer, for owners only. Nothing is read while no page asks. */
export const Worktrees = worktreesPlugin.remote("worktrees", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		projects: method(obj({}), Projects),
		/** The project that holds `folder`. */
		project: method(obj({ folder: Path }), union([Project, Refused])),
		removal: method(obj({ main: Path, path: Path }), union([Removal, Refused])),
		add: method(AddOrder, Added),
		remove: method(RemoveOrder, Removed),
		startSession: method(SessionOrder, Started),
	},
});
