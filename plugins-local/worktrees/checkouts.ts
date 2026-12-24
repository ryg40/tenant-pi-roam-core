// What Git says of the checkouts of a repository: which there are, and the changes and commits of each.

import { realpath } from "node:fs/promises";
import type { Ahead, Branch, Worktree } from "./own.ts";
import { type Checkout, Git, linkedAt, type Repository } from "./repository.ts";
import { Refusal } from "./run.ts";
import { isInside } from "./users.ts";

/**
 * One entry of `git worktree list`. Git keeps the path as it was when the worktree was made. `real` is that path with
 * its links followed, by which folders are compared; `undefined`: it cannot be read.
 */
export type Entry = Omit<Worktree, "changed" | "ahead" | "users"> & { readonly real: string | undefined };

/** The entries of `git worktree list`: the main one first. */
export async function entriesOf(git: Git): Promise<Entry[]> {
	const out = await git.must(["worktree", "list", "--porcelain", "-z"]);
	const records = out
		.split("\0\0")
		.map((record) => new Map(record.split("\0").map(fieldOf)))
		.filter((fields) => fields.has("worktree"));
	return await Promise.all(
		records.map(async (fields, index) => {
			const path = fields.get("worktree")!;
			return {
				path,
				real: await realpath(path).catch(() => undefined),
				main: index === 0,
				bare: fields.has("bare"),
				branch: shortOf(fields.get("branch") ?? ""),
				head: /^0*$/.test(fields.get("HEAD") ?? "") ? "" : fields.get("HEAD")!,
				locked: fields.get("locked") ?? null,
				prunable: fields.get("prunable") ?? null,
			};
		}),
	);
}

/** Whether the real folder `folder` is the one of `entry` or below it. */
export function isIn(folder: string, { real, path }: Entry): boolean {
	return isInside(folder, real ?? path);
}

/** The other entries that lie in the folder of `entry`, or that Git finds through it: a link there can lead out. */
export function innerOf(entry: Entry, entries: readonly Entry[]): Entry[] {
	return entries.filter(
		(one) => one.path !== entry.path && (isIn(one.real ?? one.path, entry) || isInside(one.path, entry.path)),
	);
}

/** `HEAD <commit>`, or a word alone. */
function fieldOf(line: string): readonly [name: string, value: string] {
	const at = line.indexOf(" ");
	return at < 0 ? [line, ""] : [line.slice(0, at), line.slice(at + 1)];
}

/** A reference as a person names it. */
export function shortOf(ref: string): string {
	return ref.replace(/^refs\/(?:heads|remotes)\//, "");
}

/** The checkout of `entry`, when its folder is one of `repository`; else nothing in that folder is read. */
export async function checkoutOf(repository: Repository, entry: Entry): Promise<Checkout | undefined> {
	if (entry.bare || entry.prunable !== null) return undefined;
	const root = entry.real;
	if (root === undefined) return undefined;
	if (entry.main) return root === repository.main ? { root, gitDir: repository.common } : undefined;
	const linked = await linkedAt(root);
	return linked?.common === repository.common ? linked : undefined;
}

/** The command that lists the changed and the new files. A submodule counts by its commit: Git does not look into it. */
export const STATUS = [
	"status",
	"--porcelain=v1",
	"-z",
	"--no-renames",
	"--untracked-files=all",
	"--ignore-submodules=dirty",
] as const;

/** How many files of `entry` are changed or new; `null`: Git gave no count. */
export async function changedOf(repository: Repository, entry: Entry): Promise<number | null> {
	const checkout = await checkoutOf(repository, entry);
	if (checkout === undefined) return null;
	const { code, out, cut } = await new Git(repository, checkout).run(STATUS);
	return code === 0 && !cut ? out.split("\0").length - 1 : null;
}

/** The commits that `entry` has and its upstream has not; without an upstream, the branch of the main checkout. */
export async function aheadOf(
	git: Git,
	entry: Entry,
	main: Entry,
	upstreams: ReadonlyMap<string, string>,
): Promise<Ahead> {
	if (entry.head === "") return { kind: "alone" };
	const upstream = upstreams.get(entry.branch);
	const others = [
		...(upstream === undefined ? [] : [upstream]),
		...(entry.main || main.branch === "" || main.branch === entry.branch ? [] : [`refs/heads/${main.branch}`]),
	];
	for (const other of others) {
		// An upstream that is gone gives an error: then the next one counts.
		const { code, out } = await git.run(["rev-list", "--count", entry.head, "--not", other, "--"]);
		if (code === 0) return { kind: "count", count: Number(out), of: shortOf(other) };
	}
	return { kind: others.length === 0 ? "alone" : "unknown" };
}

/** The upstream of each local branch that has one. */
export async function upstreamsOf(git: Git): Promise<ReadonlyMap<string, string>> {
	const out = await git.must(["for-each-ref", "--format=%(refname)%00%(upstream)", "refs/heads"]);
	const pairs = out.split("\n").map((line) => line.split("\0") as [ref: string, upstream?: string]);
	return new Map(pairs.flatMap(([ref, upstream]) => (upstream ? [[shortOf(ref), upstream] as const] : [])));
}

/** The most branches of each kind that the page gets. */
const BRANCHES_MAX = 200;

/** The branches with the newest commits, the local ones first; `more`: there are others. */
export async function branchesOf(
	git: Git,
	entries: readonly Entry[],
): Promise<{ readonly branches: Branch[]; readonly more: boolean }> {
	const taken = new Set(entries.map(({ branch }) => branch).filter((branch) => branch !== ""));
	const read = async (kind: "heads" | "remotes") => {
		const format = "--format=%(refname)%00%(objectname)%00%(symref)";
		const count = `--count=${BRANCHES_MAX + 1}`;
		const out = await git.must(["for-each-ref", count, "--sort=-committerdate", format, `refs/${kind}`]);
		return out
			.split("\n")
			.map((line) => line.split("\0"))
			.filter(([ref, , symref]) => ref !== "" && symref === "")
			.map(([ref = "", commit = ""]): Branch => {
				const name = shortOf(ref);
				return { ref, name, commit, taken: kind === "heads" && taken.has(name) };
			});
	};
	const both = await Promise.all([read("heads"), read("remotes")]);
	return {
		branches: both.flatMap((some) => some.slice(0, BRANCHES_MAX)),
		more: both.some(({ length }) => length > BRANCHES_MAX),
	};
}

/** The commit that the reference `ref` has now; `undefined`: there is no such one. */
export async function commitOf(git: Git, ref: string): Promise<string | undefined> {
	const { code, out } = await git.run(["rev-parse", "--verify", "--quiet", "--end-of-options", `${ref}^{commit}`]);
	return code === 0 ? out.trim() : undefined;
}

/** The entry of the worktree at `path`; a `Refusal` when there is none. */
export function entryAt(entries: readonly Entry[], path: string): Entry {
	const entry = entries.find((one) => one.path === path);
	if (entry === undefined) throw new Refusal("not-listed", path);
	return entry;
}
