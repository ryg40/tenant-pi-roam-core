// The live terminals of hc's local core, over its Unix socket (as `plugins-local/hc-start/core.ts`). A direct connection
// never starts a core; the `hc` program does.

import { existsSync, readFileSync } from "node:fs";
import { readlink } from "node:fs/promises";
import { createConnection } from "node:net";
import { homedir } from "node:os";

/** A JSON object whose members are not known. */
type Json = { readonly [member: string]: unknown };

const json = (value: unknown): Json => (typeof value === "object" && value !== null ? (value as Json) : {});
const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** A live terminal of this computer, and the folders in which its shell and its program are. */
export type Terminal = { readonly address: string; readonly name: string; readonly folders: readonly string[] };

/** Where the core of this account listens, by hc's own variables. */
function corePath(): string {
	const { HC_SOCKET, HC_SESSION, XDG_RUNTIME_DIR, XDG_STATE_HOME } = process.env;
	if (HC_SOCKET) return HC_SOCKET;
	const session = HC_SESSION || "default";
	if (XDG_RUNTIME_DIR) return `${XDG_RUNTIME_DIR}/herdr-core/${session}.sock`;
	// Without a runtime folder, as on macOS, hc listens in its state folder. It stays there when the runtime folder comes
	// later, and core.lock says so. Any other place in that file can belong to another hc by now.
	const state = `${XDG_STATE_HOME || `${homedir()}/.local/state`}/herdr-core/${session}`;
	const own = `${state}/${session}.sock`;
	const stayed = existsSync(`${state}/core.lock`) && readFileSync(`${state}/core.lock`, "utf8") === own;
	const runtime = `/run/user/${process.getuid?.() ?? 0}`;
	return stayed || !existsSync(runtime) ? own : `${runtime}/herdr-core/${session}.sock`;
}

const ANSWER_MS = 5_000;

/** The longest answer that is read: more is no list of a core. */
const ANSWER_MAX = 64 * 1024 * 1024;

/** The live terminals of this computer; none while no core runs. Throws without a list, or without a folder of one. */
export async function liveTerminals(): Promise<Terminal[]> {
	const answer = await listed();
	if (answer === undefined) return [];
	const { terminals } = json(answer.result);
	if (!Array.isArray(terminals)) throw new Error("hc gave no list of terminals");
	const live = terminals.map(json).filter(({ state, address }) => state === "live" && !text(address).includes("/"));
	return await Promise.all(
		live.map(async (record) => {
			const foreground = json(record.foreground);
			const program = text(json(record.status).app) || text(foreground.name);
			const folders = [text(record.cwd), text(foreground.cwd)].filter((folder) => folder.startsWith("/"));
			return {
				address: text(record.address),
				name: text(record.title).trim() || text(record.name) || program,
				folders: folders.length > 0 ? folders : [await folderOf(record)],
			};
		}),
	);
}

/** The folder of a terminal whose record has none, by its process, as Herdr reads it. Only Linux has this link. */
async function folderOf({ address, pid }: Json): Promise<string> {
	const folder = typeof pid === "number" ? await readlink(`/proc/${pid}/cwd`).catch(() => "") : "";
	if (!folder.startsWith("/")) throw new Error(`hc does not say where the terminal ${text(address)} works`);
	return folder;
}

/** The answer to `terminal.list`; `undefined`: no core listens. */
function listed(): Promise<Json | undefined> {
	const { promise, resolve, reject } = Promise.withResolvers<Json | undefined>();
	const socket = createConnection(corePath());
	const late = setTimeout(() => reject(new Error("hc gave no answer")), ANSWER_MS);
	const chunks: Buffer[] = [];
	let size = 0;
	socket.on("connect", () =>
		socket.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "terminal.list", params: {} })}\n`),
	);
	socket.on("data", (chunk) => {
		chunks.push(chunk);
		size += chunk.length;
		if (size > ANSWER_MAX) return reject(new Error("hc gave too long an answer"));
		if (!chunk.includes(10)) return;
		const lines = Buffer.concat(chunks).toString("utf8").split("\n");
		chunks.splice(0, chunks.length, Buffer.from(lines.pop() ?? ""));
		try {
			const answer = lines.map((line) => json(JSON.parse(line))).find(({ id }) => id === 1);
			if (answer !== undefined) resolve(answer);
		} catch {
			reject(new Error("hc gave an answer that this plugin cannot read"));
		}
	});
	socket.on("error", (error: NodeJS.ErrnoException) =>
		error.code === "ENOENT" || error.code === "ECONNREFUSED" ? resolve(undefined) : reject(error),
	);
	socket.on("close", () => reject(new Error("hc closed the connection")));
	return promise.finally(() => {
		clearTimeout(late);
		socket.destroy();
	});
}
