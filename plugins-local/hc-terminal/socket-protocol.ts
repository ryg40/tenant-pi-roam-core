// The messages of the page's socket. Binary frames are the terminal's bytes: output to the page, and input to the
// server behind the head of `inputFrame`. Text frames are the JSON messages below.
//
// - Start: the page says `hello`. A waiting (`~spare`) socket takes its terminal's `address` once in `hello`; a fixed
//   socket refuses `address` in `hello`. A bad or repeated `hello` closes the socket. Each link to the terminal starts
//   with `screen` (the page's terminal starts over at that size), then its paint as output.
// - Flow: the page acknowledges the output that it has parsed (including deferred flood frames and hidden kept terminals)
//   by the number of its `screen`. The server hands exactly this on to hc as credit. hc sends no more than its credit,
//   and gives a viewer that fell behind a fresh paint in place of what it missed. So nothing is queued without a limit
//   in the server.
// - Late input: the server sends a `beat` each `BEAT_MS`, and each input frame carries the last one that the page got.
//   Input whose beat is older than `LOST_MS` waited in a dead network: the server drops it. The page takes a socket
//   without a beat for `LOST_MS` for lost, and stops the input.
// - Input for an old screen: each input frame carries the number of the `screen` that the page showed when it was typed.
//   The server drops it when the terminal has another link now. So does a `size-report`, which is input too.
// - Lost input: after the first typed input that the server drops, it drops all input of this socket and tells the page
//   (`dropped`), until the page says that the person chose the terminal again (`chosen`). So the rest of a line never
//   runs without its start, also when it was on its way already. A dropped report of the mouse stops nothing.
// - Input that arrived: hc confirms none, but its answer to a question proves all input before the question
//   (`terminal-link.ts`). `isWhole` says that no typed input is without this proof. It is false for fresh input too. When
//   a link ends so, the server drops what follows as above.
// - The end of old input: the page says `mark` behind its input, and the server answers `marked` behind all output that
//   the input before it caused (`terminal-link.ts`, `settled`). The server asks hc one question at a time: while one runs,
//   only the newest mark waits. Without an answer of hc there is no `marked`.
// - The end: a page that was just typed in says `leave`, and the server closes the socket behind `left`. The end of a
//   socket in order is no proof: the browser drops what comes after its close.

import { int, lit, nullable, obj, opt, type Static, str, union } from "@earendil-works/pi-roam/v1";
import { Address, type LostWhy } from "./own.ts";
import type { ServerSteps } from "./speed-record.ts";

/** A size in cells. */
export type Cells = { readonly cols: number; readonly rows: number };

/** Minimal hc terminal status needed on the page: app name for known-agent local echo and whether the program is blocked. */
export type TerminalStatus = {
	readonly app: string;
	readonly blocked: boolean;
};

/** What the server sends as text. */
export type ServerMessage =
	/** A new link: the page's terminal starts over. `created`: when hc started this terminal (`created_ms`). */
	| ({ readonly type: "screen"; readonly screen: number; readonly created?: number } & Cells)
	/** The size changed; hc's paint for it follows. */
	| ({ readonly type: "size" } & Cells)
	/** What the program calls the terminal. */
	| { readonly type: "title"; readonly title: string }
	/** hc's agent app name and whether the program is blocked on a prompt or permission card. */
	| ({ readonly type: "status" } & TerminalStatus)
	/** The next binary output frame was held on the server before the page's input, so it is no echo of a key. */
	| { readonly type: "before-input" }
	/** The answers to all input before `mark` with this number are in the output before this message. */
	| { readonly type: "marked"; readonly mark: number }
	/** No link to the terminal now. The server tries again by itself. Not whole: it also waits for `chosen`. */
	| { readonly type: "lost"; readonly why: LostWhy; readonly isWhole: boolean }
	/** Typed input was dropped, and no more input is taken until the page says `chosen`. */
	| { readonly type: "dropped" }
	/** The program is over. */
	| { readonly type: "ended"; readonly exitCode: number | null }
	/** hc knows no terminal at this address, or not this machine. */
	| { readonly type: "gone" }
	| { readonly type: "beat"; readonly at: number; readonly isWhole: boolean }
	/** What the server did for a `hello` with an `action`: only while the page measures (`speed.ts`). */
	| { readonly type: "times"; readonly action: number; readonly server: ServerSteps }
	/** The answer to `leave`: whether all typed input of this socket arrived. */
	| { readonly type: "left"; readonly isWhole: boolean };

const Side = int({ min: 1, max: 1000 });
const Color = str({ pattern: "^#[0-9a-f]{6}$" });

/** The page's look: hc answers a program's questions about it. */
const Display = obj({ fg: Color, bg: Color, cell: obj({ width: Side, height: Side }) });

/** The page's look. */
export type Display = Static<typeof Display>;

