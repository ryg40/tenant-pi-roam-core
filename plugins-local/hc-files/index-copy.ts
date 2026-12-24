// A copy of a repository's index for the time of one read. `git diff` writes the index again when a file has a new time
// and the same content, and takes `index.lock` for it, also with `--no-optional-locks`: an agent's `git add` fails then.
// With `GIT_INDEX_FILE` on a copy, the lock and the write stay in the plugin's own temporary folder.

import { constants, createWriteStream, rmSync } from "node:fs";
import {
	type FileHandle,
	mkdir,
	mkdtemp,
	open,
	readdir,
	readFile,
	rm,
	stat,
	utimes,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { runGit } from "./git-run.ts";
import { Refusal } from "./run.ts";

/** The largest index that is copied: one of some millions of files. */
const INDEX_MAX = 512 * 1024 * 1024;

/** The copy at `file`; `remove` takes it away. */
export type IndexCopy = { readonly file: string; readonly remove: () => Promise<void> };

/** The folders of the copies that are there now. */
const folders = new Set<string>();

/** Takes the copies away when the server ends: a read that still runs then does not come to its own end. */
function removeAll(): void {
	for (const folder of folders) rmSync(folder, { recursive: true, force: true });
}

/** Copies the index of `gitDir`. A repository without one gets a name without a file, which Git takes in the same way. */
export async function copyIndex(gitDir: string): Promise<IndexCopy> {
	// Only the user of the Pi can open it.
	const folder = await mkdtemp(join(tmpdir(), "hc-files-index-")).catch((error: NodeJS.ErrnoException) => {
		throw new Refusal("failed", `temporary folder: ${error.code}`);
	});
	// The process has this listener only while there is a copy, so none stays from a version of the plugin that is gone.
	if (folders.size === 0) process.on("exit", removeAll);
	folders.add(folder);
	const remove = async () => {
		await rm(folder, { recursive: true, force: true });
		folders.delete(folder);
		if (folders.size === 0) process.off("exit", removeAll);
	};
	try {
		const file = join(folder, "index");
		const index = await open(
			join(gitDir, "index"),
			constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
		).catch((error: NodeJS.ErrnoException) => {
			if (error.code === "ENOENT") return undefined;
			throw new Refusal("failed", `index: ${error.code}`);
		});
		if (index !== undefined) {
			await copied(index, file).finally(() => index.close());
			await joined(gitDir, folder, file);
		}
		return { file, remove };
	} catch (error) {
		await remove();
		throw error;
	}
}

async function copied(index: FileHandle, file: string): Promise<void> {
	const found = await index.stat();
	if (!found.isFile()) throw new Refusal("failed", "the index is no regular file");
	if (found.size > INDEX_MAX) throw new Refusal("too-large");
	// Git replaces its index by a rename, so an open one never changes.
	if (found.size > 0)
		await pipeline(
			index.createReadStream({ end: found.size - 1, autoClose: false }),
			createWriteStream(file, { mode: 0o600 }),
		);
	await keepTime(file, found.mtimeMs);
}

/**
 * Gives the copy the time of the index: Git looks into a file that is as new as the index, since a change in the same
 * moment does not show in its times. Whole seconds, never later than the index: then it looks into more files.
 */
async function keepTime(file: string, mtimeMs: number): Promise<void> {
	const seconds = Math.floor(mtimeMs / 1000);
	await utimes(file, seconds, seconds);
}

/**
 * Makes one file of a split index. Git finds the shared part beside the repository's index only, and gives it a new time
 * with each read. So a repository of the plugin, with nothing but the copies, joins them.
 */
async function joined(gitDir: string, folder: string, file: string): Promise<void> {
	const shared = (await readdir(gitDir)).filter((name) => /^sharedindex\.[0-9a-f]{40,64}$/.test(name));
	if (shared.length === 0) return;
	const bytes = await readFile(file);
	const part = shared.find((name) => bytes.includes(Buffer.from(name.slice("sharedindex.".length), "hex")));
	if (part === undefined) return;
	const own = join(folder, "git");
	for (const name of ["objects", "refs"]) await mkdir(join(own, name), { recursive: true });
	await writeFile(join(own, "HEAD"), "ref: refs/heads/none\n");
	const source = await open(join(gitDir, part), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
	await copied(source, join(own, part)).finally(() => source.close());
	const { mtimeMs } = await stat(file);
	const { code, error } = await runGit(["update-index", "--no-split-index", "--force-write-index"], {
		env: { GIT_DIR: own, GIT_WORK_TREE: own, GIT_INDEX_FILE: file, GIT_CONFIG_NOSYSTEM: "1" },
		cwd: folder,
		maxBytes: 8192,
	});
	if (code !== 0) throw new Refusal("failed", `split index: ${error}`);
	await keepTime(file, mtimeMs);
}
