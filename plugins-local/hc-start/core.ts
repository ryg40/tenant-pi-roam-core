// Calls to hc's local core over its Unix socket: one JSON text per line. A direct connection never starts a core; the
// `hc` program does.

import { existsSync, readFileSync } from "node:fs";
import { createConnection } from "node:net";
import { homedir } from "node:os";
import type { LostWhy } from "./own.ts";

/** A JSON object whose members are not known. */
export type Json = { readonly [member: string]: unknown };

/** `value` as an object; one without members when it is something else. */
export function json(value: unknown): Json {
	return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : {};
}

/** `value` as a text; `""` when it is something else. */
export function text(value: unknown): string {
	return typeof value === "string" ? value : "";
}

/** `value` as a list; an empty one when it is something else. */
export function list(value: unknown): readonly unknown[] {
	return Array.isArray(value) ? value : [];
}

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

/** The core gave no answer: whether the call had an effect is not known, except for `no-core`. */
export class CoreLost extends Error {
	readonly why: LostWhy;

	constructor(why: LostWhy, message: string) {
		super(message);
		this.why = why;
	}
}

/** The core's own refusal of a call, with its word for it (`not_found`, `spawn_failed`, `conflict`, ...). */
export class CoreRefusal extends Error {
	readonly kind: string;

	constructor(kind: string, message: string) {
		super(message);
		this.kind = kind;
	}
}

/** Calls a method of the core. */
export type Call = (method: string, params: object, timeoutMs?: number) => Promise<Json>;

/** How long an answer may take. */
const ANSWER_MS = 10_000;

/** The longest answer that is read: more is no message of a core. */
const MAX_ANSWER = 64 * 1024 * 1024;

/** Runs `work` with a connection of its own, which ends with it. */
export async function withCore<T>(work: (call: Call) => Promise<T>): Promise<T> {
	const socket = createConnection(corePath());
	const answers = new Map<number, { resolve: (result: Json) => void; reject: (error: Error) => void }>();
	let lost: CoreLost | undefined;
	let lastId = 0;
	let unread: Buffer[] = [];
	let size = 0;
	const end = (error: CoreLost) => {
		lost ??= error;
		socket.destroy();
		for (const { reject } of answers.values()) reject(lost);
		answers.clear();
	};
	const read = (line: string) => {
		const { id, result, error } = json(JSON.parse(line));
		const answer = answers.get(id as number);
		if (answer === undefined) return;
		answers.delete(id as number);
		if (error === undefined) return answer.resolve(json(result));
		const { message, data } = json(error);
		answer.reject(new CoreRefusal(text(json(data).kind) || text(json(error).kind), text(message)));
	};
	socket.on("data", (bytes) => {
		let rest = bytes;
		try {
			for (let at = rest.indexOf(10); at >= 0; at = rest.indexOf(10)) {
				const line = Buffer.concat([...unread, rest.subarray(0, at)]).toString();
				unread = [];
				size = 0;
				rest = rest.subarray(at + 1);
				read(line);
			}
		} catch (error) {
			return end(new CoreLost("protocol", String(error)));
		}
		unread.push(rest);
		size += rest.length;
		if (size > MAX_ANSWER) end(new CoreLost("protocol", `an answer of more than ${MAX_ANSWER} bytes`));
	});
	socket.on("error", (error: NodeJS.ErrnoException) => {
		const absent = error.code === "ENOENT" || error.code === "ECONNREFUSED";
		end(new CoreLost(absent ? "no-core" : "ended", error.message));
	});
	socket.on("close", () => end(new CoreLost("ended", "the core closed the connection")));
	try {
		return await work((method, params, timeoutMs = ANSWER_MS) => {
			if (lost !== undefined) return Promise.reject(lost);
			const id = ++lastId;
			const { promise, resolve, reject } = Promise.withResolvers<Json>();
			const late = setTimeout(() => end(new CoreLost("silent", `no answer to ${method}`)), timeoutMs);
			answers.set(id, { resolve, reject });
			socket.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
			return promise.finally(() => clearTimeout(late));
		});
	} finally {
		end(new CoreLost("ended", "closed here"));
	}
}

/**
 * The id of the computer that has the name `machine` now: another one can get that name. `null`: this one, without a
 * call. `undefined`: none that is connected, or hc gives no id, and then nobody can tell two of them apart.
 */
export async function coreOf(call: Call, machine: string | null): Promise<string | null | undefined> {
	if (machine === null) return null;
	const { machines } = await call("machine.list", {});
	const now = list(machines)
		.map(json)
		.find(({ name, state }) => name === machine && state === "connected");
	return text(now?.id) || undefined;
}

/** Refuses when another computer than `core` (`coreOf`, asked before) has the name `machine` now, or nobody can tell. */
export async function checkCore(call: Call, machine: string | null, core: string | null | undefined): Promise<void> {
	if (core !== null && (core === undefined || (await coreOf(call, machine)) !== core))
		throw new CoreRefusal("machine_replaced", "another computer can have the name of this machine now");
}

/** What a program that ran without a terminal printed. */
export type Ran = { readonly code: number; readonly stdout: string; readonly stderr: string };

/** Runs `argv` on `machine` (`null`: here) without a terminal and without a shell, in the core's environment. */
export async function runOn(
	call: Call,
	machine: string | null,
	argv: readonly string[],
	seconds: number,
): Promise<Ran> {
	const params = { argv, on: machine, timeout: seconds, ...(machine === null ? { cwd: homedir() } : {}) };
	const { code, stdout, stderr } = await call("machine.exec", params, (seconds + 5) * 1000);
	const decoded = (value: unknown) => Buffer.from(text(value), "base64").toString("utf8");
	return { code: typeof code === "number" ? code : -1, stdout: decoded(stdout), stderr: decoded(stderr) };
}
