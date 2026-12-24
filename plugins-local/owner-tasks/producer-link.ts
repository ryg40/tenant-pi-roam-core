// One connection to an owner-task producer over its WebSocket on loopback, the interface that Herdr's rail and servr
// use. It has no word for "received": what an answer did shows only in the next frame of its surface.

import { subscribe, unsubscribe } from "node:diagnostics_channel";
import type { Context } from "@earendil-works/pi-roam/v1";
import type { LostWhy } from "./own.ts";

/** How long a connection may take to open. */
const OPEN_MS = 10_000;

/** The producer sends a ping each 30 s. Behind an ssh tunnel, a dead one gives no other sign. */
const SILENT_MS = 100_000;

/** The longest frame that is read; the producer's own limit is 64 KiB. */
const FRAME_MAX = 1024 * 1024;

/** Node's channel for the pings that a WebSocket of its own got: the object itself does not tell of them. */
const PINGS = "undici:websocket:ping";

/** Sends one message; `false`: the connection is no longer open, and nothing went out. */
export type Send = (message: string) => boolean;

/** What a connection tells while it lasts. */
export type Hears = {
	readonly opened: (send: Send) => void;
	/** Throws for a frame that cannot be read, which ends the connection. */
	readonly frame: (text: string) => void;
};

/** One connection to `url`, from its start to its end; answers why it ended. */
export function connected(url: string, hears: Hears, ctx: Context): Promise<LostWhy> {
	const { promise, resolve } = Promise.withResolvers<LostWhy>();
	const socket = new WebSocket(url);
	let open = false;
	let over = false;
	let silence = setTimeout(() => end("silent"), OPEN_MS);
	const heard = () => {
		clearTimeout(silence);
		silence = setTimeout(() => end("silent"), SILENT_MS);
	};
	const onPing = (message: unknown) => {
		if ((message as { readonly websocket?: unknown }).websocket === socket) heard();
	};
	const stop = () => end("ended");
	const end = (why: LostWhy) => {
		if (over) return;
		over = true;
		clearTimeout(silence);
		unsubscribe(PINGS, onPing);
		ctx.abortSignal?.removeEventListener("abort", stop);
		socket.close();
		resolve(why);
	};
	subscribe(PINGS, onPing);
	ctx.abortSignal?.addEventListener("abort", stop, { once: true });
	socket.addEventListener("open", () => {
		if (over) return;
		open = true;
		heard();
		hears.opened((message) => {
			// A socket that closes takes a message and drops it.
			if (socket.readyState !== WebSocket.OPEN) return false;
			socket.send(message);
			return true;
		});
	});
	socket.addEventListener("message", ({ data }) => {
		if (over) return;
		heard();
		try {
			if (typeof data !== "string" || data.length > FRAME_MAX) throw new Error("no text frame of a usual length");
			hears.frame(data);
		} catch {
			end("protocol");
		}
	});
	socket.addEventListener("close", () => end(open ? "ended" : "no-producer"));
	// Every error is followed by a close, which tells it.
	socket.addEventListener("error", () => {});
	if (ctx.abortSignal?.aborted) stop();
	return promise;
}
