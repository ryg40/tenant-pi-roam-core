// Safe reading and atomic writing of `<project>/.local/NOTES.md`. Enforces the 500,000-byte wire limit, ensures
// `.local/.gitignore` covers the note and its temporary files without modifying an existing one, refuses symbolic
// links, non-plain files and hard links, compares the base digest before writing, preserves owner/group/mode, and
// replaces the file atomically, under a lock that all Pi servers on this computer take.

import { createHash, randomUUID } from "node:crypto";
import { type BigIntStats, constants, type Stats } from "node:fs";
import { access, lstat, mkdir, open, realpath, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import { errnoCode, type Refused, readSafeFile, refused } from "./fs-safe.ts";
import { isFolder, NOTE_MAX_BYTES, type NoteSnapshot, overLimitBytes, type SaveResult } from "./own.ts";

/** Folder inside a project holding the note. */
export const LOCAL_DIR = ".local";

/** Note file name inside `.local`. */
export const NOTE_FILE = "NOTES.md";

// `/.NOTES.md.*.tmp` in `.local/.gitignore` covers this name too.
const LOCK_FILE = ".NOTES.md.lock.tmp";
const LOCK_WAIT_MS = 2_000;
const LOCK_RETRY_MS = 10;
const SQLITE_BUSY = 5;

const IGNORE_LINES = ["/.gitignore", "/NOTES.md", "/.NOTES.md.*.tmp"] as const;
const IGNORE_ALL = new Set(["*", "/*", "**"]);
const GITIGNORE_BYTES = Buffer.from(`${IGNORE_LINES.join("\n")}\n`, "utf8");

type CheckedNote =
	| { readonly kind: "absent" }
	| { readonly kind: "present"; readonly text: string; readonly stamp: string; readonly stats: Stats }
	| Refused;

const diskOf = (note: Exclude<CheckedNote, Refused>) =>
	note.kind === "present"
		? { exists: true, text: note.text, stamp: note.stamp }
		: { exists: false, text: "", stamp: null };
const stampOf = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");

/** Lightweight metadata key for `project`, `.local`, and `NOTES.md` at nanosecond precision (no file read). */
export async function metaKeyOf(project: string): Promise<string> {
	const localDir = join(project, LOCAL_DIR);
	const [proj, dir, file] = await Promise.all([
		lstat(project, { bigint: true }).catch(() => undefined),
		lstat(localDir, { bigint: true }).catch(() => undefined),
		lstat(join(localDir, NOTE_FILE), { bigint: true }).catch(() => undefined),
	]);
	const part = (s: BigIntStats | undefined) =>
		s === undefined ? "-" : `${s.dev}:${s.ino}:${s.mode}:${s.nlink}:${s.size}:${s.mtimeNs}:${s.ctimeNs}`;
	return `${part(proj)}|${part(dir)}|${part(file)}`;
}

/** Reads `<project>/.local/NOTES.md` with all safety checks, creating nothing when absent. */
export async function readNote(project: string): Promise<NoteSnapshot> {
	const dirProblem = await checkProjectDir(project);
	if (dirProblem !== undefined) return dirProblem;
	const localProblem = await checkLocalDir(join(project, LOCAL_DIR));
	if (localProblem === "absent") return { kind: "ok", exists: false, text: "", stamp: null };
	if (localProblem !== undefined) return localProblem;
	const checked = await readCheckedNote(join(project, LOCAL_DIR, NOTE_FILE));
	return checked.kind === "refused" ? checked : { kind: "ok", ...diskOf(checked) };
}

/**
 * Atomically writes `text` to `<project>/.local/NOTES.md` only when the current file's digest matches `expected`
 * (`null` when absent). Ensures `.local/.gitignore` covers the note and temporary files before writing any temp file.
 */
export async function writeNote(project: string, text: string, expected: string | null): Promise<SaveResult> {
	if (!text.isWellFormed()) return refused("not-utf8");
	const over = overLimitBytes(text);
	if (over !== undefined) return refused("too-large", String(over));
	const nextBytes = Buffer.from(text, "utf8");

	const dirProblem = await checkProjectDir(project);
	if (dirProblem !== undefined) return dirProblem;

	const localDir = join(project, LOCAL_DIR);
	const notesPath = join(localDir, NOTE_FILE);
	const localProblem = await checkLocalDir(localDir);
	if (localProblem !== undefined && localProblem !== "absent") return localProblem;

	const current: CheckedNote = localProblem === "absent" ? { kind: "absent" } : await readCheckedNote(notesPath);
	if (current.kind === "refused") return current;
	if ((current.kind === "present" ? current.stamp : null) !== expected)
		return { kind: "conflict", current: diskOf(current) };

	if (current.kind === "present") {
		if ((current.stats.mode & 0o222) === 0) return refused("read-only");
		const code = await access(notesPath, constants.W_OK).then(() => undefined, errnoCode);
		if (code !== undefined) return refused(code === "EACCES" || code === "EROFS" ? "read-only" : "io", code);
	}

	const ignoreProblem = await ensureLocalGitignore(localDir, localProblem === "absent");
	if (ignoreProblem !== undefined) return ignoreProblem;

	return await replaceNote(localDir, notesPath, nextBytes, current.kind === "present" ? current.stats : undefined);
}

/** Checks that `project` still exists as a plain directory and is its own real path (not a symbolic link). */
export async function checkProjectDir(project: string): Promise<Refused | undefined> {
	if (!isFolder(project)) return refused("not-found");
	try {
		const info = await lstat(project);
		if (info.isSymbolicLink()) return refused("project-symlink");
		if (!info.isDirectory()) return refused("not-directory");
		return (await realpath(project)) === project ? undefined : refused("project-symlink");
	} catch (error) {
		const code = errnoCode(error);
		return code === "ENOENT" || code === "ENOTDIR" ? refused("not-found") : refused("io", code);
	}
}

async function checkLocalDir(localDir: string): Promise<Refused | "absent" | undefined> {
	try {
		const info = await lstat(localDir);
		if (info.isSymbolicLink()) return refused("local-symlink");
		return info.isDirectory() ? undefined : refused("local-not-directory");
	} catch (error) {
		const code = errnoCode(error);
		return code === "ENOENT" ? "absent" : refused("io", code);
	}
}

async function ensureLocalGitignore(localDir: string, createDir: boolean): Promise<Refused | undefined> {
	if (createDir) {
		const mkErr = await mkdir(localDir).then(
			() => undefined,
			(error: unknown) => (errnoCode(error) === "EEXIST" ? undefined : errnoCode(error)),
		);
		if (mkErr !== undefined) return refused("io", mkErr);
		const dirProblem = await checkLocalDir(localDir);
		if (dirProblem !== undefined) return dirProblem === "absent" ? refused("io", "ENOENT") : dirProblem;
	}

	const ignorePath = join(localDir, ".gitignore");
	const existing = await validateGitignore(ignorePath);
	if (existing !== "absent") return existing;

	// Create only when absent so an existing `.local/.gitignore` is never changed.
	let created = false;
	try {
		const handle = await open(
			ignorePath,
			constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0),
			0o644,
		);
		created = true;
		try {
			await handle.writeFile(GITIGNORE_BYTES);
			await handle.sync();
		} finally {
			await handle.close();
		}
		return undefined;
	} catch (error) {
		const code = errnoCode(error);
		if (code === "EEXIST" && !created) {
			const raced = await validateGitignore(ignorePath);
			return raced === "absent" ? refused("gitignore-refused", "ENOENT") : raced;
		}
		if (created) await rm(ignorePath, { force: true }).catch(() => {});
		return refused("gitignore-refused", code);
	}
}

