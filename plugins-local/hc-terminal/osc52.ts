// Streaming OSC 52 parser for terminal output: decodes clipboard writes up to `CLIPBOARD_MAX` bytes of UTF-8, ignores
// reads (`?`) without replying, drops invalid syntax/base64/UTF-8, and preserves per-byte receipt eligibility from the
// opening ESC through the final terminator byte (BEL or both bytes of ESC `\`), across chunk boundaries.
// It also reports the mark that a shell prints at the end of its prompt (OSC 133;B), when it is no replay.

import type { OutputGate } from "./engine/output-pump.ts";

/** Eligibility of an output chunk for OSC 52 clipboard writes, decided when bytes arrive from the socket. */
export type Osc52Gate = OutputGate;

/** Maximum decoded UTF-8 byte length accepted from an OSC 52 write, as in Herdr (1 MiB). */
export const CLIPBOARD_MAX = 1 << 20;

/** Maximum base64 characters that can decode to `CLIPBOARD_MAX` bytes. */
const BASE64_MAX = Math.ceil(CLIPBOARD_MAX / 3) * 4;

/** One completed non-replayed OSC 52 clipboard write, or why a valid live write was blocked. */
export type Osc52Event =
	| { readonly kind: "write"; readonly text: string }
	| { readonly kind: "blocked"; readonly why: "hidden" | "large" };

/** The end of the prompt of a shell, in output that is no replay. */
export type PromptEvent = { readonly kind: "prompt" };

const ESC = 0x1b;
const BEL = 0x07;
const CAN = 0x18;
const SUB = 0x1a;
const LBRACKET = 0x5b; // [
const RBRACKET = 0x5d; // ]
const BACKSLASH = 0x5c; // \
const SEMICOLON = 0x3b; // ;
const QUESTION = 0x3f; // ?
const EQUALS = 0x3d; // =
const LETTER_B = 0x42; // B

const GATE_ALLOWED = 0;
const GATE_HIDDEN = 1;
const GATE_REPLAY = 2;
type GateRank = 0 | 1 | 2;

type State =
	| "ground"
	| "esc"
	| "osc-cmd"
	| "osc-params"
	| "osc-data"
	| "osc-133"
	| "osc-skip"
	| "osc-esc"
	| "string-skip"
	| "string-esc";

const utf8Fatal = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

/** Base64 lookup table: 0..63 for valid digits, -1 otherwise. */
const B64 = new Int8Array(128).fill(-1);
for (let i = 0; i < 26; i++) {
	B64[65 + i] = i; // A-Z
	B64[97 + i] = 26 + i; // a-z
}
for (let i = 0; i < 10; i++) B64[48 + i] = 52 + i; // 0-9
B64[43] = 62; // +
B64[47] = 63; // /

/** Incremental byte-stream parser for OSC 52 and OSC 133;B sequences across arbitrary chunk boundaries. */
export class Osc52Parser {
	#state: State = "ground";
	#prevOsc: "osc-data" | "osc-skip" = "osc-skip";
	#cmd = "";
	#params = "";
	#data: Uint8Array | undefined;
	#dataLen = 0;
	#tooLarge = false;
	#invalid = false;
	/** The current sequence is OSC 133;B. */
	#isPrompt = false;
	/** Eligibility of the pending `ESC` byte that may introduce an OSC sequence. */
	#escGate: GateRank = GATE_ALLOWED;
	/** Most restrictive eligibility seen on any byte of the current OSC sequence. */
	#gate: GateRank = GATE_ALLOWED;

	/** Clears any in-progress sequence (for a fresh screen or connection). */
	reset(): void {
		this.#state = "ground";
		this.#escGate = GATE_ALLOWED;
		this.#clearOsc();
	}

