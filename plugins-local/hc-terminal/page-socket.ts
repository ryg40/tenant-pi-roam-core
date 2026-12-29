// The server's end of one page's socket: a link to the terminal, a new one after a loss, and the page's input. Input
// that comes while there is no link, that was typed on the screen of an older link, or that waited too long in the
// network, is dropped and never kept. After typed input was dropped, or was lost with a link, nothing goes to the program
// until the person chose the terminal again (`socket-protocol.ts`, "Lost input"): the page hears of it too late for what
// it sent meanwhile.

import { type Context, checkValue, isChordError, sleep, withAbortSignal } from "@earendil-works/pi-roam/v1";
import type { WebSocketHandle } from "@earendil-works/pi-roam/v1/server";
import { LinkLost } from "./core-link.ts";
import {
	BEAT_MS,
	CLOSE_POLICY,
	CLOSE_SPARE_IDLE,
	INPUT_HEAD,
	LOST_MS,
	PageMessage,
	REPORT,
	type ServerMessage,
	SPARE_IDLE_MS,
	sameDisplay,
} from "./socket-protocol.ts";
import type { ServerSteps } from "./speed-record.ts";
import { TerminalLink, whyOver } from "./terminal-link.ts";

/** The wait before a new link after a lost one. */
const RETRY_MS = 1_000;

/**
 * Flood coalescing on the server socket: chunks during sustained idle output buffer for up to COALESCE_MS and flush once
 * buffered bytes reach COALESCE_BYTES after append (so a larger chunk flushes at once). The first output after a pause,
 * output shortly after forwarded input, and output while hc reports a blocked prompt go out immediately.
 */
const COALESCE_MS = 10;
const COALESCE_BYTES = 16 * 1024;
const COALESCE_PAUSE_MS = 250;
const COALESCE_GRACE_MS = 200;
const INPUT_PRIORITY_MS = 300;

type Hello = Extract<PageMessage, { readonly type: "hello" }>;

/**
 * Serves a terminal of the core at `path` on `socket` until it closes. With `fixedAddress`, the socket serves only that
 * terminal and refuses `address` in `hello`; with `undefined`, it waits for a valid `address` in its single `hello`
 * (closing after `SPARE_IDLE_MS` without one), and calls `onBound` then.
 */
