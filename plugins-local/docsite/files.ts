// Reads one file of a repository. Its path must be in Git's list, and no link may be on the way: the real path must be
// the written one. What is opened is compared with that path once more.

import { constants } from "node:fs";
import { type FileHandle, lstat, open, realpath } from "node:fs/promises";
import { join } from "node:path";
import { Refusal } from "./refusal.ts";

/** A file of a repository that Git tracks. */
export type Place = { readonly root: string; readonly tracked: ReadonlySet<string>; readonly path: string };

/** What was read. `bytes` is `undefined` when the stamp is the one that the reader knows. */
export type Read = { readonly stamp: string; readonly bytes: Buffer | undefined };

/** The whole file at `place`, at most `max` bytes. */
export async function readWhole(place: Place, max: number, known = ""): Promise<Read> {
	return await opened(place, async (file, stamp, size) => {
		if (stamp === known) return { stamp, bytes: undefined };
		if (size > max) throw new Refusal("too-large");
		return { stamp, bytes: await bytesOf(file, max) };
	});
}

/** The first `max` bytes of the file at `place`. */
export async function readStart(place: Place, max: number, known: string): Promise<Read> {
	return await opened(place, async (file, stamp) => ({
		stamp,
		bytes: stamp === known ? undefined : await bytesOf(file, max),
	}));
}

/** Runs `read` on the open file at `place`. */
async function opened<T>(
	place: Place,
	read: (file: FileHandle, stamp: string, size: number) => Promise<T>,
): Promise<T> {
	const path = await realPath(place);
	// Without waiting: a pipe would wait for its writer.
	const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK).catch(() => {
		throw new Refusal("gone");
	});
	try {
		const found = await file.stat();
		// A folder on the way can become a link between the check and the opening: then these are two files.
		const now = await lstat(await realPath(place));
		if (now.dev !== found.dev || now.ino !== found.ino) throw new Refusal("outside");
		if (!found.isFile()) throw new Refusal("gone");
		return await read(file, `${found.ino}:${found.size}:${found.mtimeMs}`, found.size);
	} finally {
		await file.close();
	}
}

/** The path of `place` on the disk, which is the written one: else a link leads away from it. */
async function realPath({ root, tracked, path }: Place): Promise<string> {
	// The page sends the path, so it can be anything. Git's list has no `..` and no whole path.
	if (!tracked.has(path)) throw new Refusal("gone");
	const written = join(root, path);
	const real = await realpath(written).catch(() => {
		throw new Refusal("gone");
	});
	if (real !== written || !real.startsWith(`${root}/`)) throw new Refusal("outside");
	return real;
}

/** At most `max` bytes: a file can grow while it is read. */
async function bytesOf(file: FileHandle, max: number): Promise<Buffer> {
	const chunks: Buffer[] = [];
	for await (const chunk of file.createReadStream({ end: max - 1, autoClose: false })) chunks.push(chunk);
	return Buffer.concat(chunks);
}