	/** Scans `bytes` with receipt eligibility `gate`; every byte of a write must be `"allowed"` to emit `"write"`. */
	feed(bytes: Uint8Array, gate: Osc52Gate, onEvent: (event: Osc52Event | PromptEvent) => void): void {
		const len = bytes.length;
		let i = 0;
		let g: GateRank | undefined;
		while (i < len) {
			if (this.#state === "ground") {
				for (;;) {
					const next = bytes.indexOf(ESC, i);
					if (next < 0) return;
					const follow = next + 1;
					// Fast path for CSI escapes (`ESC [`), which make up almost all terminal output.
					if (follow < len && bytes[follow] === LBRACKET) {
						i = follow + 1;
						continue;
					}
					g ??= gateRank(gate);
					this.#escGate = g;
					this.#state = "esc";
					i = follow;
					break;
				}
				if (i >= len) return;
			}
			g ??= gateRank(gate);
			const byte = bytes[i++]!;
			// CAN / SUB abort any in-progress escape or string sequence per ECMA-48.
			if (byte === CAN || byte === SUB) {
				this.reset();
				continue;
			}
			switch (this.#state) {
				case "esc":
					this.#onEsc(byte, g);
					break;
				case "string-skip":
					if (byte === ESC) {
						this.#escGate = g;
						this.#state = "string-esc";
					}
					break;
				case "string-esc":
					if (byte === BACKSLASH) this.#state = "ground";
					else this.#onEsc(byte, g);
					break;
				case "osc-cmd":
					if (g > this.#gate) this.#gate = g;
					if (byte === BEL) this.#resetToGround();
					else if (byte === ESC) this.#enterOscEsc("osc-skip", g);
					else if (byte === SEMICOLON)
						this.#state = this.#cmd === "52" ? "osc-params" : this.#cmd === "133" ? "osc-133" : "osc-skip";
					else if (byte >= 0x30 && byte <= 0x39 && this.#cmd.length < 4) this.#cmd += String.fromCharCode(byte);
					else this.#state = "osc-skip";
					break;
				case "osc-params":
					if (g > this.#gate) this.#gate = g;
					if (byte === BEL) this.#resetToGround();
					else if (byte === ESC) this.#enterOscEsc("osc-skip", g);
					else if (byte === SEMICOLON) {
						this.#state = isClipboardTarget(this.#params) ? "osc-data" : "osc-skip";
					} else if (this.#params.length < 16 && isParamChar(byte)) {
						this.#params += String.fromCharCode(byte);
					} else {
						this.#state = "osc-skip";
					}
					break;
				case "osc-data":
					if (g > this.#gate) this.#gate = g;
					if (byte === BEL) {
						this.#finish(onEvent);
						this.#resetToGround();
					} else if (byte === ESC) {
						this.#enterOscEsc("osc-data", g);
					} else if (this.#gate === GATE_REPLAY || this.#invalid) {
						// Wait for terminator in O(1) memory.
					} else if (this.#dataLen === 0 && byte === QUESTION) {
						// OSC 52 read (`?`): never answered and writes nothing.
						this.#invalid = true;
					} else if (isBase64Byte(byte)) {
						if (this.#tooLarge) {
							// Keep validating characters so garbage oversized strings stay dropped.
						} else if (this.#dataLen >= BASE64_MAX) {
							this.#tooLarge = true;
							this.#data = undefined;
						} else {
							this.#pushData(byte);
						}
					} else {
						this.#invalid = true;
						this.#tooLarge = false;
						this.#data = undefined;
					}
					break;
				case "osc-133":
					if (g > this.#gate) this.#gate = g;
					this.#isPrompt = byte === LETTER_B;
					if (byte === BEL) this.#resetToGround();
					else if (byte === ESC) this.#enterOscEsc("osc-skip", g);
					else this.#state = "osc-skip";
					break;
				case "osc-skip":
					if (g > this.#gate) this.#gate = g;
					if (byte === BEL) {
						this.#finishPrompt(onEvent);
						this.#resetToGround();
					} else if (byte === ESC) this.#enterOscEsc("osc-skip", g);
					break;
				case "osc-esc":
					if (byte === BACKSLASH) {
						if (g > this.#gate) this.#gate = g;
						if (this.#prevOsc === "osc-data") this.#finish(onEvent);
						else this.#finishPrompt(onEvent);
						this.#resetToGround();
					} else {
						// Another escape aborts the previous OSC without executing it; keep `#escGate` of its opening ESC.
						this.#clearOsc();
						this.#onEsc(byte, g);
					}
					break;
			}
		}
	}

	#onEsc(byte: number, g: GateRank): void {
		if (byte === RBRACKET) {
			this.#clearOsc();
			this.#gate = this.#escGate > g ? this.#escGate : g;
			this.#state = "osc-cmd";
		} else if (isStringIntroducer(byte)) {
			this.#state = "string-skip";
		} else if (byte === ESC) {
			this.#escGate = g;
			this.#state = "esc";
		} else {
			this.#state = "ground";
		}
	}

	#enterOscEsc(from: "osc-data" | "osc-skip", g: GateRank): void {
		this.#prevOsc = from;
		this.#escGate = g;
		this.#state = "osc-esc";
	}

	#resetToGround(): void {
		this.#clearOsc();
		this.#state = "ground";
	}

	#pushData(byte: number): void {
		let buf = this.#data;
		if (buf === undefined) {
			buf = new Uint8Array(256);
			this.#data = buf;
		} else if (this.#dataLen >= buf.length) {
			const next = new Uint8Array(Math.min(BASE64_MAX, buf.length * 2));
			next.set(buf);
			buf = next;
			this.#data = buf;
		}
		buf[this.#dataLen++] = byte;
	}

	#clearOsc(): void {
		this.#cmd = "";
		this.#params = "";
		if (this.#data !== undefined && this.#data.length > 4096) this.#data = undefined;
		this.#dataLen = 0;
		this.#tooLarge = false;
		this.#invalid = false;
		this.#isPrompt = false;
		this.#gate = GATE_ALLOWED;
		this.#prevOsc = "osc-skip";
	}

	#finishPrompt(onEvent: (event: PromptEvent) => void): void {
		if (this.#isPrompt && this.#gate !== GATE_REPLAY) onEvent({ kind: "prompt" });
	}

	#finish(onEvent: (event: Osc52Event) => void): void {
		if (this.#gate === GATE_REPLAY || this.#invalid) return;
		if (this.#tooLarge) {
			onEvent({ kind: "blocked", why: blockedWhy(this.#gate) });
			return;
		}
		// A write without a text empties the clipboard, as in Herdr.
		const decoded =
			this.#data === undefined || this.#dataLen === 0 ? new Uint8Array(0) : decodeBase64(this.#data, this.#dataLen);
		if (decoded === undefined) return;
		if (decoded.length > CLIPBOARD_MAX) {
			onEvent({ kind: "blocked", why: blockedWhy(this.#gate) });
			return;
		}
		let text: string;
		try {
			text = utf8Fatal.decode(decoded);
		} catch {
			return;
		}
		if (this.#gate === GATE_HIDDEN) onEvent({ kind: "blocked", why: "hidden" });
		else onEvent({ kind: "write", text });
	}
}

function gateRank(gate: Osc52Gate): GateRank {
	switch (gate) {
		case "allowed":
			return GATE_ALLOWED;
		case "hidden":
			return GATE_HIDDEN;
		case "replay":
			return GATE_REPLAY;
	}
}

function blockedWhy(gate: GateRank): "hidden" | "large" {
	return gate === GATE_HIDDEN ? "hidden" : "large";
}

/** Whether `byte` introduces a non-OSC VT string (DCS, SOS, PM, APC). */
function isStringIntroducer(byte: number): boolean {
	return byte === 0x50 || byte === 0x58 || byte === 0x5e || byte === 0x5f;
}

/** Whether `byte` is a standard OSC 52 selection specifier (`c`, `p`, `q`, `s`, `0`–`7`). */
function isParamChar(byte: number): boolean {
	return byte === 0x63 || byte === 0x70 || byte === 0x71 || byte === 0x73 || (byte >= 0x30 && byte <= 0x37);
}

/** Whether `params` targets the system clipboard, as in Herdr: none, `c`, or a cut buffer (`0` to `7`). */
function isClipboardTarget(params: string): boolean {
	return params === "" || /[c0-7]/.test(params);
}

function isBase64Byte(byte: number): boolean {
	return byte < 128 && (B64[byte]! >= 0 || byte === EQUALS);
}

/** Decodes strict standard padded base64 bytes, at least one; returns `undefined` on malformed input. */
function decodeBase64(input: Uint8Array, len: number): Uint8Array | undefined {
	if (len % 4 !== 0) return undefined;
	let pad = 0;
	if (input[len - 1] === EQUALS) pad += 1;
	if (input[len - 2] === EQUALS) pad += 1;
	const out = new Uint8Array((len / 4) * 3 - pad);
	let at = 0;
	for (let i = 0; i < len; i += 4) {
		const b0 = input[i]!;
		const b1 = input[i + 1]!;
		const b2 = input[i + 2]!;
		const b3 = input[i + 3]!;
		const v0 = B64[b0]!;
		const v1 = B64[b1]!;
		if (v0 < 0 || v1 < 0) return undefined;
		const last = i + 4 === len;
		if (b2 === EQUALS) {
			if (!last || b3 !== EQUALS) return undefined;
			// Non-zero unused trailing bits make invalid base64.
			if ((v1 & 0x0f) !== 0) return undefined;
			out[at++] = (v0 << 2) | (v1 >> 4);
			return out;
		}
		const v2 = B64[b2]!;
		if (v2 < 0) return undefined;
		if (b3 === EQUALS) {
			if (!last) return undefined;
			if ((v2 & 0x03) !== 0) return undefined;
			out[at++] = (v0 << 2) | (v1 >> 4);
			out[at++] = ((v1 & 0x0f) << 4) | (v2 >> 2);
			return out;
		}
		const v3 = B64[b3]!;
		if (v3 < 0) return undefined;
		out[at++] = (v0 << 2) | (v1 >> 4);
		out[at++] = ((v1 & 0x0f) << 4) | (v2 >> 2);
		out[at++] = ((v2 & 0x03) << 6) | v3;
	}
	return out;
}
