// The read of one session file. `sessions.py` finds the file and reads it, on the machine of the terminal. While the agent
// names a file of this machine that `sessions.py` proved in the last minute, `local-session.mjs` reads the next parts
// without a program.
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

import { createHash } from "node:crypto";
import { closeSync, existsSync, fstatSync, openSync, readFileSync, readSync, realpathSync } from "node:fs";
import { parseObject } from "./lines.mjs";
import { checkLocalPath, OPEN_FLAGS, readLocalSession } from "./local-session.mjs";
import { exec } from "./programs.mjs";
import { Transcript } from "./transcript.mjs";

const READ_MS = 10_000;

/** How long an answer of the finder holds for the reads without it: a folder can move, and a second file can come. */
const PROOF_MS = 60_000;

/** Why a session file is no more the one of the reads. */
export const FILE_UNREAD = "the session file cannot be read";
export const FILE_CHANGED = "the session file changed";
const UNREAD_LINES = "the session has lines that the stream did not read yet";

/** The most bytes of the start of a file that `sessions.py` compares: less than 64 KiB, and one line of at most as much. */
const HEAD_BYTES = 2 * 65_536;

/** How long before `limit` the program of `sessionTimes` stops by itself: its start and its answer take this much. */
const TIMES_ROOM_MS = 300;

/** The Python text of `base` and the files `parts` of harnesses (`null`: none), then the call. It goes to `python3 -c`. */
export function pythonText(base, ...parts) {
	const files = [base, ...parts.filter((part) => part !== null)];
	const key = files.join(" ");
	let text = pythonTexts.get(key);
	if (text === undefined) {
		text = `${files.map((file) => readFileSync(new URL(file, import.meta.url), "utf8")).join("\n\n")}\n\nmain()\n`;
		pythonTexts.set(key, text);
	}
	return text;
}

/** One text for each of the two programs with the files that it got. */
const pythonTexts = new Map();

/**
 * One run of `sessions.py` for the session of `target` (`targetOf`): its answer, or `{ ok: false, error }`. The error can
 * name a path: it is for standard error only.
 */
async function readSession(target, options) {
	const { harness, machine } = target;
	const values = {
		agent: harness.kind,
		id: target.session,
		path: target.path,
		pid: target.pid,
		"shell-pid": target.shellPid,
		"created-ms": target.createdMs,
		cwd: target.cwd,
		"fg-cwd": target.foregroundCwd,
		...options,
	};
	const args = Object.entries(values).flatMap(([name, value]) => (value === null ? [] : [`--${name}=${value}`]));
	if (options.offset === undefined) args.push("--verify-only");
	try {
		const program = ["-I", "-c", pythonText("sessions.py", harness.finder)];
		const { stdout, stderr, code } = await exec("python3", [...program, ...args], { machine, limit: READ_MS });
		const error = stderr.trim().split("\n").at(-1) || `python3 ended with ${code}`;
		return parseObject(stdout) ?? { ok: false, error, retry: true };
	} catch (error) {
		return { ok: false, error: error.message, retry: true };
	}
}

/** Looks for the session file of `target`, and reads only its start. */
export const verifySession = (target) => readSession(target, {});

/**
 * When the session files of `targets` changed last, by the address: only of those that name the session that the agent
 * reported. The targets are on one machine, and one program reads them all. It gives what it has shortly before `limit` ms.
 */
export async function sessionTimes(targets, limit) {
	const sessions = targets.map(({ harness, session, path }) => ({ agent: harness.kind, id: session, path }));
	const program = ["-I", "-c", pythonText("sessions.py", ...new Set(targets.map(({ harness }) => harness.finder)))];
	const input = JSON.stringify({ seconds: (limit - TIMES_ROOM_MS) / 1000, sessions });
	try {
		const { machine } = targets[0];
		const { stdout } = await exec("python3", [...program, "--times"], { machine, limit: READ_MS, input });
		const times = parseObject(stdout)?.times ?? [];
		return new Map(targets.flatMap(({ address }, at) => (times[at] == null ? [] : [[address, times[at]]])));
	} catch {
		return new Map();
	}
}

/** Whether an answer names the file of the session that the agent reported, not a guess. */
export const isVerified = (answer) => answer.ok && answer.path !== null && !answer.guessed;

/** Reads one session file part by part. */
export class SessionReader {
	#harness;
	#keptTurns;
	#transcript;
	#path = null;
	#fileId = null;
	/** Whether the finder found `#path` by the session that the agent reported, not by a guess. */
	#proved = false;
	/** The last `mtimeNs:ctimeNs` of `#path`, or `null` when Python read it. */
	#stamp = null;
	/** The reported path of a Pi, which the finder found inside the session folders and not written yet. */
	#unwrittenPath = null;
	/** When the finder started for the last answer that was taken, on `performance.now()`. */
	#provedAt = -Infinity;
	/** The bytes of the file that the reads before took. */
	offset = 0;

	constructor(harness, keptTurns) {
		this.#harness = harness;
		this.#keptTurns = keptTurns;
		this.#transcript = new Transcript(harness, keptTurns);
	}

	get turns() {
		return this.#transcript.turns;
	}

	get model() {
		return this.#transcript.model;
	}

	get level() {
		return this.#transcript.level;
	}

	/** The item of the call with this ID in any turn that was read, or `null`. */
	call(id) {
		return this.#transcript.call(id);
	}

