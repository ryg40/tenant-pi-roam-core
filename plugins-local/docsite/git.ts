// What Git says of a repository, whose configuration is not trusted: which files it tracks, and when it was used last.
// These commands only read, and Git runs no hook for them and no pager, as they print to no terminal. A file system
// monitor and the transport of a partial clone, which the configuration can name, are off. `tenant.hc-files` has more
// rules, for commands that compare files.

import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { Refusal } from "./refusal.ts";

const start = promisify(execFile);

/** The most that a list of files may print, and the longest time of a command. */
const PRINTED_MAX = 32 * 1024 * 1024;
const TIME_MS = 15_000;

/** What `git <args>` prints in the repository `root`. Git gets no other variable of the Pi, so no secret. */
async function git(root: string, args: readonly string[]): Promise<string> {
	const env = {
		PATH: process.env.PATH ?? "",
		// These two name the files that a person ignores in each repository.
		HOME: process.env.HOME ?? "",
		XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME,
		LC_ALL: "C",
		// The checked folder: a `core.worktree` in the configuration leads nowhere.
		GIT_DIR: join(root, ".git"),
		GIT_WORK_TREE: root,
		GIT_OPTIONAL_LOCKS: "0",
		GIT_NO_LAZY_FETCH: "1",
		GIT_ALLOW_PROTOCOL: "",
		GIT_TERMINAL_PROMPT: "0",
	};
	try {
		const { stdout } = await start("git", ["-c", "core.fsmonitor=false", ...args], {
			cwd: root,
			env,
			maxBuffer: PRINTED_MAX,
			timeout: TIME_MS,
			killSignal: "SIGKILL",
		});
		return stdout;
	} catch (error) {
		// A repository that went away gives the same code for its folder: the next list no longer has it.
		const missing = error instanceof Error && "code" in error && error.code === "ENOENT";
		throw new Refusal(missing ? "no-git" : "failed");
	}
}

/** A regular file in the output of `ls-files --stage`; a link and a submodule have other modes. */
const FILE = /^100\d{3} [0-9a-f]+ \d\t(.+)$/s;

/** The regular files that Git tracks in `root` and does not ignore, each path from the root. */
export async function trackedFiles(root: string): Promise<ReadonlySet<string>> {
	const [all, ignored] = await Promise.all([
		git(root, ["ls-files", "-z", "--cached", "--stage"]),
		// A file can be tracked and ignored: someone added it by force, or ignored it later.
		git(root, ["ls-files", "-z", "--cached", "--ignored", "--exclude-standard"]),
	]);
	const files = new Set(all.split("\0").flatMap((line) => FILE.exec(line)?.[1] ?? []));
	for (const path of ignored.split("\0")) files.delete(path);
	return files;
}

/** When the newest commit on a local branch of `root` was made, in milliseconds; 0: there is none. */
export async function lastUsed(root: string): Promise<number> {
	const args = ["for-each-ref", "--sort=-committerdate", "--count=1", "--format=%(committerdate:unix)", "refs/heads"];
	return Number((await git(root, args)).trim()) * 1000;
}
