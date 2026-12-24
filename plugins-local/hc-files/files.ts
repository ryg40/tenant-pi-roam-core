// The files below a root: the check of each path, a folder's entries, a file's content, and the search by name. A path
// is resolved with its links first and must then still be below the root; what is opened is compared with it once more.

import { constants } from "node:fs";
import { type FileHandle, lstat, open, readdir, readlink, realpath, stat } from "node:fs/promises";
import { join } from "node:path";
import { isDotted, isSecret } from "./names.ts";
import type { Entry, FileRead, FoundRead, Hidden, ListingRead } from "./own.ts";
import { type Git, ignoredOf, LIST_MAX } from "./repository.ts";
import { Refusal } from "./run.ts";

/** The folder that a page shows: a repository, or a folder without one. */
export type Place = { readonly root: string; readonly git: Git | undefined };

/** The largest text and the largest picture that are shown. */
const TEXT_MAX = 1024 * 1024;
const PICTURE_MAX = 6 * 1024 * 1024;

/** The pictures that a browser shows, by the end of the name. An SVG is shown as a picture, so its scripts never run. */
const PICTURES: ReadonlyMap<string, string> = new Map([
	["png", "image/png"],
	["jpg", "image/jpeg"],
	["jpeg", "image/jpeg"],
	["gif", "image/gif"],
	["webp", "image/webp"],
	["avif", "image/avif"],
	["bmp", "image/bmp"],
	["ico", "image/x-icon"],
	["svg", "image/svg+xml"],
]);

/** The folders of the system whose files are no files of a disk: `/proc` tells the environment of each program. */
const SYSTEM = ["/proc", "/sys", "/dev", "/run"];

/** Whether the real path `path` is `folder` or lies below it. */
function isBelow(path: string, folder: string): boolean {
	return path === folder || path.startsWith(folder.endsWith("/") ? folder : `${folder}/`);
}

/** Whether `path` can be a path below a root: no part leads up, and none is empty. */
function isPlain(path: string): boolean {
	return !path.includes("\0") && path.split("/").every((part) => part !== "" && part !== "." && part !== "..");
}

/** The real path of `path` below the root, and that path as the root sees it (`""`: the root itself). */
async function resolved({ root }: Place, path: string): Promise<{ readonly real: string; readonly below: string }> {
	if (path !== "" && !isPlain(path)) throw new Refusal("outside");
	const real = await realpath(join(root, path)).catch((error: NodeJS.ErrnoException) => {
		throw new Refusal(error.code === "ENOENT" || error.code === "ENOTDIR" ? "gone" : "failed");
	});
	if (!isBelow(real, root) || SYSTEM.some((folder) => isBelow(real, folder))) throw new Refusal("outside");
	return { real, below: real === root ? "" : real.slice(root.endsWith("/") ? root.length : root.length + 1) };
}

/**
 * Whether the name `path` says that it holds secrets. Outside a repository that is also each hidden file, since no list
 * ignores them, and each file of a folder that is one of secrets itself, as `~/.ssh`.
 */
function namesSecret({ root, git }: Place, path: string): boolean {
	return isSecret(path) || (git === undefined && (isDotted(path) || isSecret(root)));
}

/** Which of `paths` are not shown, and why. */
export async function hiddenOf(place: Place, paths: readonly string[]): Promise<ReadonlyMap<string, Hidden>> {
	const { git } = place;
	const hidden = new Map<string, Hidden>();
	for (const path of paths) if (namesSecret(place, path)) hidden.set(path, "secret");
	if (git !== undefined) {
		const rest = paths.filter((path) => !hidden.has(path));
		const ignored = await ignoredOf(git, rest);
		for (const [path, why] of ignored) hidden.set(path, why);
	}
	return hidden;
}

/**
 * Why the real place `below`, which `path` led to, is not shown. Both names can say that it holds secrets. Git is asked
 * for the real one only: it judges no path that goes through a link.
 */