export function servePage(
	socket: WebSocketHandle,
	path: string,
	fixedAddress: string | undefined,
	context: Context,
	onBound?: () => void,
): void {
	const closed = new AbortController();
	const ctx = withAbortSignal(closed.signal, context);
	let link: TerminalLink | undefined;
	/** What the page said last of itself; none before its `hello`. */
	let page: Hello | undefined;
	/** The bound terminal address; set at start for a fixed socket, once on `hello` for a waiting socket. */
	let target = fixedAddress;
	/** The number of the newest link and its `screen`: input and an `ack` for an older one are not for this link. */
	let screen = 0;
	/** The terminal start (`created_ms`) of the first link on this socket; a different start ends the socket as `gone`. */
	let started: number | undefined;
	/** Whether typed input was dropped, or may be lost with a link, since the person chose the terminal. */
	let isCutOff = false;
	/** Whether hc currently reports this terminal as blocked on a prompt or permission card. */
	let isBlocked = false;
	/** The newest mark of the page that hc was not asked about yet, and whether a question for an older one runs. */
	let mark: number | undefined;
	let isAsking = false;
	let pendingOutput: Buffer[] = [];
	let pendingBytes = 0;
	let flushTimer: ReturnType<typeof setTimeout> | undefined;
	let lastInputAt = Number.NEGATIVE_INFINITY;
	let lastOutputAt = 0;
	let floodStartAt = 0;
	const clearOutput = () => {
		clearTimeout(flushTimer);
		flushTimer = undefined;
		pendingOutput = [];
		pendingBytes = 0;
	};
	const flushOutput = () => {
		clearTimeout(flushTimer);
		flushTimer = undefined;
		if (pendingBytes === 0) return;
		const payload = pendingOutput.length === 1 ? pendingOutput[0]! : Buffer.concat(pendingOutput, pendingBytes);
		pendingOutput = [];
		pendingBytes = 0;
		if (socket.readyState === socket.OPEN) socket.send(payload, { binary: true });
	};
	const send = (message: ServerMessage) => {
		// Keep output ordered ahead of screen/size/status/lifecycle control messages; beats do not break flood batches.
		if (message.type !== "beat") flushOutput();
		if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
	};
	/** Answers the newest mark, one question at a time. Without a link it waits for the next one. */
	const answerMark = async (): Promise<void> => {
		const asked = link;
		const number = mark;
		if (isAsking || asked === undefined || number === undefined) return;
		isAsking = true;
		mark = undefined;
		const isSettled = await asked.settled();
		isAsking = false;
		// The next link starts with a screen of its own, and the page sends a new mark for it.
		if (isSettled && link === asked) send({ type: "marked", mark: number });
		void answerMark();
	};
	const beat = () =>
		send({ type: "beat", at: performance.now(), isWhole: !isCutOff && (link === undefined || link.isWhole) });
	const beats = setInterval(beat, BEAT_MS);
	let idle: ReturnType<typeof setTimeout> | undefined;
	const end = () => {
		clearInterval(beats);
		clearTimeout(idle);
		idle = undefined;
		clearOutput();
		closed.abort();
		link?.close();
	};
	const badHello = () => {
		end();
		socket.close(CLOSE_POLICY, "bad hello");
	};
	if (fixedAddress === undefined) {
		idle = setTimeout(() => {
			end();
			socket.close(CLOSE_SPARE_IDLE, "idle");
		}, SPARE_IDLE_MS);
	}
	socket.once("close", end);

	const follow = async ({ box, display, action }: Hello) => {
		screen += 1;
		let first = true;
		let replaced = false;
		const times =
			action === undefined || screen > 1
				? undefined
				: serverTimes((server) => send({ type: "times", action, server }));
		const opened = await TerminalLink.open(
			path,
			// `target` is bound before `run` starts.
			target!,
			{ box, display },
			{
				onSize: (size, created) => {
					if (first) {
						clearOutput();
						isBlocked = false;
						lastOutputAt = 0;
						floodStartAt = 0;
						if (started !== undefined && created !== undefined && created !== started) {
							replaced = true;
							return;
						}
						started ??= created;
					}
					if (replaced) return;
					send(
						first
							? { type: "screen", screen, ...size, ...(created === undefined ? {} : { created }) }
							: { type: "size", ...size },
					);
					if (first && started !== undefined && created === undefined) {
						isCutOff = true;
						send({ type: "dropped" });
					}
					first = false;
				},
				onOutput: (bytes) => {
					if (replaced || bytes.length === 0) return;
					const now = performance.now();
					if (lastOutputAt === 0 || now - lastOutputAt >= COALESCE_PAUSE_MS) floodStartAt = now;
					lastOutputAt = now;
					const inFlood =
						!isBlocked && now - floodStartAt >= COALESCE_GRACE_MS && now - lastInputAt >= INPUT_PRIORITY_MS;
					if (!inFlood) {
						if (pendingBytes > 0) flushOutput();
						if (socket.readyState === socket.OPEN) socket.send(bytes, { binary: true });
						times?.("output");
						return;
					}
					const chunk = Buffer.isBuffer(bytes)
						? bytes
						: Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
					pendingOutput.push(chunk);
					pendingBytes += chunk.length;
					if (pendingBytes >= COALESCE_BYTES) flushOutput();
					else if (flushTimer === undefined) flushTimer = setTimeout(flushOutput, COALESCE_MS);
				},
				...(times === undefined ? {} : { onStep: times }),
				onTitle: (title) => {
					if (!replaced) send({ type: "title", title });
				},
				onStatus: (status) => {
					if (replaced) return;
					isBlocked = status.blocked;
					send({ type: "status", ...status });
				},
			},
			closed.signal,
		);
		if (replaced || (started !== undefined && opened.created !== undefined && opened.created !== started)) {
			opened.close();
			return { kind: "gone" as const };
		}
		started ??= opened.created;
		if (closed.signal.aborted) {
			opened.close();
			throw new LinkLost("ended", "the page is gone");
		}
		link = opened;
		// The page's look can have changed while hc opened, when its font came. Its size comes again behind `screen`.
		const { display: latest } = page!;
		if (!sameDisplay(latest, display)) opened.display(latest);
		void answerMark();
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
			case "hello": {
				if (page !== undefined) {
					badHello();
					return;
				}
				const bound =
					fixedAddress === undefined ? message.address : message.address === undefined ? fixedAddress : undefined;
				if (bound === undefined) {
					badHello();
					return;
				}
				clearTimeout(idle);
				idle = undefined;
				target = bound;
				page = message;
				onBound?.();
				// Refresh the beat right before attaching so a claimed waiting socket gets a fresh server timestamp with `screen`.
				if (fixedAddress === undefined) beat();
				run().catch((error: unknown) => {
					if (!closed.signal.aborted) throw error;
				});
				return;
			}
			case "take":
				link?.take({ cols: message.cols, rows: message.rows });
				return;
			case "display":
				if (page !== undefined) page = { ...page, display: message.display };
				link?.display(message.display);
				return;
			case "size-report":
				if (message.screen === screen) link?.report(message.report);
				return;
			case "chosen":
				isCutOff = false;
				return;
			case "mark":
				mark = message.mark;
				void answerMark();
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
		if (closed.signal.aborted || socket.readyState !== socket.OPEN) return;
		const bytes = Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data as Buffer);
		if (binary) {
			if (bytes.length <= INPUT_HEAD) return;
			if (isCutOff) return;
			// Check freshness and forward input to hc before flushing any held flood output so keys never wait on a flush.
			const now = performance.now();
			// The comparison with the time is false for no number too: `>` alone would let NaN pass.
			const isInTime = now - bytes.readDoubleBE(1) <= LOST_MS;
			const kind = bytes[0] === REPORT ? "report" : "typed";
			if (link !== undefined && isInTime && bytes.readUInt32BE(9) === screen) {
				lastInputAt = now;
				link.input(kind, bytes.subarray(INPUT_HEAD));
				if (pendingBytes > 0) {
					if (socket.readyState === socket.OPEN)
						socket.send(JSON.stringify({ type: "before-input" } satisfies ServerMessage));
					flushOutput();
				}
			} else if (kind === "typed") {
				isCutOff = true;
				send({ type: "dropped" });
			}
			return;
		}
		const frame = parseFrame(bytes, page === undefined ? "before-hello" : "after-hello");
		if (frame.kind === "bad-hello") badHello();
		else if (frame.kind === "message") heard(frame.message);
	});
	beat();
}

