// The Git repository of a folder, whose configuration is not trusted while the page only reads: `git` starts no program
// of the folder's choice. The plugin finds the repository itself and tells Git its folders, so a `core.worktree` leads
// nowhere, and turns off each setting that starts a program: hooks, file system monitors, filters and transports. The
// way is the one of `plugins-local/hc-files/repository.ts`. A new worktree is the exception (`addition.ts`).

import { lstat, readdir, readFile, realpath, stat } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { environment, type Ran, Refusal, runGit } from "./run.ts";

/** A repository, by the Git folder that all its worktrees share. */
export type Repository = {
	readonly common: string;
	/** The main checkout; the Git folder itself for a repository without one. */
	readonly main: string;
	readonly name: string;
};

/** One checkout: its folder and its own Git folder. */
export type Checkout = { readonly root: string; readonly gitDir: string };

/** The most that a command prints. */
const OUT_MAX = 32 * 1024 * 1024;

/** How long a command that reads may take. */
const READ_MS = 20_000;

/** How long Git may take to remove a folder: Herdr's own limit. */
export const WRITE_MS = 600_000;

type Setting = readonly [key: string, value: string];

/** The settings that each command runs with. */
const SETTINGS: readonly Setting[] = [
	["core.fsmonitor", "false"],
	["core.hooksPath", "/dev/null"],
	["core.pager", "cat"],
	["core.sshCommand", "false"],
	["core.quotepath", "off"],
	["submodule.recurse", "false"],
	// `git worktree remove` looks for new files with a `git status` of its own, which would not see them with `no`.
	["status.showUntrackedFiles", "normal"],
];

const ENVIRONMENT = {
	GIT_OPTIONAL_LOCKS: "0",
	GIT_NO_LAZY_FETCH: "1",
	// No transport is allowed.
	GIT_ALLOW_PROTOCOL: "",
	GIT_TERMINAL_PROMPT: "0",
	LC_ALL: "C",
};

/** The repository that holds `folder`; a `Refusal` when there is none, or one that this page does not serve. */
export async function repositoryOf(folder: string): Promise<Repository> {
	const start = await realpath(folder).catch(() => undefined);
	if (start === undefined || !(await stat(start)).isDirectory()) throw new Refusal("no-folder", folder);
	for (let at = start; ; at = dirname(at)) {
		if (await isGitFolder(at)) return repositoryAt(at);
		const mark = join(at, ".git");
		const found = await lstat(mark).catch(() => undefined);
		if (found?.isDirectory()) return repositoryAt(mark);
		if (found?.isFile()) return await repositoryOfFile(at, mark);
		if (at === dirname(at)) throw new Refusal("no-repository", folder);
	}
}

/** The repository whose shared Git folder is `common`. */
function repositoryAt(common: string): Repository {
	const main = basename(common) === ".git" ? dirname(common) : common;
	// As in Herdr: a repository in a hidden folder beside its worktrees (`<project>/.bare`) has the name of its project.
	const name = basename(main) === ".bare" ? basename(dirname(main)) : basename(main);
	return { common, main, name };
}

/** The repository that the file `mark` of the checkout `root` names. */
async function repositoryOfFile(root: string, mark: string): Promise<Repository> {
	const linked = await linkedAt(root);
	if (linked !== undefined) return repositoryAt(linked.common);
	// `<project>/.git` can name a repository without a checkout beside it. A submodule is none: Git gives its Git folder
	// as its main checkout, and a new worktree would get the name of that.
	const named = await namedBy(mark, root);
	if (named !== undefined && (await isGitFolder(named)) && (await isBare(named))) return repositoryAt(named);
	throw new Refusal("elsewhere", root);
}

/** The linked worktree at `root`, when its repository names it too: else the file there is of another folder. */
export async function linkedAt(root: string): Promise<(Checkout & { readonly common: string }) | undefined> {
	const mark = join(root, ".git");
	const gitDir = await namedBy(mark, root);
	if (gitDir === undefined) return undefined;
	const back = (await smallFile(join(gitDir, "gitdir"))).trim();
	const shared = (await smallFile(join(gitDir, "commondir"))).trim();
	if (back === "" || shared === "") return undefined;
	if ((await realpath(resolve(gitDir, back)).catch(() => undefined)) !== (await realpath(mark))) return undefined;
	const common = await realpath(resolve(gitDir, shared)).catch(() => undefined);
	return common !== undefined && dirname(gitDir) === join(common, "worktrees") ? { root, gitDir, common } : undefined;
}