/** Whether hc would hear the same look. */
export function sameDisplay(a: Display, b: Display): boolean {
	return a.fg === b.fg && a.bg === b.bg && a.cell.width === b.cell.width && a.cell.height === b.cell.height;
}

/** What the page sends as text, checked by the server. */
export const PageMessage = union([
	/** The first message. */
	obj({
		type: lit("hello"),
		/** The terminal's address: required on a waiting (`~spare`) socket, refused on a fixed one. */
		address: opt(Address),
		/** The cells that fit the page, for a page in use: the terminal gets this size. `null`: it keeps its own. */
		box: nullable(obj({ cols: Side, rows: Side })),
		display: Display,
		/** The number of the way that the page measures: the server answers with its `times`. */
		action: opt(int({ min: 0, max: 0xffff_ffff })),
	}),
	/** The person uses the page: the terminal gets this size, the cells that fit the page. */
	obj({ type: lit("take"), cols: Side, rows: Side }),
	obj({ type: lit("display"), display: Display }),
	/** What the page's terminal of link `screen` reports of its size to a program that asked for it (mode 2048). */
	obj({
		type: lit("size-report"),
		screen: int({ min: 0 }),
		report: str({ pattern: "^\\x1b\\[48(;[0-9]{1,6}){4}t$" }),
	}),
	/** The person chose the terminal again after the page heard of missing input: input is taken again. */
	obj({ type: lit("chosen") }),
	/** Behind input whose answers the page must tell from later ones: it wants `marked`. The number rises. */
	obj({ type: lit("mark"), mark: int({ min: 1 }) }),
	/** The last message: the page wants `left`. */
	obj({ type: lit("leave") }),
	/** Output of link `screen` that the page has parsed since its last `ack`. */
	obj({ type: lit("ack"), screen: int({ min: 0 }), bytes: int({ min: 1, max: 0xffff_ffff }) }),
]);

/** What the page sends as text. */
export type PageMessage = Static<typeof PageMessage>;

/** How often the server sends a beat. */
export const BEAT_MS = 1_000;

/** Without a beat for this long the link of page and server counts as lost, and input this old is dropped. */
export const LOST_MS = 3_000;

/** The wait before the whole way to the program is asked for an answer again: hc is silent when a machine goes away. */
export const PROBE_MS = 500;

/**
 * How long this answer may take, while hc sends nothing else: input that is typed meanwhile can run after a freeze, so
 * short. A network that loses a packet sends it again within this time (README, "A lost link").
 */
export const PROBE_ANSWER_MS = 1_000;

/**
 * How long before the news of a loss typed input can be that the loss took. On its way to Pi it may take `LOST_MS`. Then
 * the link to hc can be dead for one round of the question. The news of it takes `LOST_MS` at most, because after that
 * the page counts its own link as lost. A beat more is the margin.
 */
export const FRESH_MS = LOST_MS + PROBE_MS + PROBE_ANSWER_MS + LOST_MS + BEAT_MS;

/** How long a waiting (`~spare`) socket stays open without a `hello` before the server closes it. */
export const SPARE_IDLE_MS = 120_000;

/** The close after which the page attaches no more: the person is no owner (now). */
export const CLOSE_FORBIDDEN = 4403;

/** The close after which the page attaches again: the server can't follow the person's right any more. */
export const CLOSE_RESTART = 1012;

/** The close for a bad or repeated `hello` (RFC 6455 policy violation). */
export const CLOSE_POLICY = 1008;

/** The close of a waiting (`~spare`) socket that sat unused past `SPARE_IDLE_MS`. */
export const CLOSE_SPARE_IDLE = 4408;

/** The close when a sign-in already holds the maximum number of waiting (`~spare`) sockets. */
export const CLOSE_SPARE_LIMIT = 4429;

/** What an input frame holds: what the person typed, pasted or dropped, or a report of the mouse and its wheel. */
export type InputKind = "typed" | "report";

/** The first byte of a frame with a report. Every other one is typed: input of an unknown kind must not get lost silently. */
export const REPORT = 1;

/** The bytes before the input in a frame: the kind, a uint8, the beat, a float64, and the number of the screen, a uint32. */
export const INPUT_HEAD = 13;

/** The input `bytes`, made on the screen number `screen`, as a frame that carries the last beat `at`. */
export function inputFrame(kind: InputKind, at: number, screen: number, bytes: Uint8Array): Uint8Array<ArrayBuffer> {
	const frame = new Uint8Array(INPUT_HEAD + bytes.length);
	const head = new DataView(frame.buffer);
	head.setUint8(0, kind === "report" ? REPORT : 0);
	head.setFloat64(1, at);
	head.setUint32(9, screen);
	frame.set(bytes, INPUT_HEAD);
	return frame;
}
