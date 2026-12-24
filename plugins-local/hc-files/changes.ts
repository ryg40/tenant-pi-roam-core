// The changes of a repository's working files against its index, its head or its integration branch, and the diff of
// one of them. Git's machine output is read as in Pi Roam's own Git plugin (`apps/roam/plugins/git/git-parse.ts`).

import { createHash } from "node:crypto";
import { lstat } from "node:fs/promises";
import { join } from "node:path";
import { hiddenOf, type Place, untrackedText } from "./files.ts";
import type { Against, Change, ChangesRead, PatchRead } from "./own.ts";
import { type Base, baseOf, type Git } from "./repository.ts";
import { Refusal } from "./run.ts";

/** The most changed files that are listed. */
const FILES_MAX = 1000;

/** The largest diff that is shown; a longer one is cut at a line. */
const PATCH_MAX = 512 * 1024;

/** The most new files whose lines are counted. */
const COUNTED_MAX = 100;

/** The largest working file that Git compares line by line: it reads the whole file, also to say that it is binary. */
const COMPARED_MAX = 64 * 1024 * 1024;

/** What each diff runs with: no program, no look into submodules, and renames found. */
const DIFF = [
	"diff",
	"--no-ext-diff",
	"--no-textconv",
	"--no-color",
	"--ignore-submodules=dirty",
	"--submodule=short",
	"-M",
];

/** What is known of the branch of a repository. */
export type Branch = {
	readonly branch: string;
	/** The head commit; `undefined` before the first one. */
	readonly head: string | undefined;
	readonly base: Base | undefined;
};

/** The branch, the head and the integration branch of `git`'s repository. */
export async function branchOf(git: Git, configured: readonly string[]): Promise<Branch> {
	const branch = (await git.line(["symbolic-ref", "--quiet", "--short", "HEAD"])) ?? "";
	const head = await git.line(["rev-parse", "--verify", "--quiet", "HEAD^{commit}"]);
	return { branch, head, base: head === undefined ? undefined : await baseOf(git, branch, configured) };
}

/** The changed files, the untracked ones among them. */
export async function changesOf(place: Place, git: Git, against: Against, at: Branch): Promise<ChangesRead> {
	const from = await fromOf(git, against, at);
	const [statuses, untracked] = await Promise.all([
		git.must([...DIFF, "--name-status", "-z", ...from, "--"]),
		git.must(["ls-files", "--others", "--exclude-standard", "-z", "--"]),
	]);
	const tracked = trackedOf(statuses);
	const fresh = untracked
		.split("\0")
		// A name that ends with `/` is a repository inside this one: its files are not of this one.
		.filter((path) => path !== "" && !path.endsWith("/") && !tracked.has(path));
	const all = [...tracked.values(), ...fresh.map(newFile)].sort((a, b) => (a.path < b.path ? -1 : 1));
	const listed = all.slice(0, FILES_MAX);
	// A path that is in the index is never ignored. One that left it can be, with its old content in the diff.
	const names = listed.flatMap(({ path, previous }) => (previous === "" ? [path] : [path, previous]));
	const hidden = await hiddenOf(place, names);
	// Git cannot judge the old path, whose content could be of an ignored file. So this is a new file at the new path.
	const moved = new Set(listed.filter(({ previous }) => hidden.get(previous) === "unknown").map(({ path }) => path));
	const counts = await countsOf(place, git, from, listed, moved);
	let counted = 0;
	const files = await Promise.all(
		listed.map(async (file): Promise<Change> => {
			const isMoved = moved.has(file.path);
			const why = hidden.get(file.path) ?? (isMoved ? undefined : hidden.get(file.previous));
			if (why !== undefined) return { ...file, hidden: why };
			if (isMoved) return { ...file, ...counts.get(file.path), status: "added", previous: "" };
			if (file.status !== "new") return { ...file, ...counts.get(file.path) };
			if (counted++ >= COUNTED_MAX) return file;
			// A link, or a file that went away since: it is listed with no count.
			const text = await untrackedText(place, file.path).catch(() => "");
			return text === undefined ? { ...file, binary: true } : { ...file, additions: linesOf(text).length };
		}),
	);
	const stamp = createHash("sha256").update(from.join(" "));
	for (const file of files) stamp.update(`\0${file.path}\0${file.status}\0${file.additions}\0${file.deletions}`);
	return { kind: "changes", stamp: stamp.digest("base64url"), files, cut: all.length > files.length };
}

/** The diff of `change`, one of the files of `changesOf`. */
export async function patchOf(
	place: Place,
	git: Git,
	against: Against,
	at: Branch,
	change: Change,
): Promise<PatchRead> {
	if (change.hidden !== null) return { kind: "hidden", why: change.hidden };
	if (change.status === "new") return await newPatch(place, change.path);
	const from = await fromOf(git, against, at);
	const paths = change.previous === "" ? [change.path] : [change.previous, change.path];
	// A conflict has no single version in the index: this one is of the own side.
	const side = change.status === "conflict" && against === "index" ? ["--ours"] : [];
	const unfit = await unfitOf(place, change.path);
	if (unfit !== undefined) throw new Refusal(unfit);
	// For Git a path names all paths below it too: the files of a folder that this link or submodule replaced, also the
	// hidden ones. Those have another status, since a path is never a file and a folder on the same side.
	const letter = Object.keys(STATUS).find((key) => STATUS[key] === change.status);
	const only = letter === undefined || change.status === "conflict" ? [] : [`--diff-filter=${letter}`];
	const args = ["--literal-pathspecs", ...DIFF, ...only, ...side, ...from, "--", ...paths];
	const { code, out, error, cut } = await git.run(args, PATCH_MAX);
	if (code > 0 || (code < 0 && !cut)) throw new Refusal("failed", error);
	const text = out.toString("utf8");
	return patchWith(cut ? text.slice(0, text.lastIndexOf("\n") + 1) : text, cut);
}

