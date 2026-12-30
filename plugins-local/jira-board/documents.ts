// The documents of a repository: the Markdown files of its last commit. They are read out of Git and not out of the
// folder, so nothing that is ignored, not committed or behind a link can come along.

import { type ChildProcessWithoutNullStreams, execFile, spawn } from "node:child_process";
import { realpath } from "node:fs/promises";
import { promisify } from "node:util";
import { type Passage, piecesOf, type Reader } from "./passages.ts";

const start = promisify(execFile);

/** A longer file is no document that a person wrote. */
const BYTES_MAX = 1024 * 1024;

/** The most that Git may say to one question. */
const ANSWER_MAX = 64 * 1024 * 1024;

/** The branches at the server of a repository that a teammate has, the first one that is there. */
const SHARED = ["refs/remotes/origin/HEAD", "refs/remotes/origin/main", "refs/remotes/origin/master", "@{upstream}"];

/** A repository can name programs in its configuration that Git would start: this one starts none. */
const SAFE = ["-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null", "-c", "log.showSignature=false"];

/** Git gets no variable of the server but these. It fetches nothing that a partial clone left out. */
const environment = () => ({
	PATH: process.env.PATH ?? "",
	HOME: process.env.HOME ?? "",
	GIT_OPTIONAL_LOCKS: "0",
	GIT_NO_LAZY_FETCH: "1",
	GIT_TERMINAL_PROMPT: "0",
});

async function git(folder: string, args: readonly string[], signal: AbortSignal): Promise<string> {
	const options = { cwd: folder, env: environment(), maxBuffer: ANSWER_MAX, signal };
	return (await start("git", [...SAFE, ...args], options)).stdout;
}

/** The top folder of the repository that `folder` is in; `undefined`: it is in none. */
export async function repositoryAt(folder: string, signal: AbortSignal): Promise<string | undefined> {
	try {
		return await realpath((await git(folder, ["rev-parse", "--show-toplevel"], signal)).replace(/\n$/, ""));
	} catch {
		signal.throwIfAborted();
		return undefined;
	}
}

/** Reads the documents. */
export const DOCUMENTS: Reader = { kind: "document", read: documentsOf };

async function* documentsOf(folder: string, signal: AbortSignal): AsyncGenerator<Passage> {
	const own = await filesOf(folder, "HEAD", signal);
	const shared = await sharedFiles(folder, signal);
	const blobs = new Blobs(folder, signal);
	try {
		for (const [path, blob] of own) {
			const text = await blobs.read(blob);
			const there = shared.get(path);
			const sharedText = there === undefined || there === blob ? undefined : await blobs.read(there);
			for (const piece of piecesOf(text)) {
				const isShared = there === blob || (sharedText?.includes(piece.text) ?? false);
				yield { kind: "document", path, date: "", ...piece, isShared };
			}
		}
	} finally {
		blobs.end();
	}
}

/** The Markdown files of `commit` with their blobs. */
async function filesOf(folder: string, commit: string, signal: AbortSignal): Promise<Map<string, string>> {
	const files = new Map<string, string>();
	for (const row of (await git(folder, ["ls-tree", "-r", "-l", "-z", "--full-tree", commit], signal)).split("\0")) {
		// A link and a repository inside this one have other modes.
		const [, blob, size, path] = /^100\d{3} blob ([0-9a-f]+) +(\d+)\t([\s\S]+)$/.exec(row) ?? [];
		if (blob === undefined || path === undefined || !/\.(?:md|mdx|markdown)$/i.test(path)) continue;
		if (Number(size) <= BYTES_MAX) files.set(path, blob);
	}
	return files;
}

async function sharedFiles(folder: string, signal: AbortSignal): Promise<ReadonlyMap<string, string>> {
	for (const branch of SHARED) {
		const files = await filesOf(folder, branch, signal).catch(() => undefined);
		signal.throwIfAborted();
		if (files !== undefined) return files;
	}
	return new Map();
}

/** The day of the last commit that changed the document at `path`. */
export async function dayOf(folder: string, path: string, signal: AbortSignal): Promise<string> {
	return (await git(folder, ["log", "-1", "--format=%cs", "HEAD", "--", `:(top,literal)${path}`], signal)).trim();
}

/** Reads blobs one after the other from one Git: one program for each of a thousand files would take minutes. */
class Blobs {
	readonly #git: ChildProcessWithoutNullStreams;
	readonly #chunks: AsyncIterator<Buffer>;
	#rest: Buffer = Buffer.alloc(0);

	constructor(folder: string, signal: AbortSignal) {
		this.#git = spawn("git", [...SAFE, "cat-file", "--batch"], { cwd: folder, env: environment(), signal });
		// Its end shows as an answer that is too short.
		this.#git.on("error", () => {});
		this.#git.stdin.on("error", () => {});
		this.#git.stderr.resume();
		this.#chunks = this.#git.stdout[Symbol.asyncIterator]();
	}

	async read(blob: string): Promise<string> {
		this.#git.stdin.write(`${blob}\n`);
		let end = this.#rest.indexOf(10);
		for (; end < 0; end = this.#rest.indexOf(10)) await this.#more();
		const size = Number(/ blob (\d+)$/.exec(this.#rest.subarray(0, end).toString())?.[1]);
		if (!Number.isSafeInteger(size)) throw new Error("jira-board: Git did not give a document");
		// A line end follows the text.
		const from = end + 1;
		while (this.#rest.length < from + size + 1) await this.#more();
		const text = this.#rest.subarray(from, from + size).toString("utf8");
		this.#rest = this.#rest.subarray(from + size + 1);
		return text;
	}

	async #more(): Promise<void> {
		const next = await this.#chunks.next();
		if (next.done) throw new Error("jira-board: Git ended early");
		this.#rest = Buffer.concat([this.#rest, next.value]);
	}

	end(): void {
		this.#git.kill();
	}
}
