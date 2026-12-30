// Runs Git in the repository for operations, as the owner would: with its hooks, and with the name that Git has for them.

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { DocumentFailure } from "./document-failure.ts";

const start = promisify(execFile);

/** The longest time of a command: a hook can check much. */
const TIME_MS = 60_000;

const PRINTED_MAX = 8 * 1024 * 1024;

/** The last lines of what Git and a hook say: there they say why they stopped. */
const LINES_MAX = 8;
const WORDS_MAX = 450;

/** What `git <args>` prints in the folder `root`. Throws a `DocumentFailure` with the words of Git. A path in `args` is no pattern. */
export async function git(root: string, args: readonly string[]): Promise<string> {
	// Git and the hooks get no other variable of the Pi, so no key.
	const env = {
		PATH: process.env.PATH ?? "",
		HOME: process.env.HOME ?? "",
		XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME,
		LC_ALL: "C.UTF-8",
		GIT_TERMINAL_PROMPT: "0",
	};
	try {
		// This throws at once when `root` is no folder.
		const running = start("git", ["--literal-pathspecs", ...args], {
			...{ cwd: root, env, maxBuffer: PRINTED_MAX, timeout: TIME_MS },
		});
		// A hook that reads its input must not wait for it.
		running.child.stdin?.end();
		return (await running).stdout;
	} catch (error) {
		throw new DocumentFailure("git", wordsOf(error));
	}
}

function wordsOf(error: unknown): string {
	if (!(error instanceof Error)) return "";
	const { stdout, stderr, killed, code } = error as Error &
		Partial<Record<"stdout" | "stderr", string>> & {
			readonly killed?: boolean;
			readonly code?: number | string;
		};
	if (killed === true) return `no end after ${TIME_MS / 1000} s`;
	const said = (stderr ?? "").trim() || (stdout ?? "").trim() || `git ${code ?? ""}`.trim();
	return said.split("\n").slice(-LINES_MAX).join("\n").slice(-WORDS_MAX).toWellFormed();
}
