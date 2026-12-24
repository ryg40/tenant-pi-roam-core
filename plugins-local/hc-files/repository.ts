// The Git repository of a folder, whose configuration is not trusted: `git` runs no program of the folder's choice.
// The plugin finds the repository itself and tells Git its folders, so a `core.worktree` in the configuration leads
// nowhere. The other settings that start a program are turned off for each command: file system monitors, hooks, pagers,
// external diffs, text converters, filters, and transports (a partial clone fetches what it misses). The set follows
// Pi Roam's own Git plugin (`apps/roam/plugins/git/git-run.ts`) with three changes: the overrides go by the
// environment, because `-c` cannot name a filter with `=` in its name; transports are off, because an older Git
// does not know `GIT_NO_LAZY_FETCH`; and Git never looks into a submodule, which would read that folder's configuration
// without the overrides. Each read works on a copy of the index (`index-copy.ts`), so nothing is written into the
// repository. Files that Git reads whole, as the one of `core.excludesFile`, must be regular files.

import { access, lstat, readdir, readFile, realpath, stat } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { runGit } from "./git-run.ts";
import { copyIndex, type IndexCopy } from "./index-copy.ts";
import { environment, type Ran, Refusal } from "./run.ts";

/** A repository's folders. */
export type GitPlace = {
	readonly root: string;
	readonly gitDir: string;
	/** The main folder's `.git`, which the linked worktrees share; else `gitDir`. */
	readonly common: string;
};

type Setting = readonly [key: string, value: string];

/** The settings that each command runs with. */
const SETTINGS: readonly Setting[] = [
	["core.fsmonitor", "false"],
	["core.hooksPath", "/dev/null"],
	["core.pager", "cat"],
	["core.sshCommand", "false"],
	["core.quotepath", "off"],
	["color.ui", "false"],
	["diff.external", ""],
	["diff.noprefix", "false"],
	["diff.mnemonicPrefix", "false"],
	["diff.relative", "false"],
	["diff.submodule", "short"],
	["diff.orderFile", "/dev/null"],
	["submodule.recurse", "false"],
	// A larger file counts as binary: it is not read into the memory.
	["core.bigFileThreshold", "16m"],
	// Git would write the shared part of a split index into the repository.
	["core.splitIndex", "false"],
];

/** The settings that name a file of patterns, which Git reads whole. */
const PATTERN_SETTINGS = ["core.attributesFile", "core.excludesFile"];

/** The files of patterns in a repository's Git folder: no setting turns them off. */
const PATTERN_FILES = ["info/attributes", "info/exclude"];

/** The largest file of patterns. */
const PATTERNS_MAX = 4 * 1024 * 1024;

/** The most that a command prints when its answer is a list of files. */
export const LIST_MAX = 32 * 1024 * 1024;

/**
 * The repository that holds the real folder `folder`; `undefined` when there is none, and a `Refusal` for one that takes
 * its content from another repository.
 */
export async function findRepository(folder: string): Promise<GitPlace | undefined> {
	const place = await placeOf(folder);
	if (place !== undefined && (await borrows(place))) throw new Refusal("borrowed");
	return place;
}

/** Whether the content of `place` is the one of another repository, which its owner did not open here. */
async function borrows({ gitDir, common }: GitPlace): Promise<boolean> {
	if (gitDir === common) {
		if (await exists(join(gitDir, "commondir"))) return true;
	} else if (dirname(gitDir) !== join(common, "worktrees")) return true;
	const objects = join(common, "objects");
	if ((await lstat(objects).catch(() => undefined))?.isSymbolicLink()) return true;
	const entries = await readdir(objects, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
		if (error.code === "ENOENT") return [];
		// Git may still open what cannot be listed.
		throw new Refusal("failed", `objects: ${error.code}`);
	});
	if (entries.some((entry) => entry.isSymbolicLink())) return true;
	const alternates = await stat(join(objects, "info/alternates")).catch(() => undefined);
	return alternates !== undefined && !(alternates.isFile() && alternates.size === 0);
}

const exists = (path: string): Promise<boolean> =>
	access(path).then(
		() => true,
		() => false,
	);

