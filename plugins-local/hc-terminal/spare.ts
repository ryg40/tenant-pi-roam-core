// One waiting socket per visible owner page (`~spare`), already authenticated and beating so the next unkept terminal
// opens in one trip by sending `hello` with its `address`. Taken atomically once and only with a fresh beat; closed on
// hidden tab, page hide, lost right, or facet unload. The hold of the owner also loads the engine before the first
// terminal shows.

import { type Context, isChordError, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { type Action, useAction } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useLayoutEffect, useRef } from "react";
import { ghosttyOf } from "./engine/ghostty-module.ts";
import { useTerminals } from "./hold.ts";
import {
	CLOSE_FORBIDDEN,
	CLOSE_SPARE_IDLE,
	CLOSE_SPARE_LIMIT,
	LOST_MS,
	type ServerMessage,
} from "./socket-protocol.ts";

/** The last server beat heard on a waiting socket, and when the page heard it. */
export type SpareBeat = {
	readonly at: number;
	readonly isWhole: boolean;
	/** Monotonic timestamp (`performance.now()`) when the beat arrived. */
	readonly heard: number;
	/** Wall-clock timestamp (`Date.now()`) when the beat arrived, catching OS sleep where monotonic clocks may pause. */
	readonly heardWall: number;
};

/** A waiting socket claimed atomically once by a terminal's `PageLink`. */
export type ReadySpare = {
	readonly socket: WebSocket;
	readonly beat: SpareBeat;
};

/** How the page asks the server for a fresh signed `~spare` socket URL. */
type SpareSource = {
	readonly spare: (context: Context) => Promise<{ readonly url: string }>;
	readonly run: () => Action["overlap"];
};

type ReadyEntry = {
	readonly socket: WebSocket;
	beat: SpareBeat;
	silence: ReturnType<typeof setTimeout>;
};

const RETRY_INITIAL_MS = 250;
const RETRY_MAX_MS = 5_000;
const CONNECT_MS = 15_000;
const ACTIVITY_EVENTS = ["keydown", "pointerdown"] as const;

/** The one source of the page: the hold of its owner (`SpareHold`). */
let source: SpareSource | undefined;
let closed = false;
let refused = false;
let ready: ReadyEntry | undefined;
let opening: { readonly abort: () => void } | undefined;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let failures = 0;
/** Terminals whose own socket is on its way (`opens`). */
let terminalsOpening = 0;
let stopActivity: (() => void) | undefined;

/** The page's single waiting socket pool (`~spare`), active only while visible and held by an owner. */
export const spare = {
	/** Allows warming again (after a facet starts). */
	open(): void {
		closed = false;
		refused = false;
		failures = 0;
		warm();
	},

	/** Ends any waiting socket and refuses new ones until `open` (on facet unload). */
	close(): void {
		closed = true;
		source = undefined;
		spare.clear();
	},

	/** Sets the owner's source and warms one waiting socket if visible. Answers its removal. */
	retain(from: SpareSource): () => void {
		source = from;
		refused = false;
		warm();
		return () => {
			if (source !== from) return;
			source = undefined;
			spare.clear();
		};
	},

	/**
	 * Atomically claims the ready waiting socket once, only if open and its beat is fresh; starts warming a replacement.
	 * With none, the terminal opens a socket of its own (`opens`).
	 * Two terminals opening at once never receive the same socket.
	 */
	take(): ReadySpare | undefined {
		if (closed || refused || document.visibilityState !== "visible") return undefined;
		cancelActivity();
		clearTimeout(retryTimer);
		retryTimer = undefined;
		const entry = ready;
		if (entry === undefined) return undefined;
		ready = undefined;
		clearTimeout(entry.silence);
		entry.socket.onmessage = null;
		entry.socket.onclose = null;
		if (!isFresh(entry)) {
			entry.socket.close();
			return undefined;
		}
		warm();
		return { socket: entry.socket, beat: entry.beat };
	},

	/**
	 * A terminal opens a socket of its own, until the returned function is called. No waiting socket opens meanwhile: a
	 * browser makes one WebSocket handshake with a server at a time, so the terminal would wait for that one first.
	 */
	opens(): () => void {
		terminalsOpening += 1;
		opening?.abort();
		let isOver = false;
		return () => {
			if (isOver) return;
			isOver = true;
			terminalsOpening -= 1;
			warm();
		};
	},

	/** Wakes after visibility return, online, or pageshow: drops any stale waiting socket and warms a fresh one. */
	wake(): void {
		if (document.visibilityState !== "visible") {
			spare.clear();
			return;
		}
		cancelActivity();
		clearTimeout(retryTimer);
		retryTimer = undefined;
		failures = 0;
		if (ready !== undefined && !isFresh(ready)) detachReady()?.close();
		warm();
	},

	/** Closes any open or connecting waiting socket and cancels retries and activity listeners. */
	clear(): void {
		cancelActivity();
		clearTimeout(retryTimer);
		retryTimer = undefined;
		opening?.abort();
		opening = undefined;
		detachReady()?.close();
	},
};

