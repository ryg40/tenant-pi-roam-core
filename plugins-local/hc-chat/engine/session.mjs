// The read of one session file. `sessions.py` finds the file and reads it, on the machine of the terminal.
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

import { createHash } from "node:crypto";
import { closeSync, constants, existsSync, fstatSync, openSync, readFileSync, readSync } from "node:fs";
import { parseObject } from "./lines.mjs";
import { exec } from "./programs.mjs";
import { Transcript } from "./transcript.mjs";

const READ_MS = 10_000;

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
		return parseObject(stdout) ?? { ok: false, error };
	} catch (error) {
		return { ok: false, error: error.message };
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
	#transcript;
	#path = null;
	#fileId = null;
	/** The bytes of the file that the reads before took. */
	offset = 0;

	constructor(harness) {
		this.#harness = harness;
		this.#transcript = new Transcript(harness);
	}

	get turns() {
		return this.#transcript.turns;
	}

	get model() {
		return this.#transcript.model;
	}

	/** The file of the reads before: `{ path, fileId }`, each `null` before the first one. */
	get file() {
		return { path: this.#path, fileId: this.#fileId };
	}

	/**
	 * Reads the next part, for `take`; it changes nothing here. `ended`: the terminal has ended, so no agent runs that a
	 * guess could start from. The read then takes the file that the guess found before.
	 */
	async read(target, ended) {
		const file = ended && target.session === null ? this.#path : null;
		const answer = await readSession(target, {
			file,
			known: this.#path,
			"file-id": this.#fileId,
			offset: this.offset,
		});
		const other = answer.ok && (answer.path !== this.#path || answer.file_id !== this.#fileId || answer.reset);
		if (file === null || !other) return answer;
		return { ok: true, path: file, file_id: this.#fileId, guessed: true, offset: this.offset, eof: true, lines: [] };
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
		if (replaced) this.#transcript = new Transcript(this.#harness);
		this.#path = path;
		this.#fileId = fileId;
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

/** The size of `file` on this machine from one open file with the start `head`, or `null` when it is another one. */
function sizeOnDisk({ path, fileId }, { bytes, sha256 }) {
	if (bytes < 1 || bytes > HEAD_BYTES) return null;
	let fd;
	try {
		// No wait for a writer, should a pipe have come in its place.
		fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK);
		const info = fstatSync(fd, { bigint: true });
		const start = Buffer.alloc(bytes);
		const got = readSync(fd, start, 0, bytes, 0);
		const same = `${info.dev}:${info.ino}` === fileId && got === bytes;
		return same && createHash("sha256").update(start).digest("hex") === sha256 ? Number(info.size) : null;
	} catch {
		return null;
	} finally {
		if (fd !== undefined) closeSync(fd);
	}
}