async function placeOf(folder: string): Promise<GitPlace | undefined> {
	for (let root = folder; ; root = dirname(root)) {
		const mark = join(root, ".git");
		const found = await lstat(mark).catch(() => undefined);
		if (found?.isDirectory()) return { root, gitDir: mark, common: mark };
		if (found?.isFile()) return await linked(root, mark);
		if (found !== undefined || root === dirname(root)) return undefined;
	}
}

/** The repository that the file `mark` names, if that repository names `root` too: else it is one of another folder. */
async function linked(root: string, mark: string): Promise<GitPlace | undefined> {
	const named = /^gitdir: (.+?)\n?$/.exec(await smallFile(mark))?.[1];
	const gitDir = named === undefined ? undefined : await realpath(resolve(root, named)).catch(() => undefined);
	if (gitDir === undefined) return undefined;
	const back = (await smallFile(join(gitDir, "gitdir"))).trim();
	if (back !== "") {
		if ((await realpath(resolve(gitDir, back)).catch(() => undefined)) !== mark) return undefined;
		const common = (await smallFile(join(gitDir, "commondir"))).trim();
		if (common === "") return { root, gitDir, common: gitDir };
		const real = await realpath(resolve(gitDir, common)).catch(() => undefined);
		return real === undefined ? undefined : { root, gitDir, common: real };
	}
	// A submodule: its own configuration names its folder.
	const { out } = await runGit(["config", "--file", join(gitDir, "config"), "core.worktree"], {
		env: { GIT_CONFIG_NOSYSTEM: "1" },
		cwd: root,
		maxBytes: 8192,
	});
	const worktree = resolve(gitDir, out.toString("utf8").replace(/\n$/, ""));
	return (await realpath(worktree).catch(() => undefined)) === root ? { root, gitDir, common: gitDir } : undefined;
}

/** The text of a small file, or `""`. */
async function smallFile(path: string): Promise<string> {
	const found = await stat(path).catch(() => undefined);
	return found?.isFile() && found.size <= 8192 ? await readFile(path, "utf8").catch(() => "") : "";
}

/** The name of a repository: its main folder's. */
export function nameOf({ common, root }: GitPlace): string {
	return basename(common) === ".git" ? basename(dirname(common)) : basename(root);
}

/**
 * The Git of one repository for the time of one read, until `end`: what its configuration names is read once, and its
 * index is copied once.
 */
export class Git {
	readonly place: GitPlace;
	#overrides: Promise<Record<string, string>> | undefined;
	#index: Promise<IndexCopy> | undefined;
	readonly #running = new Set<Promise<unknown>>();

	constructor(place: GitPlace) {
		this.place = place;
	}

	/** Runs `git <args>` with a copy of the index and answers how it ended. */
	async run(args: readonly string[], maxBytes: number, input?: string): Promise<Ran> {
		this.#index ??= copyIndex(this.place.gitDir);
		const { file } = await this.#index;
		return await this.#safe(args, maxBytes, { GIT_INDEX_FILE: file }, input);
	}

	/** Takes the copy of the index away, after the commands that still use it: one can fail before the others end. */
	async end(): Promise<void> {
		await Promise.allSettled(this.#running);
		const index = await this.#index?.catch(() => undefined);
		await index?.remove();
	}

	/** What `git <args>` prints; a `Refusal` when it fails or prints more than a list may have. */
	async must(args: readonly string[]): Promise<string> {
		const { code, out, error, cut } = await this.run(args, LIST_MAX);
		if (cut) throw new Refusal("too-large");
		if (code !== 0) throw new Refusal("failed", error);
		return out.toString("utf8");
	}

	/** What `git <args>`, a command that needs no index, prints on one line; `undefined` when it fails. */
	async line(args: readonly string[]): Promise<string | undefined> {
		const { code, out } = await this.#safe(args, 8192, {});
		return code === 0 ? out.toString("utf8").trim() : undefined;
	}

	async #safe(args: readonly string[], maxBytes: number, env: Record<string, string>, input?: string): Promise<Ran> {
		this.#overrides ??= this.#allOff();
		return await this.#start(args, maxBytes, { ...(await this.#overrides), ...env }, input);
	}