/** The Git folder that the file `mark` names. */
async function namedBy(mark: string, root: string): Promise<string | undefined> {
	const named = /^gitdir: (.+?)\n?$/.exec(await smallFile(mark))?.[1];
	return named === undefined ? undefined : await realpath(resolve(root, named)).catch(() => undefined);
}

/** Whether `folder` is itself the shared Git folder of a repository, as one without a checkout is. */
async function isGitFolder(folder: string): Promise<boolean> {
	const [head, objects, refs] = await Promise.all(
		["HEAD", "objects", "refs"].map((name) => stat(join(folder, name)).catch(() => undefined)),
	);
	return head?.isFile() === true && objects?.isDirectory() === true && refs?.isDirectory() === true;
}

async function isBare(common: string): Promise<boolean> {
	const { out } = await new Git(repositoryAt(common)).run(["rev-parse", "--is-bare-repository"]);
	return out.trim() === "true";
}

/** The text of a small regular file, or `""`. */
async function smallFile(path: string): Promise<string> {
	const found = await lstat(path).catch(() => undefined);
	return found?.isFile() && found.size <= 8192 ? await readFile(path, "utf8").catch(() => "") : "";
}

/** How many linked worktrees `repository` knows. */
export async function linkedCount({ common }: Repository): Promise<number> {
	return (await readdir(join(common, "worktrees")).catch(() => [])).length;
}

/** The Git of a repository, or of one of its checkouts, which starts no program of the repository. */
export class Git {
	readonly repository: Repository;
	readonly #checkout: Checkout | undefined;
	#overrides: Promise<Record<string, string>> | undefined;

	constructor(repository: Repository, checkout?: Checkout) {
		this.repository = repository;
		this.#checkout = checkout;
	}

	/** Runs `git <args>` and answers how it ended. `settings`: the ones of another checkout that the command looks into. */
	async run(args: readonly string[], timeMs: number = READ_MS, settings?: Record<string, string>): Promise<Ran> {
		return await this.#start(args, settings ?? (await this.allOff()), timeMs);
	}

	/** What `git <args>` prints; a `Refusal` when it fails or prints too much. */
	async must(args: readonly string[]): Promise<string> {
		const { code, out, error, cut } = await this.run(args);
		if (cut) throw new Refusal("failed", `git ${args[0]} printed too much`);
		if (code !== 0) throw new Refusal("failed", error);
		return out;
	}

	/** The settings of `SETTINGS`, and every filter that the configuration names turned off, as an environment. */
	allOff(): Promise<Record<string, string>> {
		this.#overrides ??= this.#readAllOff();
		return this.#overrides;
	}

	async #readAllOff(): Promise<Record<string, string>> {
		const args = ["config", "--null", "--name-only", "--get-regexp", "^filter\\."];
		const { code, out, error, cut } = await this.#start(args, overrides(SETTINGS), READ_MS);
		// 1: there is none. Without the whole list no command may run.
		if (cut || code > 1 || code < 0) throw new Refusal("failed", error);
		const drivers = new Set<string>();
		for (const key of out.split("\0")) {
			const end = key.lastIndexOf(".");
			// `filter.clean` names no filter. `filter..clean` does: its name is empty, and Git runs it.
			if (end >= "filter.".length) drivers.add(key.slice("filter.".length, end));
		}
		const filters = [...drivers].flatMap((driver): Setting[] => [
			[`filter.${driver}.clean`, ""],
			[`filter.${driver}.smudge`, ""],
			[`filter.${driver}.process`, ""],
			[`filter.${driver}.required`, "false"],
		]);
		return overrides([...SETTINGS, ...filters]);
	}

	#start(args: readonly string[], settings: Record<string, string>, timeMs: number): Promise<Ran> {
		const { common } = this.repository;
		const checkout = this.#checkout;
		return runGit(["--no-optional-locks", "--no-pager", ...args], {
			env: {
				...environment(["PATH", "HOME", "XDG_CONFIG_HOME"]),
				...ENVIRONMENT,
				...settings,
				GIT_DIR: checkout?.gitDir ?? common,
				...(checkout === undefined ? {} : { GIT_COMMON_DIR: common, GIT_WORK_TREE: checkout.root }),
			},
			cwd: checkout?.root ?? common,
			timeMs,
			maxBytes: OUT_MAX,
		});
	}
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