async function validateGitignore(ignorePath: string): Promise<Refused | "absent" | undefined> {
	const read = await readSafeFile(ignorePath, NOTE_MAX_BYTES);
	if (read.kind === "absent") return "absent";
	if (read.kind === "refused") return refused("gitignore-refused", read.reason === "io" ? read.detail : read.reason);
	if (read.stats.nlink > 1) return refused("gitignore-refused", "file-hardlinks");
	const covered = new Set<string>();
	for (const raw of read.text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
		if (raw.startsWith("!")) covered.clear();
		else if (IGNORE_ALL.has(raw)) for (const line of IGNORE_LINES) covered.add(line);
		else if ((IGNORE_LINES as readonly string[]).includes(raw)) covered.add(raw);
	}
	const missing = IGNORE_LINES.filter((line) => !covered.has(line));
	return missing.length === 0 ? undefined : refused("gitignore-missing", missing.join(" "));
}

async function readCheckedNote(notesPath: string): Promise<CheckedNote> {
	const read = await readSafeFile(notesPath, NOTE_MAX_BYTES);
	if (read.kind !== "ok") return read;
	if (read.stats.nlink > 1) return refused("file-hardlinks");
	const over = overLimitBytes(read.text);
	if (over !== undefined) return refused("too-large", String(over));
	return { kind: "present", text: read.text, stamp: stampOf(read.bytes), stats: read.stats };
}