async function hiddenAt(place: Place, path: string, below: string): Promise<Hidden | undefined> {
	if (path !== "" && namesSecret(place, path)) return "secret";
	return below === "" ? undefined : (await hiddenOf(place, [below])).get(below);
}

/** The most entries of a folder that are listed. */
const ENTRIES_MAX = 2000;

/** The entries of the folder `path`; `.git` is no part of them. */
export async function entriesOf(place: Place, path: string): Promise<ListingRead> {
	const { real, below } = await resolved(place, path);
	if (!(await stat(real)).isDirectory()) throw new Refusal("no-folder");
	const inside = await hiddenAt(place, path, below);
	const all = (await readdir(real, { withFileTypes: true })).filter(({ name }) => name !== ".git");
	const entries = all
		.map(
			(entry): Omit<Entry, "hidden"> => ({
				name: entry.name,
				kind: entry.isDirectory() ? "folder" : entry.isFile() ? "file" : entry.isSymbolicLink() ? "link" : "other",
			}),
		)
		.sort(
			(a, b) =>
				Number(b.kind === "folder") - Number(a.kind === "folder") ||
				a.name.localeCompare(b.name, undefined, { numeric: true }),
		)
		.slice(0, ENTRIES_MAX);
	const pathOf = (name: string) => (below === "" ? name : `${below}/${name}`);
	const hidden = await hiddenOf(
		place,
		entries.map(({ name }) => pathOf(name)),
	);
	return {
		kind: "entries",
		entries: entries.map((entry) => ({ ...entry, hidden: inside ?? hidden.get(pathOf(entry.name)) ?? null })),
		cut: all.length > entries.length,
	};
}

/** The bytes of a file; `undefined` when it is larger than its limit. */
type Opened = { readonly stamp: string; readonly size: number; readonly bytes: Buffer | undefined };

/** The content of the file `path`; `same` when it is the one of `known`. */
export async function contentOf(
	place: Place,
	path: string,
	known: string,
): Promise<FileRead | { readonly kind: "same" }> {
	const { real, below } = await resolved(place, path);
	const why = await hiddenAt(place, path, below);
	if (why !== undefined) return { kind: "hidden", why };
	const type = PICTURES.get(/\.([^./]+)$/.exec(below)?.[1]?.toLowerCase() ?? "");
	const { stamp, size, bytes } = await openBelow(
		place,
		path,
		real,
		type === undefined ? TEXT_MAX : PICTURE_MAX,
		known,
	);
	if (stamp === known) return { kind: "same" };
	if (bytes === undefined) return { kind: "bytes", stamp, size, large: true };
	if (type !== undefined) return { kind: "picture", stamp, type, data: bytes.toString("base64"), size };
	const text = textIn(bytes);
	return text === undefined ? { kind: "bytes", stamp, size, large: false } : { kind: "text", stamp, text, size };
}

/**
 * The text of an untracked file for its diff, for a link the path that it names, as Git shows it; `undefined` for a file
 * that is no text or too large.
 */
export async function untrackedText(place: Place, path: string): Promise<string | undefined> {
	const named = join(place.root, path);
	if ((await lstat(named)).isSymbolicLink()) return await readlink(named);
	const { real, below } = await resolved(place, path);
	// It became a link since: it can lead to a file that is not shown.
	if (below !== path) throw new Refusal("moved");
	const { bytes } = await openBelow(place, path, real, TEXT_MAX, "");
	return bytes === undefined ? undefined : textIn(bytes);
}

/** `bytes` as UTF-8 text; `undefined` for other bytes. */
function textIn(bytes: Buffer): string | undefined {
	if (bytes.includes(0)) return undefined;
	try {
		return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
	} catch {
		return undefined;
	}
}