	/** The file of the reads before: `{ path, fileId }`, each `null` before the first one. */
	get file() {
		return { path: this.#path, fileId: this.#fileId };
	}

	/** The path whose changes wake the reads, or `null`: a guess and a hint are looked for again at each read. */
	watchPath(target) {
		return this.#proved && realPathOf(target.path) === this.#path ? this.#path : this.#unwrittenPath;
	}

	/**
	 * Reads the next part, for `take`; it changes nothing here. `ended`: the terminal has ended, so no agent runs that a
	 * guess could start from. The read then takes the file that the guess found before.
	 */
	async read(target, ended) {
		const named = target.machine === null && target.path !== null ? this.#readNamed(target) : null;
		if (named !== null) return named;
		const file = ended && target.session === null ? this.#path : null;
		const provedAt = performance.now();
		const answer = await readSession(target, {
			file,
			known: this.#path,
			"file-id": this.#fileId,
			offset: this.offset,
		});
		const other = answer.ok && (answer.path !== this.#path || answer.file_id !== this.#fileId || answer.reset);
		if (file !== null && other) {
			return {
				ok: true,
				path: file,
				file_id: this.#fileId,
				guessed: true,
				offset: this.offset,
				eof: true,
				lines: [],
			};
		}
		// Only the record of a Pi says where the file will be; the file of a hint can come in another folder.
		const awaited = target.machine === null && target.harness.needsPath && answer.ok && answer.path === null;
		return { ...answer, provedAt, unwrittenPath: awaited ? target.path : null };
	}

	/**
	 * The next part without the finder, while the path that the agent reported leads to the file that the finder proved, or
	 * while a Pi has not written it yet. `null`: the finder must look, also when its last answer is too old.
	 */
	#readNamed(target) {
		const check = checkLocalPath(target.path);
		if (check.kind === "error") return { ok: false, error: check.error };
		if (performance.now() - this.#provedAt >= PROOF_MS) return null;
		if (check.kind === "missing") {
			return this.#unwrittenPath === target.path ? { ok: true, path: null, unwrittenPath: target.path } : null;
		}
		if (!this.#proved || realPathOf(target.path) !== this.#path) return null;
		return readLocalSession({
			path: this.#path,
			expectedFileId: this.#fileId,
			offset: this.offset,
			lastStamp: this.#stamp,
			sessionId: target.session,
			headerMode: target.harness.finder === null ? "session" : "sessionId",
		});
	}

	/**
	 * Takes the answer of the last `read`: `{ error }`, or `{ found, guessed, replaced, more }`. `replaced`: the file is
	 * another one than before, or it started again, and so did the turns. `more`: one more part can be there.
	 */
	take(answer) {
		if (!answer.ok) return { error: answer.error };
		const { path, file_id: fileId = null, offset = 0, lines = [] } = answer;
		const replaced =
			answer.reset === true || (this.#path !== null && (path !== this.#path || fileId !== this.#fileId));
		if (replaced) this.#transcript = new Transcript(this.#harness, this.#keptTurns);
		this.#path = path;
		this.#fileId = fileId;
		this.#proved = isVerified(answer);
		this.#stamp = answer.stamp ?? null;
		this.#unwrittenPath = answer.unwrittenPath ?? null;
		this.#provedAt = answer.provedAt ?? this.#provedAt;
		this.offset = offset;
		this.#transcript.push(lines);
		return { found: path !== null, guessed: answer.guessed === true, replaced, more: answer.eof === false };
	}

	/**
	 * Why `file` is no more the file of the reads before, or `null`. `head`: the start that `verifySession` gave: lines may
	 * come at the end, and the line that names the session may not change. A file that was not there may not have come
	 * (only on this machine: another one takes no first prompt). `exact`: no line may have come either.
	 */
	async refusal(target, file, head, { exact = false } = {}) {
		if (file.path !== this.#path || file.fileId !== this.#fileId) return FILE_CHANGED;
		if (file.path === null) return existsSync(target.path) ? FILE_CHANGED : null;
		let size;
		if (target.machine === null) {
			size = sizeOnDisk(file, head);
		} else {
			const answer = await verifySession({ ...target, path: this.#path });
			if (!answer.ok) return FILE_UNREAD;
			const same = isVerified(answer) && answer.path === file.path && answer.file_id === file.fileId;
			size = same && answer.head.sha256 === head.sha256 ? answer.size : null;
		}
		if (size === null || size < Math.max(this.offset, head.bytes)) return FILE_CHANGED;
		return exact && size !== this.offset ? UNREAD_LINES : null;
	}
}

/** The real path of `path` on this machine, or `null` when it leads nowhere. */
function realPathOf(path) {
	try {
		return realpathSync(path);
	} catch {
		return null;
	}
}

/** The size of `file` on this machine from one open file with the start `head`, or `null` when it is another one. */
function sizeOnDisk({ path, fileId }, { bytes, sha256 }) {
	if (bytes < 1 || bytes > HEAD_BYTES) return null;
	let fd;
	try {
		// The finder gave the real path: another one now means a link on the way.
		if (realpathSync(path) !== path) return null;
		// Never follow symlinks and never wait for a writer, should a pipe have come in its place.
		fd = openSync(path, OPEN_FLAGS);
		const info = fstatSync(fd, { bigint: true });
		if (!info.isFile()) return null;
		const start = Buffer.alloc(bytes);
		let got = 0;
		while (got < bytes) {
			const n = readSync(fd, start, got, bytes - got, got);
			if (n === 0) break;
			got += n;
		}
		const same = `${info.dev}:${info.ino}` === fileId && got === bytes;
		return same && createHash("sha256").update(start).digest("hex") === sha256 ? Number(info.size) : null;
	} catch {
		return null;
	} finally {
		if (fd !== undefined) closeSync(fd);
	}
}
