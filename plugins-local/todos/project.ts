// The project of a folder on this computer: the main checkout of its Git repository, so that linked worktrees share one
// list. It reads the `.git` entries and starts no program: a repository can name programs that Git would run.

import { lstat, readFile, realpath } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

/** The project of `folder`; `folder` itself when it is in no repository or not on this computer. */
export async function projectOf(folder: string): Promise<string> {
	const start = await realpath(folder).catch(() => undefined);
	if (start === undefined) return folder;
	for (let at = start; ; at = dirname(at)) {
		const entry = join(at, ".git");
		const found = await lstat(entry).catch(() => undefined);
		if (found?.isDirectory()) return at === "/" ? start : at;
		// The `.git` of a linked worktree is a small file that names its folder in the main checkout.
		if (found?.isFile() && found.size <= 8_192) return mainOf(at, await readFile(entry, "utf8").catch(() => ""));
		if (dirname(at) === at) return start;
	}
}

/** The main checkout of the one at `checkout`, whose `.git` file has `text`; a submodule is a project of its own. */
function mainOf(checkout: string, text: string): string {
	const named = /^gitdir: (.+)$/m.exec(text)?.[1];
	if (named === undefined) return checkout;
	return /^(\/.+)\/\.git\/worktrees\/[^/]+$/.exec(resolve(checkout, named))?.[1] ?? checkout;
}
