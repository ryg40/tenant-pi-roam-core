// Reads the next part of a session file that the agent names and the finder proved: opens with O_NOFOLLOW and O_NONBLOCK,
// checks regular file and realpath inside its session folder, keeps the byte/header/scan limits of `sessions.py`, and
// handles replacement (device:inode change), truncation, and partial lines without spawning Python.

import { closeSync, constants, fstatSync, lstatSync, openSync, readlinkSync, readSync } from "node:fs";
import { dirname, isAbsolute, relative, sep } from "node:path";
import { parseObject } from "./lines.mjs";

/** Byte limits matching `sessions.py`. */
const MAX_BYTES = 3 * 1024 * 1024;
const HEADER_MAX_BYTES = 65_536;
const HEADER_INITIAL_BYTES = 4_096;
const SCAN_CHUNK = 65_536;
const READ_DEADLINE_MS = 8_000;
const LINE_FEED = 0x0a;
const SKIPPED_LINE = JSON.stringify({ type: "chat_skipped" });

/** Safe read-only open flags: never follow symlinks and never block on a FIFO. */
export const OPEN_FLAGS = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);

/** Whether `target` lies strictly inside the canonical folder `folder`. */
function isInsideDir(target, folder) {
	const rel = relative(folder, target);
	return rel !== "" && rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

/**
 * Checks a reported `path` before each read: rejects symlinks and non-regular files at once (so a FIFO never blocks the
 * finder), and tells whether the path does not exist yet (`missing`).
 */
export function checkLocalPath(path) {
	let info;
	try {
		info = lstatSync(path, { bigint: true });
	} catch (error) {
		if (error?.code === "ENOENT") return { kind: "missing" };
		return { kind: "error", error: `The session file does not open: ${error?.message ?? error}` };
	}
	if (info.isSymbolicLink()) return { kind: "error", error: "The session file is a symbolic link." };
	if (!info.isFile()) return { kind: "error", error: "The session is no file." };
	return { kind: "file" };
}

/**
 * Reads the next complete JSONL lines of the file at the real path `path`, which the finder proved for `sessionId`.
 * Returns the same result shape as `sessions.py` (`{ ok: true, path, file_id, guessed, mtime_ms, size, reset, offset,
 * eof, lines }` or `{ ok: false, error }`), plus `stamp` (`mtimeNs:ctimeNs`) for fast unchanged-file checks. `null`: the
 * file is gone or names another session now, so the finder must look again.
 */
export function readLocalSession({ path, expectedFileId, offset, lastStamp, sessionId, headerMode }) {
	const opened = openSafeLocalFile(path);
	if (opened.kind === "missing") return null;
	if (opened.kind === "error") return { ok: false, error: opened.error };

	const { fd, info } = opened;
	try {
		const fileId = `${info.dev}:${info.ino}`;
		const size = Number(info.size);
		const mtimeMs = Number(info.mtimeNs / 1_000_000n);
		const stamp = `${info.mtimeNs}:${info.ctimeNs}`;
		const reset = expectedFileId !== fileId || offset > size;

		if (!reset && offset === size && lastStamp === stamp) {
			return {
				ok: true,
				path,
				file_id: fileId,
				guessed: false,
				mtime_ms: mtimeMs,
				size,
				reset: false,
				offset,
				eof: true,
				lines: [],
				stamp,
			};
		}

		if (!matchesSessionHeader(fd, size, sessionId, headerMode)) return null;

		const startOffset = reset ? 0 : offset;
		const next = readNextLines(fd, startOffset, size);
		if (next.error !== undefined) return { ok: false, error: next.error, retry: true };
		const eof = next.offset >= size || next.lines.length === 0;
		return {
			ok: true,
			path,
			file_id: fileId,
			guessed: false,
			mtime_ms: mtimeMs,
			size,
			reset,
			offset: next.offset,
			eof,
			lines: next.lines,
			stamp,
		};
	} catch (error) {
		return { ok: false, error: `The session file cannot be read: ${error?.message ?? error}` };
	} finally {
		closeSync(fd);
	}
}

/** Opens the real path `path` with `O_NOFOLLOW | O_NONBLOCK`; the open file must be a regular one in the folder of `path`. */
function openSafeLocalFile(path) {
	let fd;
	try {
		fd = openSync(path, OPEN_FLAGS);
	} catch (error) {
		if (error?.code === "ENOENT") return { kind: "missing" };
		return { kind: "error", error: `The session file does not open: ${error?.message ?? error}` };
	}

	try {
		const info = fstatSync(fd, { bigint: true });
		if (!info.isFile()) {
			closeSync(fd);
			return { kind: "error", error: "The session is no file." };
		}
		if (info.size > BigInt(Number.MAX_SAFE_INTEGER)) {
			closeSync(fd);
			return { kind: "error", error: "The session file is too large." };
		}
		if (process.platform === "linux") {
			let fdPath = null;
			try {
				fdPath = readlinkSync(`/proc/self/fd/${fd}`);
			} catch {
				fdPath = null;
			}
			if (fdPath !== null) {
				const clean = info.nlink === 0n && fdPath.endsWith(" (deleted)") ? fdPath.slice(0, -10) : fdPath;
				if (!isInsideDir(clean, dirname(path))) {
					closeSync(fd);
					return { kind: "error", error: "The session file is outside the session folder." };
				}
			}
		}
		return { kind: "open", fd, info };
	} catch (error) {
		closeSync(fd);
		return { kind: "error", error: `The session file cannot be inspected: ${error?.message ?? error}` };
	}
}

function readAt(fd, buf, pos, length) {
	let total = 0;
	while (total < length) {
		const n = readSync(fd, buf, total, length - total, pos + total);
		if (n === 0) break;
		total += n;
	}
	return total;
}

/** Verifies that the opened file header still names `sessionId`, within `HEADER_MAX_BYTES`. */
function matchesSessionHeader(fd, size, sessionId, headerMode) {
	if (size <= 0) return false;
	if (headerMode === "session") {
		const cap = Math.min(HEADER_MAX_BYTES, size);
		const slice = readPrefix(fd, cap, true);
		const nl = slice.indexOf(LINE_FEED);
		const line = (nl === -1 ? slice : slice.subarray(0, nl)).toString("utf8");
		const row = parseObject(line);
		return row !== null && row.type === "session" && row.id === sessionId;
	}
	// Matches scanning lines from offset 0 while cumulative bytes read before a line < HEADER_MAX_BYTES.
	const cap = Math.min(2 * HEADER_MAX_BYTES, size);
	const slice = readPrefix(fd, cap, false);
	let pos = 0;
	while (pos < slice.length && pos < HEADER_MAX_BYTES) {
		const nl = slice.indexOf(LINE_FEED, pos);
		const end = nl === -1 ? Math.min(slice.length, pos + HEADER_MAX_BYTES) : Math.min(nl, pos + HEADER_MAX_BYTES);
		const line = slice.subarray(pos, end).toString("utf8");
		const row = parseObject(line);
		if (row === null) return false;
		if (Object.hasOwn(row, "sessionId")) return row.sessionId === sessionId;
		pos = nl === -1 ? slice.length : nl + 1;
	}
	return false;
}

/** Reads up to `cap` bytes from offset 0, stopping at 4 KiB if an early line already settles the header. */
function readPrefix(fd, cap, stopAtFirstLine) {
	const first = Math.min(HEADER_INITIAL_BYTES, cap);
	const small = Buffer.allocUnsafe(first);
	const got = readAt(fd, small, 0, first);
	const head = small.subarray(0, got);
	if (got < first || first === cap) return head;
	if (stopAtFirstLine && head.includes(LINE_FEED)) return head;
	if (!stopAtFirstLine) {
		let pos = 0;
		for (let nl = head.indexOf(LINE_FEED, pos); nl !== -1; nl = head.indexOf(LINE_FEED, pos)) {
			const row = parseObject(head.subarray(pos, nl).toString("utf8"));
			if (row === null || Object.hasOwn(row, "sessionId")) return head;
			pos = nl + 1;
		}
	}
	const full = Buffer.allocUnsafe(cap);
	head.copy(full, 0);
	const rest = readAt(fd, full.subarray(got), got, cap - got);
	return full.subarray(0, got + rest);
}

/** Reads complete UTF-8 lines from `offset`, up to `MAX_BYTES`, matching `sessions.py:next_lines`. */
function readNextLines(fd, offset, size) {
	if (offset >= size) return { lines: [], offset };
	const deadline = performance.now() + READ_DEADLINE_MS;
	const want = Math.min(MAX_BYTES, size - offset);
	const buf = Buffer.allocUnsafe(want);
	const got = readAt(fd, buf, offset, want);
	const chunk = buf.subarray(0, got);
	const lastNl = chunk.lastIndexOf(LINE_FEED);
	if (lastNl !== -1) {
		const end = lastNl + 1;
		const lines = [];
		let pos = 0;
		for (let nl = chunk.indexOf(LINE_FEED, pos); nl !== -1 && nl < end; nl = chunk.indexOf(LINE_FEED, pos)) {
			const text = chunk.subarray(pos, nl).toString("utf8").trim();
			if (text !== "") lines.push(text);
			pos = nl + 1;
		}
		return { lines, offset: offset + end };
	}
	if (got < MAX_BYTES) return { lines: [], offset };
	// Single line longer than `MAX_BYTES`: scan forward to its line feed and emit `chat_skipped`.
	const scan = Buffer.allocUnsafe(SCAN_CHUNK);
	let at = offset + got;
	while (at < size) {
		if (performance.now() > deadline) return { error: "The read of the session took too long." };
		const n = readSync(fd, scan, 0, Math.min(SCAN_CHUNK, size - at), at);
		if (n === 0) break;
		const nl = scan.subarray(0, n).indexOf(LINE_FEED);
		if (nl !== -1) return { lines: [SKIPPED_LINE], offset: at + nl + 1 };
		at += n;
	}
	return { lines: [], offset };
}
