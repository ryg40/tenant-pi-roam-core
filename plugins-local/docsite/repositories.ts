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
			for await (const { name, root } of clonesOf(folder)) roots.set(root, name);
		} catch {
			unread.push(folder);
		}
	}
	const clones = [...roots].map(([root, own]) => ({ name: folders.length > 1 ? withTilde(root) : own, root }));
	return { clones, unread };
}

/** Whether there is a clone in `folders`: stops at the first one. */
export async function hasClone(folders: readonly string[]): Promise<boolean> {
	for (const folder of folders) {
		try {
			for await (const _ of clonesOf(folder)) return true;
		} catch {
			// The next folder can still have one.
		}
	}
	return false;
}

/** The clones directly in `folder`, one by one, with the names of their own folders. */
async function* clonesOf(folder: string): AsyncGenerator<Clone> {
	const real = await realpath(folder);
	// A link is no folder here, so none leads out.
	for (const entry of await readdir(real, { withFileTypes: true })) {
		const root = join(real, entry.name);
		if (entry.isDirectory() && (await isClone(root))) yield { name: entry.name, root };
	}
}

async function isClone(root: string): Promise<boolean> {
	return (await lstat(join(root, ".git")).catch(() => undefined))?.isDirectory() === true;
}