/** The diff of an untracked file: each line of it is new. */
async function newPatch(place: Place, path: string): Promise<PatchRead> {
	// Git ignores the file only since the list was read, or it is named by what it holds.
	const why = (await hiddenOf(place, [path])).get(path);
	if (why !== undefined) return { kind: "hidden", why };
	const text = await untrackedText(place, path);
	if (text === undefined) return patchWith("Binary files differ\n", false);
	const lines = linesOf(text);
	if (lines.length === 0) return patchWith("", false);
	const end = text.endsWith("\n") ? "\n" : "\n\\ No newline at end of file\n";
	const whole = `@@ -0,0 +1,${lines.length} @@\n${lines.map((line) => `+${line}`).join("\n")}${end}`;
	const cut = whole.length > PATCH_MAX;
	return patchWith(cut ? whole.slice(0, whole.lastIndexOf("\n", PATCH_MAX) + 1) : whole, cut);
}

function patchWith(text: string, cut: boolean): PatchRead {
	return { kind: "patch", stamp: createHash("sha256").update(text).digest("base64url"), text, cut };
}

/** The lines of `text`; a line feed at its end starts no line. */
function linesOf(text: string): string[] {
	const lines = text.split("\n");
	if (lines.at(-1) === "") lines.pop();
	return lines;
}

/** The revision that a diff starts from; none for the index. */
async function fromOf(git: Git, against: Against, { head, base }: Branch): Promise<readonly string[]> {
	switch (against) {
		case "index":
			return [];
		case "head":
			// Before the first commit everything is new: the diff is from the empty tree.
			return [head ?? (await git.must(["hash-object", "-t", "tree", "/dev/null"])).trim()];
		case "base":
			if (base === undefined) throw new Refusal("no-base");
			return [base.commit];
	}
}

const newFile = (path: string): Change => ({
	path,
	previous: "",
	status: "new",
	additions: 0,
	deletions: 0,
	binary: false,
	hidden: null,
});

/** The statuses by Git's letter; a rename and a copy have two paths. */
const STATUS: Readonly<Record<string, Change["status"]>> = {
	A: "added",
	M: "modified",
	D: "deleted",
	T: "type",
	U: "conflict",
	R: "renamed",
	C: "copied",
};

/** The files that `git diff --name-status -z` printed, by path. A file in conflict is there twice: the conflict counts. */
function trackedOf(output: string): Map<string, Change> {
	const parts = output.split("\0");
	const files = new Map<string, Change>();
	for (let at = 0; at + 1 < parts.length; ) {
		const letter = parts[at++]?.[0] ?? "";
		const previous = letter === "R" || letter === "C" ? (parts[at++] ?? "") : "";
		const path = parts[at++] ?? "";
		if (files.get(path)?.status === "conflict") continue;
		files.set(path, { ...newFile(path), previous, status: STATUS[letter] ?? "modified" });
	}
	return files;
}

type Counts = Pick<Change, "additions" | "deletions" | "binary">;

/**
 * The line counts of the tracked files among `files`, by the path after the change; none for a file that Git cannot
 * compare. The files `moved` are counted without their old path, as new ones.
 */
async function countsOf(
	place: Place,
	git: Git,
	from: readonly string[],
	files: readonly Change[],
	moved: ReadonlySet<string>,
): Promise<ReadonlyMap<string, Counts>> {
	const known = files.filter(({ status }) => status !== "new");
	const unfit = await Promise.all(known.map(({ path }) => unfitOf(place, path)));
	const without = known
		.filter((_, index) => unfit[index] !== undefined)
		.map(({ path }) => `:(top,exclude,literal)${path}`);
	const alone = known
		.filter(({ path }, index) => moved.has(path) && unfit[index] === undefined)
		.map(({ path }) => `:(top,literal)${path}`);
	const numstat = (switches: readonly string[], paths: readonly string[]) =>
		git.must([...DIFF, ...switches, "--numstat", "-z", ...from, "--", ...paths]);
	const all = await numstat([], without);
	// The later count of a path replaces the one before.
	const parts = `${all}${alone.length === 0 ? "" : await numstat(["--no-renames"], alone)}`.split("\0");
	const counts = new Map<string, Counts>();
	for (let at = 0; at + 1 < parts.length; ) {
		const [added = "", deleted = "", ...rest] = (parts[at++] ?? "").split("\t");
		let path = rest.join("\t");
		if (path === "") {
			// A rename ends its head at the tab, and its two paths follow.
			at++;
			path = parts[at++] ?? "";
		}
		counts.set(path, { additions: Number(added) || 0, deletions: Number(deleted) || 0, binary: added === "-" });
	}
	return counts;
}

/** Why Git cannot compare the working file `path`: it is too large, or a pipe, which makes the whole command fail. */
async function unfitOf({ root }: Place, path: string): Promise<"too-large" | "no-file" | undefined> {
	const found = await lstat(join(root, path)).catch(() => undefined);
	if (found === undefined || found.isSymbolicLink() || found.isDirectory()) return undefined;
	if (!found.isFile()) return "no-file";
	return found.size > COMPARED_MAX ? "too-large" : undefined;
}
