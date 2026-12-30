// Makes a worktree as Herdr's dialog does: plain `git worktree add`, with the repository's own configuration. So its
// hook `post-checkout` and its filters run. The owner's press on the shown folder and commit asks for it; everything
// before that press only reads.

import { lstat } from "node:fs/promises";
import { join } from "node:path";
import { commitOf, entriesOf } from "./checkouts.ts";
import { folderNameOf } from "./folder-name.ts";
import type { Added, AddOrder } from "./own.ts";
import { makePlace, placeOf } from "./project.ts";
import { Git, type Repository, WRITE_MS } from "./repository.ts";
import { environment, Refusal, runGit } from "./run.ts";

/** What Git and the programs that it starts here get of the Pi's environment: no secret of the Pi. */
const ENVIRONMENT = ["PATH", "HOME", "USER", "LOGNAME", "SHELL", "LANG", "TMPDIR", "XDG_CONFIG_HOME", "SSH_AUTH_SOCK"];

/** The most bytes of one name in a file system. */
const NAME_MAX = 255;

/** Makes the worktree that `order` names, when all that the page showed is still so. */
export async function add(
	{ path, branch, from }: AddOrder,
	repository: Repository,
	directory: string | undefined,
): Promise<Added> {
	const git = new Git(repository);
	await checkName(git, branch);
	if (directory === undefined) throw new Refusal("directory");
	const place = await placeOf(repository, directory);
	const target = join(place, folderNameOf(branch));
	if (target !== path) throw new Refusal("place-changed", target);

	const ref = `refs/heads/${branch}`;
	const now = await commitOf(git, ref);
	switch (from.kind) {
		case "new": {
			if (now !== undefined) throw new Refusal("branch-there", branch);
			const isStart = from.start === "HEAD" || /^refs\/(?:heads|remotes)\//.test(from.start);
			if (!isStart || (await commitOf(git, from.start)) !== from.commit) throw new Refusal("start-changed");
			break;
		}
		case "existing": {
			const holder = (await entriesOf(git)).find((entry) => entry.branch === branch);
			if (holder !== undefined) throw new Refusal("checked-out", holder.path);
			if (now !== from.commit) throw new Refusal(now === undefined ? "branch-gone" : "start-changed");
			break;
		}
		default:
			from satisfies never;
	}
	await makePlace(place);
	// Git would take an empty folder that is there. It can be someone's.
	if ((await lstat(target).catch(() => undefined)) !== undefined) throw new Refusal("folder-taken", target);

	// A commit in place of the start's name: so a new branch gets no upstream that the owner did not choose.
	const what = from.kind === "new" ? ["-b", branch, "--", target, from.commit] : ["--", target, branch];
	const ended = await runGit(["worktree", "add", ...what], {
		env: { ...environment(ENVIRONMENT), GIT_TERMINAL_PROMPT: "0" },
		cwd: repository.main,
		timeMs: WRITE_MS,
		maxBytes: 1024 * 1024,
	}).catch((error: unknown) => {
		if (error instanceof Refusal) return { code: -1, error: error.why === "timeout" ? "10 min" : error.message };
		throw error;
	});
	// Git ends with the hook's error, and the worktree is there all the same: the list says what is true.
	const made = (await entriesOf(git)).some((entry) => entry.path === target && entry.branch === branch);
	if (made)
		return { kind: "added", path: target, warning: ended.code === 0 ? "" : ended.error || `exit ${ended.code}` };
	const isLeft = from.kind === "new" && (await commitOf(git, ref)) !== undefined;
	throw new Refusal(isLeft ? "branch-only" : "failed", ended.error);
}

/** Refuses a name that Git takes for an option, for another branch or for no branch, and one too long for a folder. */
async function checkName(git: Git, branch: string): Promise<void> {
	const isPlain = !branch.startsWith("-") && branch !== "@" && Buffer.byteLength(folderNameOf(branch)) <= NAME_MAX;
	if (!isPlain) throw new Refusal("name", branch);
	// It answers the name that it understood: `@{-1}` is the branch before this one.
	const { code, out } = await git.run(["check-ref-format", "--branch", branch]);
	if (code !== 0 || out !== `${branch}\n`) throw new Refusal("name", branch);
}
