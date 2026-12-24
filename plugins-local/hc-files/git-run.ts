// Starts `git` with what holds for each of its commands: a small environment, no transport, and a limit on its memory.

import { environment, type Ran, Refusal, run } from "./run.ts";

/** What each command has in its environment. */
export const ENVIRONMENT = {
	GIT_OPTIONAL_LOCKS: "0",
	GIT_NO_LAZY_FETCH: "1",
	// No transport is allowed.
	GIT_ALLOW_PROTOCOL: "",
	GIT_TERMINAL_PROMPT: "0",
	GIT_PAGER: "cat",
	LC_ALL: "C",
};

/**
 * Sets the limit and becomes `git`: a repository can make Git read a file that never ends. 1 GiB of data (`-d`, in KiB)
 * leaves out the packs, which Git maps and does not copy. A system without this limit runs Git without it.
 */
const LIMITED = 'ulimit -d 1048576 2>/dev/null; exec git "$@"';

/** What the shell answers when there is no `git`. */
const NOT_FOUND = 127;

/** Runs `git <args>` in `cwd`; `env` comes on top of the environment that each command has. */
export async function runGit(
	args: readonly string[],
	options: {
		readonly env: Readonly<Record<string, string>>;
		readonly cwd: string;
		readonly maxBytes: number;
		readonly input?: string;
	},
): Promise<Ran> {
	// The text of the shell is constant, and the arguments are only its parameters.
	const ran = await run("/bin/sh", ["-c", LIMITED, "git", ...args], "no-git", {
		...options,
		name: "git",
		env: { ...environment(["PATH"]), ...ENVIRONMENT, ...options.env },
	});
	if (ran.code === NOT_FOUND) throw new Refusal("no-git");
	return ran;
}