async function replaceNote(
	localDir: string,
	target: string,
	bytes: Uint8Array,
	old: Stats | undefined,
): Promise<SaveResult> {
	let fresh: string | undefined;
	try {
		const dirInfo = await lstat(localDir);
		if (dirInfo.isSymbolicLink()) return refused("local-symlink");
		if (!dirInfo.isDirectory()) return refused("local-not-directory");
		fresh = join(localDir, `.${NOTE_FILE}.${randomUUID()}.tmp`);
		const file = await open(
			fresh,
			constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0),
			0o600,
		);
		try {
			await file.writeFile(bytes);
			if (old !== undefined) {
				const created = await file.stat();
				if (created.uid !== old.uid || created.gid !== old.gid) await file.chown(old.uid, old.gid);
				await file.chmod(old.mode & 0o777);
			}
			await file.sync();
		} finally {
			await file.close();
		}

		const ready = fresh;
		const result = await underNoteLock(localDir, async (): Promise<SaveResult> => {
			// Re-check `target` right before rename so a concurrent outside edit or symlink swap is caught.
			const now = await lstat(target).catch((error: unknown) => {
				if (errnoCode(error) === "ENOENT") return undefined;
				throw error;
			});
			const unchanged =
				old === undefined
					? now === undefined
					: now !== undefined &&
						!now.isSymbolicLink() &&
						now.isFile() &&
						now.nlink === 1 &&
						now.dev === old.dev &&
						now.ino === old.ino &&
						now.size === old.size &&
						now.mtimeMs === old.mtimeMs &&
						now.ctimeMs === old.ctimeMs;
			if (!unchanged) {
				const rechecked = await readCheckedNote(target);
				return rechecked.kind === "refused" ? rechecked : { kind: "conflict", current: diskOf(rechecked) };
			}
			await rename(ready, target);
			return { kind: "saved", stamp: stampOf(bytes) };
		});
		if (result.kind !== "saved") await rm(fresh, { force: true }).catch(() => {});
		return result;
	} catch (error) {
		if (fresh !== undefined) await rm(fresh, { force: true }).catch(() => {});
		const code = errnoCode(error);
		if (code === "ELOOP") return refused("local-symlink");
		if (code === "ENOTDIR") return refused("local-not-directory");
		return refused(code === "EACCES" || code === "EROFS" ? "read-only" : "io", code);
	}
}

/**
 * Runs `act` while no other Pi server on this computer is between its last check and its rename for this note. SQLite's
 * lock on an empty file does it: Node has no other lock that the system frees when its owner dies. The file stays there,
 * because deleting it would let two servers lock two different files. Where the lock cannot be had at all (the lock file
 * of another user, a file system without locks, something else than our empty file under its name, which SQLite could
 * change), `act` runs with its own check only.
 */
async function underNoteLock(localDir: string, act: () => Promise<SaveResult>): Promise<SaveResult> {
	const path = join(localDir, LOCK_FILE);
	const info = await lstat(path).catch(() => undefined);
	if (info !== undefined && !(info.isFile() && info.size === 0 && info.nlink === 1)) return await act();
	let lock: DatabaseSync | undefined;
	try {
		for (const end = Date.now() + LOCK_WAIT_MS; ; ) {
			try {
				lock ??= new DatabaseSync(path, { timeout: 0 });
				// The journal in memory: beside the lock file it would have a name that `.local/.gitignore` does not cover.
				lock.exec("PRAGMA journal_mode = MEMORY; BEGIN EXCLUSIVE");
				break;
			} catch (error) {
				// Trust boundary: an error of `node:sqlite` is untyped.
				const busy = error instanceof Error && "errcode" in error && error.errcode === SQLITE_BUSY;
				if (!busy) break;
				if (Date.now() >= end) return refused("io", "BUSY");
				await delay(LOCK_RETRY_MS);
			}
		}
		return await act();
	} finally {
		lock?.close();
	}
}