	/** The overrides for the settings of this repository. */
	async #allOff(): Promise<Record<string, string>> {
		for (const name of PATTERN_FILES)
			if ((await kindOf(join(this.place.common, name))) === "unfit")
				throw new Refusal("failed", `${name} is no regular file, or too large`);
		const [filters, files] = await Promise.all([this.#filtersOff(), this.#patternsOff()]);
		return overrides([...SETTINGS, ...filters, ...files]);
	}

	/** Every filter that the configuration names, turned off: a filter runs on a changed file for each diff. */
	async #filtersOff(): Promise<readonly Setting[]> {
		const { code, out, error, cut } = await this.#start(
			["config", "--null", "--name-only", "--get-regexp", "^filter\\."],
			256 * 1024,
			overrides(SETTINGS),
		);
		// 1: there is none. Without the whole list no command may run.
		if (cut || code > 1 || code < 0) throw new Refusal("failed", error);
		const drivers = new Set<string>();
		for (const key of out.toString("utf8").split("\0")) {
			const end = key.lastIndexOf(".");
			// `filter.clean` names no filter. `filter..clean` does: its name is empty, and Git runs it.
			if (end >= "filter.".length) drivers.add(key.slice("filter.".length, end));
		}
		return [...drivers].flatMap((driver) => [
			[`filter.${driver}.clean`, ""] as const,
			[`filter.${driver}.smudge`, ""] as const,
			[`filter.${driver}.process`, ""] as const,
			[`filter.${driver}.required`, "false"] as const,
		]);
	}

	/** The settings of `PATTERN_SETTINGS` that name something else than a regular file, as a device or a pipe. */
	async #patternsOff(): Promise<readonly Setting[]> {
		const off = PATTERN_SETTINGS.map(async (key): Promise<readonly Setting[]> => {
			const args = ["config", "--null", "--type=path", "--get", key];
			const { code, out } = await this.#start(args, 8192, overrides(SETTINGS));
			// 1: it is not set, and Git takes the file of the user.
			if (code === 1) return [];
			const path = out.toString("utf8").split("\0")[0] ?? "";
			const fit = code === 0 && (path === "" || (await kindOf(resolve(this.place.root, path))) !== "unfit");
			return fit ? [] : [[key, "/dev/null"]];
		});
		return (await Promise.all(off)).flat();
	}

	#start(args: readonly string[], maxBytes: number, env: Record<string, string>, input?: string): Promise<Ran> {
		const { root, gitDir, common } = this.place;
		const started = runGit(["--no-optional-locks", "--no-pager", ...args], {
			env: {
				...environment(["HOME", "XDG_CONFIG_HOME"]),
				...env,
				GIT_DIR: gitDir,
				// What was checked: Git does not read the file `commondir` again.
				GIT_COMMON_DIR: common,
				GIT_WORK_TREE: root,
			},
			cwd: root,
			maxBytes,
			...(input === undefined ? {} : { input }),
		});
		this.#running.add(started);
		const ended = () => this.#running.delete(started);
		started.then(ended, ended);
		return started;
	}
}

/** Whether Git may read the file of patterns `path`, with its links followed. */
async function kindOf(path: string): Promise<"none" | "fit" | "unfit"> {
	const found = await stat(path).catch(() => undefined);
	if (found === undefined) return "none";
	return found.isFile() && found.size <= PATTERNS_MAX ? "fit" : "unfit";
}

/** `settings` as Git reads them from its environment: stronger than each file. */
function overrides(settings: readonly Setting[]): Record<string, string> {
	const env: Record<string, string> = { GIT_CONFIG_COUNT: `${settings.length}` };
	for (const [index, [key, value]] of settings.entries()) {
		env[`GIT_CONFIG_KEY_${index}`] = key;
		env[`GIT_CONFIG_VALUE_${index}`] = value;
	}
	return env;
}

/** The integration branch as a person knows it, and the commit where the branch left it. */
export type Base = { readonly name: string; readonly commit: string };

