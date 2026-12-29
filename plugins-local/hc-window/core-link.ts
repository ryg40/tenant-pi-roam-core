// One connection to hc's local core over its Unix socket: JSON-RPC calls and the event stream, in the framed form.
// The plain form (one JSON text per line) answers no call after `events.subscribe`. A direct connection never starts a
// core; the `hc` program does (`hc connect`, `hc server status`), and here only `core-start.ts` lets it.

import { existsSync, readFileSync } from "node:fs";
import { createConnection, type Socket } from "node:net";
import { homedir } from "node:os";
import type { LostWhy } from "./own.ts";
import { json, text } from "./wire.ts";

/** Where the core of this account listens, by hc's own variables. */
export function corePath(): string {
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

/** Why a link ended, with the words of the cause for the log. */
export class LinkLost extends Error {
	readonly why: LostWhy;

	constructor(why: LostWhy, message: string) {
		super(message);
		this.why = why;
	}
}

/** The core's own refusal of a call, with its word for it (`conflict`, `not_found`, ...). The link stays. */
export class CoreRefusal extends Error {
	readonly kind: string;

	constructor(kind: string, message: string) {
		super(message);
		this.kind = kind;
	}
}

/** The form of the protocol that this file speaks (`hello`'s `generation`). */
const GENERATION = 1;

/** How long an answer may take: a core that is slower counts as silent. */
const ANSWER_MS = 10_000;

/** What the core may send on the event stream before it waits for more credit. */
const CREDIT = 1024 * 1024;

/** The longest frame and the longest line of the event stream that are read: more is no message of a core. */
const MAX_FRAME = 64 * 1024 * 1024;

/** A frame's head: the channel (u32), the kind (u8), the length of the body (u32), little endian. */
const HEAD = 9;
const DATA = 0;
const GRANT = 1;
const CLOSE = 2;

/** An open connection. Every failure ends it as a whole: each call and each `wait` rejects with the `LinkLost`. */
export class CoreLink {
	/** The local core's name and id. */
	name = "";
	id = "";
	readonly #socket: Socket;
	readonly #end: (error: LinkLost) => void;
	readonly #onEvent: (message: unknown) => void;
	readonly #answers = new Map<number, { resolve: (result: unknown) => void; reject: (error: Error) => void }>();
	/** The `wait`s that go on. */
	readonly #waits = new Set<(error: LinkLost) => void>();
	#lastId = 0;
	#framed = false;
	#unread: Buffer = Buffer.alloc(0);
	/** The unfinished last line of each channel. */
	readonly #lines = new Map<number, Buffer>();
	/** The channel of the current subscription. */
	#events: number | undefined;
	/** While a subscription waits for its answer: the messages of other channels, one of which is the new one. */
	#early: { readonly channel: number; readonly message: unknown }[] | undefined;
	#over: LinkLost | undefined;

	/** Connects to the core at `path` and says hello; `onEvent` gets each message of the event stream. */
	static async open(path: string, onEvent: (message: unknown) => void, signal?: AbortSignal): Promise<CoreLink> {
		const link = new CoreLink(createConnection(path), onEvent, signal);
		try {
			const hello = json(await link.call("hello", { framed: true }));
			if (hello.generation !== GENERATION) throw new LinkLost("protocol", `generation ${String(hello.generation)}`);
			const { name, id } = json(hello.core);
			if (typeof name === "string") link.name = name;
			if (typeof id === "string") link.id = id;
			return link;
		} catch (error) {
			link.close();
			throw error;
		}
	}

	private constructor(socket: Socket, onEvent: (message: unknown) => void, signal: AbortSignal | undefined) {
		this.#socket = socket;
		this.#onEvent = onEvent;
		const stop = () => this.close();
		this.#end = (error) => {
			if (this.#over !== undefined) return;
			this.#over = error;
			signal?.removeEventListener("abort", stop);
			socket.destroy();
			for (const answer of this.#answers.values()) answer.reject(error);
			this.#answers.clear();
			for (const reject of this.#waits) reject(error);
			this.#waits.clear();
		};
		socket.on("data", (bytes) => this.#read(bytes));
		socket.on("error", (error: NodeJS.ErrnoException) => {
			const absent = error.code === "ENOENT" || error.code === "ECONNREFUSED";
			this.#end(new LinkLost(absent ? "no-core" : "ended", error.message));
		});
		socket.on("close", () => this.#end(new LinkLost("ended", "the core closed the connection")));
		if (signal?.aborted) this.close();
		else signal?.addEventListener("abort", stop, { once: true });
	}

	/** Ends the connection. */
	close(): void {
		this.#end(new LinkLost("ended", "closed here"));
	}

	/**
	 * Resolves after `ms`; rejects at once when the connection ends. A race against one promise of the link's end would
	 * keep a reaction for each wait until that end.
	 */
	wait(ms: number): Promise<void> {
		if (this.#over !== undefined) return Promise.reject(this.#over);
		const { promise, resolve, reject } = Promise.withResolvers<void>();
		const timer = setTimeout(() => {
			this.#waits.delete(stop);
			resolve();
		}, ms);
		const stop = (error: LinkLost) => {
			clearTimeout(timer);
			reject(error);
		};
		this.#waits.add(stop);
		return promise;
	}

	/** Calls `method`; no answer in time ends the link. */
	call(method: string, params: object): Promise<unknown> {
		return this.#ask(method, params, (error) => this.#end(error));
	}

	/** Calls `method`, which the core may hand on to a slow machine: no answer in time fails this call alone. */
	callFar(method: string, params: object): Promise<unknown> {
		return this.#ask(method, params, () => {});
	}

	/** The call itself fails in every case; `onLate` is for what else ends with it. */
	#ask(method: string, params: object, onLate: (error: LinkLost) => void): Promise<unknown> {
		if (this.#over !== undefined) return Promise.reject(this.#over);
		const id = ++this.#lastId;
		const { promise, resolve, reject } = Promise.withResolvers<unknown>();
		const late = setTimeout(() => {
			const error = new LinkLost("silent", `no answer to ${method}`);
			this.#answers.delete(id);
			reject(error);
			onLate(error);
		}, ANSWER_MS);
		this.#answers.set(id, { resolve, reject });
		const line = Buffer.from(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
		if (this.#framed) this.#send(0, DATA, line);
		else this.#socket.write(line);
		return promise.finally(() => clearTimeout(late));
	}

	/** Starts a new event stream in place of the last one. Its answer, the snapshot, goes to `onSnapshot` before its events. */
	async subscribe(onSnapshot: (answer: unknown) => void): Promise<void> {
		this.#early = [];
		const answer = await this.call("events.subscribe", {});
		const { channel } = json(answer);
		if (typeof channel !== "number") throw new LinkLost("protocol", "events.subscribe names no channel");
		const last = this.#events;
		this.#events = channel;
		if (last !== undefined) this.#send(last, CLOSE, Buffer.alloc(0));
		this.#grant(channel, CREDIT);
		onSnapshot(answer);
		const early = this.#early;
		this.#early = undefined;
		for (const old of this.#lines.keys()) if (old !== channel) this.#lines.delete(old);
		for (const one of early) if (one.channel === channel) this.#onEvent(one.message);
	}

	#read(bytes: Buffer): void {
		this.#unread = this.#unread.length === 0 ? bytes : Buffer.concat([this.#unread, bytes]);
		try {
			if (!this.#framed && !this.#readHello()) return;
			while (this.#over === undefined && this.#readFrame());
		} catch (error) {
			this.#end(error instanceof LinkLost ? error : new LinkLost("protocol", String(error)));
		}
	}

	/** The answer to `hello` is a line; frames follow it at once. */
	#readHello(): boolean {
		const end = this.#unread.indexOf(10);
		if (end < 0) return false;
		const line = this.#unread.subarray(0, end);
		this.#unread = this.#unread.subarray(end + 1);
		this.#framed = true;
		this.#answer(JSON.parse(line.toString()));
		return true;
	}

	/** Reads one whole frame, if there is one. */
	#readFrame(): boolean {
		if (this.#unread.length < HEAD) return false;
		const channel = this.#unread.readUInt32LE(0);
		const kind = this.#unread.readUInt8(4);
		const length = this.#unread.readUInt32LE(5);
		if (length > MAX_FRAME) throw new LinkLost("protocol", `a frame of ${length} bytes`);
		if (this.#unread.length < HEAD + length) return false;
		const body = this.#unread.subarray(HEAD, HEAD + length);
		this.#unread = this.#unread.subarray(HEAD + length);
		if (kind === CLOSE && channel === this.#events) throw new LinkLost("ended", "the core closed the event stream");
		if (kind !== DATA) return true;
		if (channel === 0) {
			// An answer is one whole frame; only the event stream has lines.
			this.#answer(JSON.parse(body.toString()));
			return true;
		}
		// The rest of a channel that a new subscription replaced.
		if (channel !== this.#events && this.#early === undefined) return true;
		if (length > 0) this.#grant(channel, length);
		this.#readLines(channel, body);
		return true;
	}

	/** The messages in a frame's body; a message may go over several frames. */
	#readLines(channel: number, body: Buffer): void {
		let rest = Buffer.concat([this.#lines.get(channel) ?? Buffer.alloc(0), body]);
		for (let end = rest.indexOf(10); end >= 0; end = rest.indexOf(10)) {
			const line = rest.subarray(0, end).toString();
			rest = rest.subarray(end + 1);
			if (line.trim() !== "") this.#message(channel, JSON.parse(line));
		}
		if (rest.length > MAX_FRAME) throw new LinkLost("protocol", `a line of more than ${MAX_FRAME} bytes`);
		this.#lines.set(channel, rest);
	}

	#message(channel: number, message: unknown): void {
		if (channel === this.#events) this.#onEvent(message);
		else this.#early?.push({ channel, message });
	}

	#answer(message: unknown): void {
		const { id, result, error } = json(message);
		const answer = typeof id === "number" ? this.#answers.get(id) : undefined;
		if (answer === undefined) return;
		this.#answers.delete(id as number);
		if (error === undefined) {
			answer.resolve(result);
			return;
		}
		const { message: words, data } = json(error);
		answer.reject(new CoreRefusal(text(json(data).kind), text(words)));
	}

	#grant(channel: number, bytes: number): void {
		const body = Buffer.alloc(4);
		body.writeUInt32LE(bytes);
		this.#send(channel, GRANT, body);
	}

	#send(channel: number, kind: number, body: Buffer): void {
		const head = Buffer.alloc(HEAD);
		head.writeUInt32LE(channel, 0);
		head.writeUInt8(kind, 4);
		head.writeUInt32LE(body.length, 5);
		this.#socket.write(Buffer.concat([head, body]));
	}
}
