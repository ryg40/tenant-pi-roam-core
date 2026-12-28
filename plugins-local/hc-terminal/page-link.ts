// The page's end of its socket, kept connected with a fresh address for each attempt. A socket without the server's
// beat for `LOST_MS` is taken for lost and replaced. What is sent while none is open goes nowhere.

import {
	type ConnectionState,
	type Context,
	isChordError,
	keepConnected,
	type LoopEnvironment,
	type LoopLink,
	type SocketEvents,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import type { Action } from "@earendil-works/pi-roam/v1/web";
import {
	CLOSE_FORBIDDEN,
	type InputKind,
	inputFrame,
	LOST_MS,
	type PageMessage,
	type ServerMessage,
} from "./socket-protocol.ts";
import type { ReadySpare, spare } from "./spare.ts";

/** Whether a newly opened socket came from the waiting (`~spare`) pool or a fixed terminal URL. */
export type OpenLink = "spare" | "fixed";

/** The messages for the terminal: the others are for its link. */
export type SessionMessage = Exclude<ServerMessage, { readonly type: "beat" | "left" }>;

/** What the link tells its terminal. */
export type PageLinkEvents = {
	/** A new socket is open: the first message goes out now. */
	readonly onOpen: (link: OpenLink) => void;
	/** The server gave the address of the socket. */
	readonly onAttached: () => void;
	readonly onOutput: (bytes: Uint8Array) => void;
	readonly onMessage: (message: SessionMessage) => void;
	readonly onState: (state: ConnectionState) => void;
	/** The server refused the person for good. */
	readonly onRefused: () => void;
};

/** The largest piece of input in one frame: the server cuts a socket off at 1 MiB. */
const INPUT_PIECE = 256 * 1024;

/** One terminal's socket, connected from `start` until `stop`. */
export class PageLink {
	readonly #attach: (context: Context) => Promise<{ readonly url: string }>;
	readonly #run: () => Action["overlap"];
	readonly #events: PageLinkEvents;
	readonly #waiting: typeof spare | undefined;
	#loop: { stop(): void } | undefined;
	#socket: WebSocket | undefined;
	/** The server's last beat, and when it came: never yet. */
	#beat = { at: 0, isWhole: true, heard: Number.POSITIVE_INFINITY };
	/** No socket is opened again: the person was refused, or the program is over. */
	#final = false;
	/** The socket that waits for `left`. */
	#leaving: WebSocket | undefined;
	/** Closes the active attempt so the retry loop replaces an expired socket. */
	#drop: (() => void) | undefined;

	constructor(
		attach: (context: Context) => Promise<{ readonly url: string }>,
		run: () => Action["overlap"],
		events: PageLinkEvents,
		waiting?: typeof spare,
	) {
		this.#attach = attach;
		this.#run = run;
		this.#events = events;
		this.#waiting = waiting;
	}

	/** Connects and stays connected. Not after `stop`: a terminal can wait for its last session first, and fail. */
	start(): void {
		if (this.#final) return;
		this.#loop = keepConnected({
			open: (events) => this.#open(events),
			onState: this.#events.onState,
			canRetry: async () => !this.#final,
			environment: pageEnvironment(),
		});
	}

	/** Closes the socket for good. What was sent still goes out. */
	stop(): void {
		this.#final = true;
		this.#loop?.stop();
	}

	/** Closes the current socket if its beat has expired, entering the retry path. */
	drop(): void {
		if (!this.live) this.#drop?.();
	}

	/** Closes it too, and answers whether all typed input arrived: `false` also when the server does not say so in time. */
	async leave(): Promise<boolean> {
		const socket = this.#socket;
		const wasLive = this.live;
		this.#leaving = wasLive ? socket : undefined;
		this.stop();
		if (!wasLive || socket?.readyState !== WebSocket.OPEN) return false;
		const { promise, resolve } = Promise.withResolvers<boolean>();
		socket.onmessage = ({ data }) => {
			const message = typeof data === "string" ? (JSON.parse(data) as ServerMessage) : undefined;
			if (message?.type === "left") resolve(message.isWhole);
		};
		socket.onclose = () => resolve(false);
		const late = setTimeout(() => resolve(false), LOST_MS);
		socket.send(JSON.stringify({ type: "leave" } satisfies PageMessage));
		const isWhole = await promise;
		clearTimeout(late);
		socket.close();
		return isWhole;
	}

	/** Whether input can reach the server now. The time counts too: a page that slept hears of its loss only later. */
	get live(): boolean {
		return this.#socket?.readyState === WebSocket.OPEN && performance.now() - this.#beat.heard < LOST_MS;
	}

	/** When the last beat of the server came (`performance.now()`); before the first one `Infinity`. */
	get heard(): number {
		return this.#beat.heard;
	}

	/** Whether the server knew at its last beat that no typed input is missing. */
	get isWhole(): boolean {
		return this.#beat.isWhole;
	}

	/** Sends a message. */
	tell(message: PageMessage): void {
		if (this.#socket?.readyState === WebSocket.OPEN) this.#socket.send(JSON.stringify(message));
	}

	/** Sends input for the program, made on the screen number `screen`. `false`: the link is not live, and nothing was sent. */
	input(kind: InputKind, screen: number, bytes: Uint8Array): boolean {
		if (!this.live) return false;
		for (let from = 0; from < bytes.length; from += INPUT_PIECE)
			this.#socket!.send(inputFrame(kind, this.#beat.at, screen, bytes.subarray(from, from + INPUT_PIECE)));
		return true;
	}

	/** One attempt: an address, then the socket. An attempt that is over changes nothing more. */
	#open(events: SocketEvents): LoopLink {
		// What the last socket left open was told as a loss.
		this.#beat = { ...this.#beat, isWhole: true };
		const listeners: (() => void)[] = [];
		const over = new AbortController();
		let socket: WebSocket | undefined;
		let silence: ReturnType<typeof setTimeout> | undefined;
		let cancelStart: (() => void) | undefined;
		/** Lets waiting sockets open again. */
		let opened: (() => void) | undefined;
		const end = () => {
			if (over.signal.aborted) return;
			over.abort();
			cancelStart?.();
			cancelStart = undefined;
			clearTimeout(silence);
			if (this.#leaving === undefined) socket?.close();
			if (this.#socket === socket) this.#socket = undefined;
			if (this.#drop === end) this.#drop = undefined;
			opened?.();
			for (const listener of listeners) listener();
		};
		const refused = () => {
			this.#final = true;
			this.#events.onRefused();
			end();
		};
		const heard = ({ at, isWhole }: Extract<ServerMessage, { readonly type: "beat" }>) => {
			this.#beat = { at, isWhole, heard: performance.now() };
			events.received();
			clearTimeout(silence);
			silence = setTimeout(end, LOST_MS);
		};
		const wire = (ws: WebSocket, kind: OpenLink, initial?: ReadySpare["beat"]) => {
			socket = ws;
			ws.binaryType = "arraybuffer";
			ws.onmessage = (event) => {
				if (over.signal.aborted) return;
				if (event.data instanceof ArrayBuffer) {
					this.#events.onOutput(new Uint8Array(event.data));
					return;
				}
				// The server's own messages (`socket-protocol.ts`).
				const message = JSON.parse(String(event.data)) as ServerMessage;
				if (message.type === "left") return;
				if (message.type !== "beat") {
					if (message.type === "ended" || message.type === "gone") this.#final = true;
					this.#events.onMessage(message);
					return;
				}
				// The page slept: this beat waited, and what was sent meanwhile was too late. The link was lost at the old beat.
				if (this.#socket === ws && !this.live) {
					end();
					return;
				}
				heard(message);
				if (this.#socket === ws) return;
				// Open for use with the first beat: input needs one.
				this.#socket = ws;
				this.#drop = end;
				events.opened();
				this.#events.onOpen(kind);
				opened?.();
			};
			ws.onclose = (event) => {
				if (over.signal.aborted) return;
				if (event.code === CLOSE_FORBIDDEN) refused();
				else end();
			};
			if (initial !== undefined) {
				this.#beat = { at: initial.at, isWhole: initial.isWhole, heard: initial.heard };
				this.#socket = ws;
				this.#drop = end;
				silence = setTimeout(end, Math.max(0, LOST_MS - (performance.now() - initial.heard)));
				events.received();
				events.opened();
				this.#events.onOpen(kind);
			}
		};
		// Wait one task so a StrictMode mount replay cancels before claiming the waiting socket or calling `attach`.
		cancelStart = nextTask(() => {
			cancelStart = undefined;
			if (over.signal.aborted) return;
			const claimed = this.#waiting?.take();
			if (claimed !== undefined) {
				wire(claimed.socket, "spare", claimed.beat);
				return;
			}
			opened = this.#waiting?.opens();
			void this.#run()(async (ctx) => {
				try {
					return await this.#attach(withAbortSignal(over.signal, ctx));
				} catch (error) {
					if (isChordError(error) && error.code === "forbidden") return undefined;
					throw error;
				}
			}).then((answer) => {
				if (over.signal.aborted) return;
				if (answer.kind === "failed") end();
				else if (answer.value === undefined) refused();
				else {
					this.#events.onAttached();
					wire(new WebSocket(new URL(answer.value.url, location.href.replace(/^http/, "ws"))), "fixed");
				}
			});
		});
		return {
			onClose: (listener) => {
				if (over.signal.aborted) listener();
				else listeners.push(listener);
			},
			close: end,
		};
	}
}

/** Schedules `run` in the next macrotask behind React's passive-effect pass, returning its cancel. */
function nextTask(run: () => void): () => void {
	if (typeof setImmediate === "function") {
		const id = setImmediate(run);
		return () => clearImmediate(id);
	}
	if (typeof MessageChannel === "function") {
		const { port1, port2 } = new MessageChannel();
		const stop = () => {
			port1.onmessage = null;
			port1.close();
			port2.close();
		};
		port1.onmessage = () => {
			stop();
			run();
		};
		port2.postMessage(null);
		return stop;
	}
	const id = setTimeout(run, 0);
	return () => clearTimeout(id);
}

/** The clock and timers of the loop, and the events after which the page may have been away. */
function pageEnvironment(): LoopEnvironment {
	return {
		now: () => Date.now(),
		after: (ms, callback) => {
			const timer = setTimeout(callback, ms);
			return () => clearTimeout(timer);
		},
		online: () => navigator.onLine,
		onWake: (listener) => {
			window.addEventListener("online", listener);
			window.addEventListener("pageshow", listener);
			return () => {
				window.removeEventListener("online", listener);
				window.removeEventListener("pageshow", listener);
			};
		},
	};
}