type ParsedFrame =
	| { readonly kind: "message"; readonly message: PageMessage }
	| { readonly kind: "bad-hello" }
	| { readonly kind: "ignore" };

/**
 * Takes the steps of one opening for the page that measures it, each in ms since now. `tell` gets all of them one time:
 * the first output can come before the answer that names its stream is read to its end.
 */
function serverTimes(tell: (server: ServerSteps) => void): (step: keyof ServerSteps) => void {
	const from = performance.now();
	const times: { -readonly [S in keyof ServerSteps]?: number } = {};
	return (step) => {
		if (times[step] !== undefined) return;
		times[step] = Math.round((performance.now() - from) * 10) / 10;
		const { core, viewer, observer, output } = times;
		if (core === undefined || viewer === undefined || observer === undefined || output === undefined) return;
		tell({ core, viewer, observer, output });
	};
}

/** A text frame of the page, checked; flags malformed frames before `hello` and any malformed `hello` so the socket closes. */
function parseFrame(bytes: Buffer, phase: "before-hello" | "after-hello"): ParsedFrame {
	let value: unknown;
	try {
		value = JSON.parse(bytes.toString());
	} catch (error) {
		if (error instanceof SyntaxError) return phase === "after-hello" ? { kind: "ignore" } : { kind: "bad-hello" };
		throw error;
	}
	try {
		if (checkValue(PageMessage, value) === undefined) return { kind: "message", message: value as PageMessage };
	} catch (error) {
		if (!isChordError(error)) throw error;
	}
	const isHello =
		typeof value === "object" && value !== null && (value as { readonly type?: unknown }).type === "hello";
	return phase === "before-hello" || isHello ? { kind: "bad-hello" } : { kind: "ignore" };
}