/** Page hold: keeps one waiting socket ready for an owner across the whole page, and loads the engine for them. */
export function SpareHold(): null {
	const hold = useTerminals();
	const terminals = hold.kind === "ready" ? hold.held.plain : undefined;
	const { overlap } = useAction(terminals);
	const run = useRef(overlap);
	useLayoutEffect(() => {
		run.current = overlap;
	});
	useEffect(() => {
		if (terminals === undefined) return;
		// The first terminal tries again when this load fails.
		void ghosttyOf(window);
		return spare.retain({
			spare: (ctx) => terminals.spare({}, ctx),
			run: () => run.current,
		});
	}, [terminals]);
	return null;
}

/** Closes the waiting socket when the tab hides, unloads, or the facet stops, and wakes it when visible again. */
export function followSpare(): () => void {
	spare.open();
	const onVisible = () => {
		if (document.visibilityState === "visible") spare.wake();
		else spare.clear();
	};
	const onHide = () => spare.clear();
	const onWake = () => spare.wake();
	document.addEventListener("visibilitychange", onVisible);
	window.addEventListener("pagehide", onHide);
	window.addEventListener("online", onWake);
	window.addEventListener("pageshow", onWake);
	return () => {
		document.removeEventListener("visibilitychange", onVisible);
		window.removeEventListener("pagehide", onHide);
		window.removeEventListener("online", onWake);
		window.removeEventListener("pageshow", onWake);
		spare.close();
	};
}

function isFresh(entry: ReadyEntry): boolean {
	return (
		entry.socket.readyState === WebSocket.OPEN &&
		performance.now() - entry.beat.heard < LOST_MS &&
		Date.now() - entry.beat.heardWall < LOST_MS
	);
}

function detachReady(): WebSocket | undefined {
	const entry = ready;
	if (entry === undefined) return undefined;
	ready = undefined;
	clearTimeout(entry.silence);
	entry.socket.onmessage = null;
	entry.socket.onclose = null;
	return entry.socket;
}

function cancelActivity(): void {
	stopActivity?.();
	stopActivity = undefined;
}

/** Waits for the next user press or key after an idle or limit close so an idle tab does not loop opening sockets. */
function waitForActivity(): void {
	if (closed || refused || source === undefined || stopActivity !== undefined) return;
	const onUse = () => {
		cancelActivity();
		warm();
	};
	for (const type of ACTIVITY_EVENTS) window.addEventListener(type, onUse, { capture: true, once: true });
	stopActivity = () => {
		for (const type of ACTIVITY_EVENTS) window.removeEventListener(type, onUse, true);
	};
}

function scheduleRetry(): void {
	if (closed || refused || source === undefined || document.visibilityState !== "visible") return;
	if (retryTimer !== undefined || opening !== undefined || ready !== undefined || stopActivity !== undefined) return;
	const delay = Math.min(RETRY_MAX_MS, RETRY_INITIAL_MS * 2 ** failures);
	failures += 1;
	retryTimer = setTimeout(() => {
		retryTimer = undefined;
		warm();
	}, delay);
}