/** Opens the real path `real`, which `path` led to, and reads it unless its stamp is `known`. */
async function openBelow(place: Place, path: string, real: string, max: number, known: string): Promise<Opened> {
	const found = await lstat(real);
	// Nothing else is opened: a pipe would wait for its writer.
	if (!found.isFile()) throw new Refusal("no-file");
	const file = await open(real, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK).catch(() => {
		throw new Refusal("failed");
	});
	try {
		const { dev, ino, size, mtimeMs } = await file.stat();
		// A folder on the way can become a link between the check and the opening: then these are two files.
		const now = await resolved(place, path).then(({ real }) => lstat(real));
		if (now.dev !== dev || now.ino !== ino || !now.isFile()) throw new Refusal("moved");
		const stamp = `${ino}:${size}:${mtimeMs}`;
		return { stamp, size, bytes: stamp === known || size > max ? undefined : await bytesOf(file, max) };
	} finally {
		await file.close();
	}
}

/** At most `max` bytes: a file can grow while it is read. */
async function bytesOf(file: FileHandle, max: number): Promise<Buffer> {
	const chunks: Buffer[] = [];
	for await (const chunk of file.createReadStream({ end: max - 1, autoClose: false })) chunks.push(chunk);
	return Buffer.concat(chunks);
}

/** The names of all files below a root; `cut`: not all of them. */
export type Names = { readonly paths: readonly string[]; readonly cut: boolean };

/** The most files and the longest time of a walk through a folder without a repository. */
const WALK_FILES = 20_000;
const WALK_MS = 3000;

/** Every file that Git does not ignore, or a bounded walk without a repository. */
export async function namesOf({ root, git }: Place): Promise<Names> {
	if (git !== undefined) {
		const args = ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--deduplicate"];
		const { code, out, cut, error } = await git.run(args, LIST_MAX);
		if (code > 0 || (code < 0 && !cut)) throw new Refusal("failed", error);
		const paths = out.toString("utf8").split("\0");
		// The last one is empty, or a name that was cut.
		paths.pop();
		return { paths, cut };
	}
	const paths: string[] = [];
	const folders = [""];
	const end = performance.now() + WALK_MS;
	for (const folder of folders) {
		if (paths.length >= WALK_FILES || performance.now() > end) return { paths, cut: true };
		for (const entry of await readdir(join(root, folder), { withFileTypes: true }).catch(() => [])) {
			const path = folder === "" ? entry.name : `${folder}/${entry.name}`;
			if (entry.isFile()) paths.push(path);
			// Links are never followed, and the hidden folders are not shown anyway.
			else if (entry.isDirectory() && !entry.name.startsWith(".") && entry.name !== "node_modules")
				folders.push(path);
		}
	}
	return { paths, cut: false };
}

/** The most files that a search answers. */
const FOUND_MAX = 60;

/** The files whose paths have each word of `query`, a fit in the name before one in the folders, then the shorter path. */
export async function search(place: Place, { paths, cut }: Names, query: string): Promise<FoundRead> {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	const fits: { readonly path: string; readonly rank: number }[] = [];
	for (const path of words.length === 0 ? [] : paths) {
		const lower = path.toLowerCase();
		if (!words.every((word) => lower.includes(word))) continue;
		const name = lower.slice(lower.lastIndexOf("/") + 1);
		const rank = words.reduce(
			(sum, word) => sum + (name === word ? 0 : name.startsWith(word) ? 1 : name.includes(word) ? 2 : 4),
			0,
		);
		fits.push({ path, rank });
	}
	fits.sort((a, b) => a.rank - b.rank || a.path.length - b.path.length || (a.path < b.path ? -1 : 1));
	const shown = fits.slice(0, FOUND_MAX).map(({ path }) => path);
	const hidden = await hiddenOf(place, shown);
	return {
		kind: "found",
		files: shown.map((path) => ({ path, hidden: hidden.get(path) ?? null })),
		cut: cut || fits.length > FOUND_MAX,
	};
}
