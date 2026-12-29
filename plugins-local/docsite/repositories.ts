// The repositories: the clones that lie directly in the configured folders. A worktree has a file `.git` in the place of
// the folder, so it does not count: its documents are those of its clone.

import { lstat, readdir, realpath } from "node:fs/promises";
import { join } from "node:path";
import { withTilde } from "./config.ts";

/**
 * A repository: its name in an address, and its real folder. With one configured folder the name is that of its own
 * folder. With more it is the whole folder: a short name could lead to another clone when clones come and go.
 */
export type Clone = { readonly name: string; readonly root: string };

/** The clones in `folders`, and which of these folders cannot be read. */
export async function clonesIn(
	folders: readonly string[],
): Promise<{ readonly clones: readonly Clone[]; readonly unread: readonly string[] }> {
	const roots = new Map<string, string>();
	const unread: string[] = [];
	for (const folder of folders) {
		try {
			const real = await realpath(folder);
			// A link is no folder here, so none leads out.
			for (const entry of await readdir(real, { withFileTypes: true }))
				if (entry.isDirectory() && (await isClone(join(real, entry.name))))
					roots.set(join(real, entry.name), entry.name);
		} catch {
			unread.push(folder);
		}
	}
	const clones = [...roots].map(([root, own]) => ({ name: folders.length > 1 ? withTilde(root) : own, root }));
	return { clones, unread };
}

async function isClone(root: string): Promise<boolean> {
	return (await lstat(join(root, ".git")).catch(() => undefined))?.isDirectory() === true;
}
