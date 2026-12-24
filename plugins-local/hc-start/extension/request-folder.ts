// The folder where agents leave their requests and wait for the answers. The Herdr app and the chat page of Pi Roam read
// and answer there too, so the place, the names and the modes are those of Herdr:
//
//   <id>.json          the record of a question, written again while it waits, and once more when it is over
//   <id>.answer.json   the answer: only the first writer makes it
//   <id>.receipt.json  what became of the answer
//
// From the extension of the chat pane of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

import { randomBytes } from "node:crypto";
import {
	closeSync,
	fsyncSync,
	linkSync,
	lstatSync,
	mkdirSync,
	openSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	type Stats,
	writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";

/** The part of a file name after the ID of the request. */
type Part = "" | ".answer" | ".receipt";

const RECORD = /^(req_[0-9a-f]{32})\.json$/;

/** All files of this folder, also a temporary one that a killed program left. */
const ANY_FILE = /^(?:req_[0-9a-f]{32}(?:\.answer|\.receipt)?\.json|\.tmp\.req_[0-9a-f]{32}\.\d+\.[0-9a-f]{8})$/;

/** The largest file that a reader takes. */
const MAX_BYTES = 16_384;

/** How long a file stays. */
const KEEP_MS = 3_600_000;

/**
 * The folder, made when it is not there. Each step asks for it once, as other programs can change it: throws when a part
 * of its path is a link or no folder, or when somebody else can read it. The home folder itself is not checked.
 */
export function openFolder(): string {
	const own = process.env.HERDR_CHAT_REQUESTS_DIR?.trim();
	if (own && (!isAbsolute(own) || own.split("/").includes(".."))) throw new Error("no absolute path");
	const parts = own ? own.split("/").filter(Boolean) : [".local", "state", "herdr-app", "chat-requests"];
	let path = own ? "/" : homedir();
	for (const part of parts) {
		path = join(path, part);
		mkdirSync(path, { mode: 0o700, recursive: true });
		if (!lstatSync(path).isDirectory()) throw new Error("a link, or no folder");
	}
	if (!isPrivate(lstatSync(path))) throw new Error("not private");
	return path;
}

/** Makes a new file, whole and in one step. Throws when it is there already. */
export function writeNew(folder: string, id: string, part: Part, value: object): void {
	write(folder, id, part, value, (fd, from, to) => {
		fsyncSync(fd);
		linkSync(from, to);
	});
}

/** Writes the record of a request again. It waits for no disk: such a record counts for some seconds only. */
export function replace(folder: string, id: string, value: object): void {
	write(folder, id, "", value, (_fd, from, to) => renameSync(from, to));
}

/** Whether the file is there. */
export function exists(folder: string, id: string, part: Part): boolean {
	return lstatSync(join(folder, `${id}${part}.json`), { throwIfNoEntry: false }) !== undefined;
}

/**
 * The JSON object in the file. `undefined`: there is none, as another program wrote it, and only a private file of this
 * user counts. Throws when the file cannot be read, so that nobody takes it for one that is not there.
 */
export function readObject(folder: string, id: string, part: Part): Readonly<Record<string, unknown>> | undefined {
	const path = join(folder, `${id}${part}.json`);
	const info = lstatSync(path, { throwIfNoEntry: false });
	if (!info?.isFile() || !isPrivate(info) || info.size > MAX_BYTES) return undefined;
	let text: string;
	try {
		text = readFileSync(path, "utf8");
	} catch (error) {
		// Another agent removed it meanwhile.
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
		throw error;
	}
	try {
		const value: unknown = JSON.parse(text);
		return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : undefined;
	} catch {
		return undefined;
	}
}

/** The records of all agents. Throws when one cannot be read. */
export function records(folder: string): Readonly<Record<string, unknown>>[] {
	return readdirSync(folder)
		.map((name) => RECORD.exec(name)?.[1])
		.map((id) => (id === undefined ? undefined : readObject(folder, id, "")))
		.filter((record) => record !== undefined);
}

/** Removes the files that nobody reads any more. */
export function prune(folder: string): void {
	for (const name of readdirSync(folder).filter((name) => ANY_FILE.test(name))) {
		const path = join(folder, name);
		const info = lstatSync(path, { throwIfNoEntry: false });
		if (info?.isFile() && Date.now() - info.mtimeMs > KEEP_MS) rmSync(path, { force: true });
	}
}

/** Writes a temporary file, and `put` gives it its name. */
function write(
	folder: string,
	id: string,
	part: Part,
	value: object,
	put: (fd: number, from: string, to: string) => void,
): void {
	const text = `${JSON.stringify(value)}\n`;
	if (Buffer.byteLength(text) > MAX_BYTES) throw new Error("too long for the readers of this folder");
	const temporary = join(folder, `.tmp.${id}.${process.pid}.${randomBytes(4).toString("hex")}`);
	const fd = openSync(temporary, "wx", 0o600);
	try {
		writeFileSync(fd, text);
		put(fd, temporary, join(folder, `${id}${part}.json`));
	} finally {
		closeSync(fd);
		rmSync(temporary, { force: true });
	}
}

function isPrivate({ uid, mode }: Stats): boolean {
	return uid === process.getuid?.() && (mode & 0o077) === 0;
}
