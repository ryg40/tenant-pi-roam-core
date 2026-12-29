// One connection to hc's local core over its Unix socket, in the framed form: JSON-RPC calls on channel 0, and streams
// on channels of their own. A direct connection never starts a core.

import { existsSync, readFileSync } from "node:fs";
import { createConnection, type Socket } from "node:net";
import { homedir } from "node:os";
import type { LostWhy } from "./own.ts";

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

/** The connection is over, or what it leads to does not answer. */
export class LinkLost extends Error {
	readonly why: LostWhy;

	constructor(why: LostWhy, message: string) {
		super(message);
		this.why = why;
	}
}

/** The core refused a call; `kind` is hc's stable word for it (`finished`, `not_found`, `unavailable`). */
export class Refused extends Error {
	readonly kind: string;

	constructor(kind: string, message: string) {
		super(message);
		this.kind = kind;
	}
}

/** The kinds of frames. */
export const FRAME = { data: 0, credit: 1, close: 2, resize: 3, facts: 5, automatic: 6 } as const;

/** Gets each frame of a stream. */
export type OnFrame = (kind: number, body: Buffer) => void;

/** The form of the protocol that this file speaks (`hello`'s `generation`). */
const GENERATION = 1;

/** How long the core may send nothing while an answer is due: one that is slower counts as silent. */
const ANSWER_MS = 2_000;

/** How long hc may take to read what was sent before a close here. */
const CLOSE_MS = 3_000;

/** The longest frame that is read: more is no message of a core. */
const MAX_FRAME = 64 * 1024 * 1024;

/** A frame's head: the channel (u32), the kind (u8), the length of the body (u32), little endian. */
const HEAD = 9;

type Json = Readonly<Record<string, unknown>>;

/** A call that waits for its answer; `settled` runs before the next frame is read. */
type Waiting = { readonly settled: (result: Json) => void; readonly reject: (error: Error) => void };

/** An open connection. Every failure ends it as a whole: `ended` rejects with a `LinkLost`, and so does each call. */
export class CoreLink {
	/** Rejects once the connection is over. */
	readonly ended: Promise<never>;
	readonly #socket: Socket;
	/** Makes the connection over for all who wait. */
	readonly #settle: (error: LinkLost) => void;
	readonly #waiting = new Map<number, Waiting>();
	readonly #streams = new Map<number, OnFrame>();
	#lastId = 0;
	#framed = false;
	#unread: Buffer = Buffer.alloc(0);
	#over: LinkLost | undefined;
	/** When the core sent something last. */
	#heard = 0;

	/** Connects to the core at `path` and says hello. */
	static async open(path: string): Promise<CoreLink> {
		const link = new CoreLink(createConnection(path));
		try {
			const { generation } = await link.call("hello", { framed: true });
			if (generation !== GENERATION) throw new LinkLost("protocol", `generation ${String(generation)}`);
			return link;
		} catch (error) {
			link.close();
			throw error;
		}
	}

	private constructor(socket: Socket) {
		this.#socket = socket;
		const { promise, reject } = Promise.withResolvers<never>();
		// Whoever waits hears it; a link closed on purpose has nobody waiting.
		promise.catch(() => {});
		this.ended = promise;
		this.#settle = (error) => {
			if (this.#over !== undefined) return;
			this.#over = error;
			reject(error);
			for (const { reject } of this.#waiting.values()) reject(error);
			this.#waiting.clear();
			this.#streams.clear();
		};
		socket.on("data", (bytes) => this.#read(bytes));
		socket.on("error", (error: NodeJS.ErrnoException) => {
			const absent = error.code === "ENOENT" || error.code === "ECONNREFUSED";
			this.#end(new LinkLost(absent ? "no-core" : "ended", error.message));
		});
		socket.on("close", () => this.#end(new LinkLost("ended", "the core closed the connection")));
	}

	/** Ends the connection in order: hc still gets all that was sent, then it detaches the streams. */
	close(): void {
		if (this.#over !== undefined) return;
		this.#settle(new LinkLost("ended", "closed here"));
		this.#socket.end();
		const late = setTimeout(() => this.#socket.destroy(), CLOSE_MS);
		this.#socket.once("close", () => clearTimeout(late));
	}

	/** Calls `method`. An answer that is due while the core is silent for `answerMs` ends the link; a refusal does not. */
	call(method: string, params: object, answerMs = ANSWER_MS, onResult?: (result: Json) => void): Promise<Json> {
		if (this.#over !== undefined) return Promise.reject(this.#over);
		const id = ++this.#lastId;
		const { promise, resolve, reject } = Promise.withResolvers<Json>();
		const asked = performance.now();
		let late: ReturnType<typeof setTimeout>;
		// Output counts as a sign of life: on a slow network an answer waits behind a flood of it.
		const wait = () => {
			const left = Math.max(asked, this.#heard) + answerMs - performance.now();
			if (left > 0) late = setTimeout(wait, left);
			else this.#end(new LinkLost("silent", `no answer to ${method}`));
		};
		wait();
		const settled = (result: Json) => {
			onResult?.(result);
			resolve(result);
		};
		this.#waiting.set(id, { settled, reject });
		const text = JSON.stringify({ jsonrpc: "2.0", id, method, params });
		if (this.#framed) this.send(0, FRAME.data, Buffer.from(text));
		else this.#socket.write(`${text}\n`);
		return promise.finally(() => clearTimeout(late));
	}

	/** Attaches to a terminal; `onFrame` gets each frame of its stream, from the first one. */
	async attach(params: object, onFrame: OnFrame): Promise<{ readonly channel: number; readonly result: Json }> {
		const result = await this.call("terminal.attach", params, ANSWER_MS, (answer) => {
			// Its first frames can come right behind the answer: heard from here, not from the caller's next turn.
			if (typeof answer.channel === "number") this.#streams.set(answer.channel, onFrame);
		});
		if (typeof result.channel !== "number") throw new LinkLost("protocol", "terminal.attach names no channel");
		return { channel: result.channel, result };
	}

	/** Sends one frame. */
	send(channel: number, kind: number, body: Uint8Array): void {
		if (this.#over !== undefined) return;
		const head = Buffer.alloc(HEAD);
		head.writeUInt32LE(channel, 0);
		head.writeUInt8(kind, 4);
		head.writeUInt32LE(body.length, 5);
		this.#socket.write(Buffer.concat([head, body]));
	}

	/** The connection is lost: nothing more goes out. */
	#end(error: LinkLost): void {
		this.#settle(error);
		this.#socket.destroy();
	}

	#read(bytes: Buffer): void {
		if (this.#over !== undefined) return;
		this.#heard = performance.now();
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
		this.#answer(line);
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
		if (channel === 0) this.#answer(body);
		else this.#streams.get(channel)?.(kind, body);
		return true;
	}

	#answer(text: Buffer): void {
		const { id, result, error } = json(JSON.parse(text.toString()));
		const waiting = typeof id === "number" ? this.#waiting.get(id) : undefined;
		if (waiting === undefined) return;
		this.#waiting.delete(id as number);
		if (error === undefined) {
			waiting.settled(json(result));
			return;
		}
		const { message, data } = json(error);
		waiting.reject(new Refused(String(json(data).kind), String(message)));
	}
}

/** `value` as an object of hc's JSON; anything else has no fields. */
export function json(value: unknown): Json {
	return typeof value === "object" && value !== null ? (value as Json) : {};
}
