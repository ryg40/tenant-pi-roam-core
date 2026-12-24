// Files that only one process of this user can hold at a time. The chat bridge of the Herdr app makes the same files in
// the same folders, so the engine and the bridge see each other: every name, field and step here is shared with it.
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
	closeSync,
	constants,
	fstatSync,
	linkSync,
	lstatSync,
	mkdirSync,
	openSync,
	readFileSync,
	renameSync,
	unlinkSync,
	writeSync,
} from "node:fs";
import { userInfo } from "node:os";
import { dirname, join } from "node:path";

/** The codes of `linkSync` on a file system without hard links. */
const NO_HARD_LINKS = new Set(["EPERM", "ENOTSUP", "EOPNOTSUPP", "ENOSYS"]);

/**
 * The folder `name` of the claims, the same for each process of the user: the home comes from the user database, not
 * from `$HOME`, and it is no runtime folder, which comes and goes with the logins.
 */
export function claimFolder(name) {
	let home = "/nonexistent";
	try {
		home = userInfo().homedir || home;
	} catch {
		// No entry in the user database: no folder, so nothing can be claimed.
	}
	return join(home, ".local", "state", "herdr-app-claims", name);
}

/**
 * Takes the file `path`: `{ held, release }`, or the reason `taken` or `no_folder`. `stale(info, mark)` says whether the
 * file of another one (its `lstat` and its content, `null` when unreadable) counts no more, and `markAge` is the age in
 * ms from which a mark of a takeover counts no more.
 */
export function takeFile(path, stale, markAge, { dropMark }) {
	if (!privateFolder(dirname(path))) return "no_folder";
	const token = randomUUID();
	const make = () => create(path, { at: Date.now(), token });
	let ino;
	try {
		ino = make();
		if (ino === null && takeOver(path, stale, markAge, dropMark)) ino = make();
	} catch {
		return "no_folder";
	}
	if (ino === null) return "taken";
	const isOurs = (file) => {
		try {
			return lstatSync(file).ino === ino && readMark(file)?.token === token;
		} catch {
			return false;
		}
	};
	return {
		/** Whether the file is still this one. */
		held: () => isOurs(path),
		/**
		 * Gives the file back. It moves the file aside in one step and looks again: the file of another one that came in
		 * place in between is linked back, not deleted.
		 */
		release() {
			if (!isOurs(path)) return;
			const aside = `${path}.${token}.release`;
			try {
				renameSync(path, aside);
			} catch {
				return;
			}
			try {
				if (!isOurs(aside)) linkSync(aside, path);
			} catch {
				// Another one took it already.
			} finally {
				remove(aside);
			}
		},
	};
}

/** The folder and its parent, made when missing: folders of this user with no right for others, so nobody else can change a file. */
function privateFolder(path) {
	try {
		mkdirSync(path, { recursive: true, mode: 0o700 });
		return [dirname(path), path].every((folder) => {
			const info = lstatSync(folder);
			return info.isDirectory() && info.uid === process.getuid() && (info.mode & 0o077) === 0;
		});
	} catch {
		return false;
	}
}

/**
 * Makes `path` with `fields` and the mark of this process: its inode, or `null` when the file is there already. It is
 * written under another name and then linked, so nobody sees it without its content.
 */
function create(path, fields) {
	const text = `${JSON.stringify({ ...selfMark(), ...fields })}\n`;
	const temp = `${path}.${randomUUID()}.tmp`;
	try {
		const ino = writeNew(temp, text);
		try {
			linkSync(temp, path);
		} catch (error) {
			if (!NO_HARD_LINKS.has(error?.code)) throw error;
			// A reader counts a young file that it cannot read as held.
			return writeNew(path, text);
		}
		return ino;
	} catch (error) {
		if (error?.code === "EEXIST") return null;
		throw error;
	} finally {
		remove(temp);
	}
}

function writeNew(path, text) {
	const fd = openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
	try {
		writeSync(fd, text);
		return fstatSync(fd).ino;
	} catch (error) {
		remove(path);
		throw error;
	} finally {
		closeSync(fd);
	}
}

/**
 * Removes a stale file: one taker for each file (inode and time), by a mark that only one can make. A mark whose process
 * is gone, or that is too old, holds nothing, and the next one is tried. True when the stale file is gone.
 */
function takeOver(path, stale, markAge, dropMark) {
	let info;
	try {
		info = lstatSync(path);
	} catch (error) {
		return error?.code === "ENOENT";
	}
	const holder = readMark(path);
	if (!info.isFile() || !stale(info, holder)) return false;
	const stem = `${path}.${info.ino}-${Math.trunc(info.mtimeMs)}.takeover`;
	let mark;
	for (let n = 0; mark === undefined; n += 1) {
		const next = `${stem}.${n}`;
		if (create(next, { at: Date.now() }) !== null) {
			mark = next;
			break;
		}
		const other = readMark(next);
		// A taker that runs now, or one whose mark cannot be read yet: it takes the file.
		if ((other === null || !isGone(other)) && ageOf(next) < markAge) return false;
	}
	try {
		const again = lstatSync(path);
		if (again.ino !== info.ino || again.mtimeMs !== info.mtimeMs || readMark(path)?.token !== holder?.token)
			return false;
		unlinkSync(path);
		return true;
	} catch (error) {
		return error?.code === "ENOENT";
	} finally {
		if (dropMark) remove(mark);
	}
}

function ageOf(path) {
	try {
		return Date.now() - lstatSync(path).mtimeMs;
	} catch {
		return 0;
	}
}

function remove(path) {
	try {
		unlinkSync(path);
	} catch {
		// Gone already.
	}
}

function readMark(path) {
	try {
		return JSON.parse(readFileSync(path, "utf8"));
	} catch {
		return null;
	}
}

let self;

/** The PID and the start time of this process, read once. */
function selfMark() {
	self ??= { pid: process.pid, start: startOf(process.pid) };
	return self;
}

/** Whether the process of a mark is gone: none has its PID, or one with another start time. */
export function isGone({ pid, start }) {
	if (!Number.isSafeInteger(pid) || pid <= 0) return true;
	try {
		process.kill(pid, 0);
	} catch (error) {
		if (error?.code === "ESRCH") return true;
	}
	if (start == null) return false;
	const now = startOf(pid);
	return now !== null && now !== start;
}

/**
 * The start time of a process, or `null`: with the PID it names one process. Linux: field 22 of its `stat`. macOS: what
 * `ps` prints in one fixed language and time zone.
 */
function startOf(pid) {
	try {
		if (process.platform === "darwin") {
			const out = execFileSync("/bin/ps", ["-o", "lstart=", "-p", `${pid}`], {
				encoding: "utf8",
				env: { LC_ALL: "C", TZ: "UTC0" },
				stdio: ["ignore", "pipe", "ignore"],
				timeout: 2_000,
			});
			return out.trim().replace(/\s+/g, " ") || null;
		}
		const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
		return stat.slice(stat.lastIndexOf(")") + 2).split(" ")[19] ?? null;
	} catch {
		return null;
	}
}