function warm(): void {
	if (closed || refused || source === undefined || terminalsOpening > 0) return;
	if (ready !== undefined || opening !== undefined || retryTimer !== undefined || stopActivity !== undefined) return;
	if (document.visibilityState !== "visible") return;
	if (typeof navigator !== "undefined" && navigator.onLine === false) return;
	const from = source;
	const over = new AbortController();
	let socket: WebSocket | undefined;
	const abort = () => {
		if (over.signal.aborted) return;
		over.abort();
		clearTimeout(timer);
		if (opening?.abort === abort) opening = undefined;
		if (socket !== undefined) {
			socket.onmessage = null;
			socket.onclose = null;
			socket.close();
			socket = undefined;
		}
	};
	opening = { abort };
	// From the ask for the address until the first beat.
	const timer = setTimeout(() => {
		abort();
		scheduleRetry();
	}, CONNECT_MS);
	void from
		.run()(async (ctx) => {
			try {
				return await from.spare(withAbortSignal(over.signal, ctx));
			} catch (error) {
				if (isChordError(error) && error.code === "forbidden") return undefined;
				throw error;
			}
		})
		.then((answer) => {
			if (over.signal.aborted) return;
			if (document.visibilityState !== "visible") {
				abort();
				return;
			}
			if (answer.kind === "failed") {
				abort();
				scheduleRetry();
				return;
			}
			if (answer.value === undefined) {
				refused = true;
				abort();
				return;
			}
			const ws = new WebSocket(new URL(answer.value.url, location.href.replace(/^http/, "ws")));
			ws.binaryType = "arraybuffer";
			socket = ws;
			ws.onmessage = (event) => {
				if (over.signal.aborted) return;
				const beat = beatFrom(event.data);
				if (beat === undefined) {
					if (ready?.socket === ws) detachReady()?.close();
					else abort();
					scheduleRetry();
					return;
				}
				failures = 0;
				if (ready?.socket === ws) {
					if (document.visibilityState !== "visible") {
						detachReady()?.close();
						return;
					}
					if (!isFresh(ready)) {
						detachReady()?.close();
						warm();
						return;
					}
					ready.beat = beat;
					clearTimeout(ready.silence);
					ready.silence = setTimeout(() => {
						if (ready?.socket !== ws) return;
						detachReady()?.close();
						scheduleRetry();
					}, LOST_MS);
					return;
				}
				if (opening?.abort !== abort) return;
				if (document.visibilityState !== "visible") {
					abort();
					return;
				}
				clearTimeout(timer);
				opening = undefined;
				socket = undefined;
				const silence = setTimeout(() => {
					if (ready?.socket !== ws) return;
					detachReady()?.close();
					scheduleRetry();
				}, LOST_MS);
				ready = { socket: ws, beat, silence };
			};
			ws.onclose = (event) => {
				if (over.signal.aborted) return;
				const wasReady = ready?.socket === ws;
				const wasOpening = opening?.abort === abort;
				if (!wasReady && !wasOpening) return;
				over.abort();
				if (wasReady) detachReady();
				else {
					clearTimeout(timer);
					opening = undefined;
					socket = undefined;
				}
				if (event.code === CLOSE_FORBIDDEN) {
					refused = true;
					return;
				}
				if (event.code === CLOSE_SPARE_IDLE || event.code === CLOSE_SPARE_LIMIT) {
					waitForActivity();
					return;
				}
				scheduleRetry();
			};
		});
}

function beatFrom(data: unknown): SpareBeat | undefined {
	if (typeof data !== "string") return undefined;
	try {
		const message = JSON.parse(data) as ServerMessage;
		if (message.type !== "beat") return undefined;
		return { at: message.at, isWhole: message.isWhole, heard: performance.now(), heardWall: Date.now() };
	} catch {
		return undefined;
	}
}