/** Names that are tried after the configured ones and after the default branch of `origin`. */
const USUAL = ["main", "master", "develop", "trunk"];

/**
 * Where the head left the integration branch. The first of the names that exists counts, as the local branch or as the
 * one of `origin`: the one that the head is nearer to, since either of them can be behind.
 */
export async function baseOf(git: Git, branch: string, configured: readonly string[]): Promise<Base | undefined> {
	const origin = await git.line(["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"]);
	const names = [...configured, ...(origin === undefined ? [] : [origin.replace(/^origin\//, "")]), ...USUAL];
	for (const name of new Set(names)) {
		const refs = [
			...(name === branch ? [] : [[name, `refs/heads/${name}`]]),
			[`origin/${name}`, `refs/remotes/origin/${name}`],
		];
		let nearest: (Base & { readonly ahead: number }) | undefined;
		for (const [shown = "", ref = ""] of refs) {
			const commit = await git.line(["merge-base", "HEAD", ref]);
			if (commit === undefined || commit === "") continue;
			const ahead = Number(await git.line(["rev-list", "--count", `${commit}..HEAD`]));
			if (nearest === undefined || ahead < nearest.ahead) nearest = { name: shown, commit, ahead };
		}
		if (nearest !== undefined) return nearest;
	}
	return undefined;
}

/** The most runs of `git check-ignore` for one list. */
const IGNORE_RUNS = 20;

/** One path that `git check-ignore` is asked for; `folder`: it stands for all paths below that folder. */
type Question = { readonly path: string; readonly folder: string | undefined };

/**
 * The paths among `paths` that Git ignores, and those that it cannot judge (`unknown`), as one below a link or in a
 * submodule.
 */
export async function ignoredOf(
	git: Git,
	paths: readonly string[],
): Promise<ReadonlyMap<string, "ignored" | "unknown">> {
	const found = new Map<string, "ignored" | "unknown">();
	let rest = questionsOf(paths);
	for (let runs = 0; rest.length > 0; runs++) {
		// `./` in front: a name that starts with `:` would be a pattern for Git, and this command takes no switch for that.
		const input = rest.map(({ path }) => `./${path}\0`).join("");
		const args = ["check-ignore", "-z", "--verbose", "--non-matching", "--stdin"];
		const { code, out, cut } = await git.run(args, LIST_MAX, input);
		// Four fields for each path: the file, the line and the pattern that decide, and the path.
		const fields = out.toString("utf8").split("\0");
		const judged = Math.floor(fields.length / 4);
		for (const [index, { path, folder }] of rest.slice(0, judged).entries()) {
			const pattern = fields[index * 4 + 2] ?? "";
			if (folder === undefined && pattern !== "" && !pattern.startsWith("!")) found.set(path, "ignored");
		}
		rest = rest.slice(judged);
		const stuck = rest[0];
		if (stuck === undefined) break;
		// Git ends at the first path that it cannot judge. At a folder's question no path below that folder can be judged.
		const over = cut || code < 0 || runs === IGNORE_RUNS;
		const isLost = ({ path }: Question) =>
			over || (stuck.folder === undefined ? path === stuck.path : path.startsWith(stuck.folder));
		for (const question of rest)
			if (question.folder === undefined && isLost(question)) found.set(question.path, "unknown");
		rest = rest.filter((question) => !isLost(question));
	}
	return found;
}

/**
 * `paths`, each one after a question for each folder above it, the highest first. So Git ends at the link or the
 * submodule itself, and not at one of many folders below it.
 */
function questionsOf(paths: readonly string[]): readonly Question[] {
	const folders = new Set<string>();
	const questions: Question[] = [];
	for (const path of paths) {
		for (let end = path.indexOf("/"); end !== -1; end = path.indexOf("/", end + 1)) {
			const folder = path.slice(0, end + 1);
			if (folders.has(folder)) continue;
			folders.add(folder);
			// The name does not matter: Git looks at the folders above it first.
			questions.push({ path: `${folder}x`, folder });
		}
		questions.push({ path, folder: undefined });
	}
	return questions;
}
