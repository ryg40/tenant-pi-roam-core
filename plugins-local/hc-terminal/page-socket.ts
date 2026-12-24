// The server's end of one page's socket: a link to the terminal, a new one after a loss, and the page's input. Input
// that comes while there is no link, that was typed on the screen of an older link, or that waited too long in the
// network, is dropped and never kept. After typed input was dropped, or was lost with a link, nothing goes to the program
// until the person chose the terminal again (`socket-protocol.ts`, "Lost input"): the page hears of it too late for what
// it sent meanwhile.

import { type Context, checkValue, isChordError, sleep, withAbortSignal } from "@earendil-works/pi-roam/v1";
import type { WebSocketHandle } from "@earendil-works/pi-roam/v1/server";
import { LinkLost } from "./core-link.ts";
import { BEAT_MS, INPUT_HEAD, LOST_MS, PageMessage, REPORT, type ServerMessage } from "./socket-protocol.ts";
import { TerminalLink, whyOver } from "./terminal-link.ts";

/** The wait before a new link after a lost one. */
const RETRY_MS = 1_000;

type Hello = Extract<PageMessage, { readonly type: "hello" }>;

/** Serves the terminal at `address` of the core at `path` on `socket` until it closes. */
export function servePage(socket: WebSocketHandle, path: string, address: string, context: Context): void {
	const closed = new AbortController();
	const ctx = withAbortSignal(closed.signal, context);
	let link: TerminalLink | undefined;
	/** What the page said last of itself; none before its `hello`. */
	let page: Hello | undefined;
	/** The number of the newest link and its `screen`: input and an `ack` for an older one are not for this link. */
	let screen = 0;
	/** Whether typed input was dropped, or may be lost with a link, since the person chose the terminal. */
	let isCutOff = false;
	const send = (message: ServerMessage) => {
		if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
	};
	const beat = () =>
		send({ type: "beat", at: performance.now(), isWhole: !isCutOff && (link === undefined || link.isWhole) });
	const beats = setInterval(beat, BEAT_MS);
	const end = () => {
		clearInterval(beats);
		closed.abort();
		link?.close();
	};
	socket.once("close", end);

	const follow = async ({ box, display }: Hello) => {
		screen += 1;
		let first = true;
		const opened = await TerminalLink.open(
			path,
			address,
			{ box, display },
			{
				onSize: (size) => {
					send(first ? { type: "screen", screen, ...size } : { type: "size", ...size });
					first = false;
				},
				onOutput: (bytes) => {
					if (socket.readyState === socket.OPEN) socket.send(bytes, { binary: true });
				},
				onTitle: (title) => send({ type: "title", title }),
			},
		);
		if (closed.signal.aborted) {
			opened.close();
			throw new LinkLost("ended", "the page is gone");
		}
		link = opened;
		try {
			return await opened.follow();
		} finally {
			if (!opened.isWhole) isCutOff = true;
			link = undefined;
		}
	};

	const run = async () => {
		while (!closed.signal.aborted) {
			// `page` is set before this runs.
			const over = await follow(page!).catch(whyOver);
			// The page may be out of use now. It takes the size of the next link itself when it is not.
			page = { ...page!, box: null };
			if (!(over instanceof LinkLost)) {
				send(over.kind === "ended" ? { type: "ended", exitCode: over.exitCode } : { type: "gone" });
				return;
			}
			send({ type: "lost", why: over.why, isWhole: !isCutOff });
			await sleep(RETRY_MS, ctx);
		}
	};

	const leave = async () => {
		const isWhole = !isCutOff && link !== undefined && (await link.whole());
		end();
		send({ type: "left", isWhole });
		socket.close();
	};

	const heard = (message: PageMessage) => {
		switch (message.type) {
			case "hello":
				if (page !== undefined) return;
				page = message;
				run().catch((error: unknown) => {
					if (!closed.signal.aborted) throw error;
				});
				return;
			case "take":
				link?.take({ cols: message.cols, rows: message.rows });
				return;
			case "display":
				if (page !== undefined) page = { ...page, display: message.display };
				link?.display(message.display);
				return;
			case "size-report":
				link?.report(message.report);
				return;
			case "chosen":
				isCutOff = false;
				return;
			case "leave":
				void leave();
				return;
			case "ack":
				if (message.screen === screen) link?.credit(message.bytes);
				return;
		}
	};

	socket.on("message", (data: Buffer | ArrayBuffer | Buffer[], binary: boolean) => {
		// A socket that began to close still delivers frames: its person may have lost the right to type.
		if (socket.readyState !== socket.OPEN) return;
		const bytes = Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data as Buffer);
		if (binary) {
			if (bytes.length <= INPUT_HEAD) return;
			if (isCutOff) return;
			// The comparison with the time is false for no number too: `>` alone would let NaN pass.
			const isInTime = performance.now() - bytes.readDoubleBE(1) <= LOST_MS;
			const kind = bytes[0] === REPORT ? "report" : "typed";
			if (link !== undefined && isInTime && bytes.readUInt32BE(9) === screen)
				link.input(kind, bytes.subarray(INPUT_HEAD));
			else if (kind === "typed") {
				isCutOff = true;
				send({ type: "dropped" });
			}
			return;
		}
		const message = parsed(bytes);
		if (message !== undefined) heard(message);
	});
	beat();
}

/** A text frame of the page, checked; none when it is no message of this protocol. */
function parsed(bytes: Buffer): PageMessage | undefined {
	try {
		const value: unknown = JSON.parse(bytes.toString());
		return checkValue(PageMessage, value) === undefined ? (value as PageMessage) : undefined;
	} catch (error) {
		if (error instanceof SyntaxError || isChordError(error)) return undefined;
		throw error;
	}
}
