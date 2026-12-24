// Removes a worktree with `git worktree remove`, never with `--force`. Git itself refuses a locked one and one with
// changed or new files. It takes away without a word: ignored files, another worktree in an ignored folder, commits on
// no branch, changes in files that the owner told Git not to look at, and what Git does not name at all
// (`unlisted.ts`). The first are named, the others are refused.

import { createHash } from "node:crypto";
import { lstat, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { checkoutOf, type Entry, entriesOf, entryAt, innerOf, isIn, STATUS } from "./checkouts.ts";
import type { Blocker, Removal, Removed, RemoveOrder, User } from "./own.ts";
import { type Checkout, Git, type Repository, WRITE_MS } from "./repository.ts";
import { Refusal } from "./run.ts";
import { unlistedIn } from "./unlisted.ts";
import type { Everyone } from "./users.ts";

/** The most file names that the page gets of each list. */
const NAMES_MAX = 100;

/** What an unfinished merge, rebase, pick or search leaves in the Git folder of a worktree. */
const UNFINISHED = [
	"MERGE_HEAD",
	"CHERRY_PICK_HEAD",
	"REVERT_HEAD",
	"BISECT_LOG",
	"rebase-merge",
	"rebase-apply",
	"sequencer",
] as const;

/** What the removal of the worktree at `path` means now. */
export async function removalOf(repository: Repository, path: string, everyone: Everyone): Promise<Removal> {
	return (await lookAt(repository, path, everyone)).removal;
}

/** What the removal of the worktree at `path` means now, and its checkout when it is one of `repository`. */
async function lookAt(
	repository: Repository,
	path: string,
	everyone: Everyone,
): Promise<{ readonly removal: Removal; readonly checkout: Checkout | undefined }> {
	const git = new Git(repository);
	const entries = await entriesOf(git);
	const entry = entryAt(entries, path);
	const users = await usersIn(entry, everyone);
	const [inner] = innerOf(entry, entries);
	// Without its real folder nobody can say who works there. One whose folder is gone has its own reason.
	const unknown = [everyone.unknown, entry.real === undefined && entry.prunable === null ? path : ""]
		.filter((why) => why !== "")
		.join("; ");
	const blockers: Blocker[] = [];
	const block = (why: Blocker["why"], detail = "") => blockers.push({ why, detail });
	if (entry.main) block("main");
	if (entry.locked !== null) block("locked", entry.locked);
	if (users.length > 0) block("used");
	if (unknown !== "") block("users-unknown", unknown);
	if (inner !== undefined) block("holds", inner.path);
	const checkout = entry.main ? undefined : await checkoutOf(repository, entry);
	const files = checkout === undefined ? NO_FILES : await filesOf(repository, checkout);
	if (entry.prunable !== null) block("prunable", entry.prunable);
	else if (checkout === undefined && !entry.main) block("broken");
	if (files.changed.length > 0) block("changed");
	if (files.unwatched !== undefined) block("unwatched", files.unwatched);
	if (files.unlisted !== undefined) block("unlisted", files.unlisted);
	if (checkout !== undefined) {
		const left = await unfinishedIn(checkout);
		if (left !== undefined) block("unfinished", left);
		if (entry.branch === "" && entry.head !== "" && (await isLoose(git, entry.head))) block("loose", entry.head);
	}
	const removal: Removal = {
		kind: "removal",
		path,
		branch: entry.branch,
		head: entry.head,
		stamp: stampOf(entry, files),
		blockers,
		files: files.changed.slice(0, NAMES_MAX),
		fileCount: files.changed.length,
		ignored: files.ignored.slice(0, NAMES_MAX),
		ignoredCount: files.ignored.length,
		users,
	};
	return { removal, checkout };
}

/** Who works in the folder of `entry`, also when a bind mount gives that folder a second path. */
async function usersIn(entry: Entry, { working }: Everyone): Promise<User[]> {
	const own = await stat(entry.path, { bigint: true }).catch(() => undefined);
	const isHere = async (folder: string): Promise<boolean> => {
		if (isIn(folder, entry)) return true;
		for (let at = folder; own !== undefined; at = dirname(at)) {
			const found = await stat(at, { bigint: true }).catch(() => undefined);
			if (found?.dev === own.dev && found.ino === own.ino) return true;
			if (at === dirname(at)) break;
		}
		return false;
	};
	const here = await Promise.all(
		working.map(async ({ folders }) => (await Promise.all(folders.map(isHere))).includes(true)),
	);
	return working.filter((_, index) => here[index]).map(({ user }) => user);
}

/** Removes the worktree that `order` names, when its state is still the one that the page showed. */
export async function remove(
	{ path, stamp }: RemoveOrder,
	repository: Repository,
	readEveryone: () => Promise<Everyone>,
): Promise<Removed> {
	const { removal: now, checkout } = await lookAt(repository, path, await readEveryone());
	if (now.stamp !== stamp || now.blockers.length > 0 || checkout === undefined) return { kind: "again", now };
	const git = new Git(repository);
	// Git looks at the files of the worktree itself once more, with the configuration of the worktree.
	const settings = await new Git(repository, checkout).allOff();
	const ended = await git.run(["worktree", "remove", "--", path], WRITE_MS, settings).catch((error: unknown) => {
		if (error instanceof Refusal && error.why === "timeout") return { code: -1, error: "10 min" };
		throw error;
	});
	// Git takes a worktree off its list also when it could not delete the whole folder.
	if ((await entriesOf(git)).some((entry) => entry.path === path))
		throw new Refusal(ended.code < 0 ? "cut-off" : "failed", ended.error);
	const isLeft = await isThere(path);
	return { kind: "removed", isLeft, warning: ended.code === 0 ? "" : ended.error || `exit ${ended.code}` };
}

type Files = {
	readonly changed: readonly string[];
	readonly ignored: readonly string[];
	/** The first file that Git is told not to look at. */
	readonly unwatched: string | undefined;
	/** The first path that is there and that Git does not name. */
	readonly unlisted: string | undefined;
};

const NO_FILES: Files = { changed: [], ignored: [], unwatched: undefined, unlisted: undefined };

async function filesOf(repository: Repository, checkout: Checkout): Promise<Files> {
	const git = new Git(repository, checkout);
	const [status, listed] = await Promise.all([
		git.must([...STATUS, "--ignored=matching"]),
		git.must(["ls-files", "-v", "-z"]),
	]);
	// `XY path`; `!!` for an ignored one.
	const lines = status.split("\0").filter((line) => line !== "");
	const named = (ignored: boolean) =>
		lines.filter((line) => line.startsWith("!! ") === ignored).map((line) => line.slice(3));
	const changed = named(false);
	const ignored = named(true);
	const tracked = listed.split("\0").map((line) => line.slice(2));
	return {
		changed,
		ignored,
		unwatched: await unwatchedOf(checkout, listed),
		// After Git's lists: a file that comes in between is then one too many, and none too few.
		unlisted: await unlistedIn(checkout.root, new Set([...tracked, ...changed, ...ignored])),
	};
}

/** The first file with the mark `assume-unchanged`, or with `skip-worktree` when it is there. */
async function unwatchedOf({ root }: Checkout, listed: string): Promise<string | undefined> {
	for (const line of listed.split("\0")) {
		const mark = line[0] ?? "H";
		if (mark === "S" ? await isThere(join(root, line.slice(2))) : /[a-z]/.test(mark)) return line.slice(2);
	}
	return undefined;
}

async function unfinishedIn({ gitDir }: Checkout): Promise<string | undefined> {
	for (const name of UNFINISHED) if (await isThere(join(gitDir, name))) return name;
	return undefined;
}

const isThere = (path: string): Promise<boolean> =>
	lstat(path).then(
		() => true,
		() => false,
	);

/** Whether `head` has commits that no branch, no tag and no branch of a remote has. */
async function isLoose(git: Git, head: string): Promise<boolean> {
	const out = await git.must(["rev-list", "--max-count=1", head, "--not", "--branches", "--tags", "--remotes", "--"]);
	return out !== "";
}

/** One text for the state that the owner's question shows. */
function stampOf({ path, real = "", branch, head, locked }: Entry, { changed, ignored }: Files): string {
	const lock = locked === null ? "" : `locked ${locked}`;
	const hash = createHash("sha256").update([path, real, branch, head, lock].join("\0"));
	for (const files of [changed, ignored]) hash.update(`\0\0${files.join("\0")}`);
	return hash.digest("base64url");
}
