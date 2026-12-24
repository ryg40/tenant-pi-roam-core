// Finds what is in the folder of a worktree and what Git does not name: a removal would take it away without a word.
// Git passes over each `.git` below the root, new files in the folder of a submodule that is not checked out, sockets,
// folders that it cannot read, and with `core.ignoreCase` a second file whose name differs only in its case.

import type { Dirent } from "node:fs";
import { readdir } from "node:fs/promises";
import { join } from "node:path";

/**
 * The first path below `root` that is not in `named`: the tracked, changed and ignored files as Git gives them, where a
 * name with a slash at its end stands for a folder and all that it holds. An empty folder does not count.
 */
export async function unlistedIn(root: string, named: ReadonlySet<string>): Promise<string | undefined> {
	// Each folder ends with a slash, so the root is `""`.
	const waiting = [""];
	for (let folder = waiting.pop(); folder !== undefined; folder = waiting.pop()) {
		const held = await readdir(join(root, folder), { withFileTypes: true }).catch(
			(): Dirent[] | undefined => undefined,
		);
		if (held === undefined) return folder;
		for (const entry of held) {
			const path = folder + entry.name;
			if (entry.name === ".git") {
				// The one at the root is the worktree's own.
				if (folder !== "") return path;
			} else if (!entry.isDirectory()) {
				if (!named.has(path)) return path;
			} else if (!named.has(`${path}/`)) waiting.push(`${path}/`);
		}
	}
	return undefined;
}
