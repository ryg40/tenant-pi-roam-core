// The mode `screen`: the text of one terminal of this machine, from `hc read`, which changes nothing there.
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

import { hcError, hcTimeout, noHc, SNAPSHOT_MS } from "./hc.mjs";
import { parseObject } from "./lines.mjs";
import { BridgeError } from "./output.mjs";
import { runHc, stopPrograms } from "./programs.mjs";
import { splitAddress } from "./terminals.mjs";

/** The most bytes of the text: its last part stays. */
const SCREEN_BYTES = 65_536;

/** The document of the mode `screen`. Rejects with the reason of `stop` when it aborts. */
export async function screenDocument(address, stop) {
	if (splitAddress(address).machine !== null) {
		throw new BridgeError("other_machine", "The screen of a terminal on another machine cannot be read.");
	}
	const { code, stdout } = await readScreen(address, stop);
	if (code !== 0) throw hcError(code);
	const answer = parseObject(stdout);
	if (typeof answer?.text !== "string") throw hcError(-1);
	return { v: 1, address, ...lastPart(plainText(answer.text), SCREEN_BYTES) };
}

async function readScreen(address, stop) {
	stop.throwIfAborted();
	const onStop = () => stopPrograms();
	stop.addEventListener("abort", onStop, { once: true });
	try {
		return await runHc(["read", "--json", "--", address], { limit: SNAPSHOT_MS });
	} catch (error) {
		throw error.notStarted ? noHc() : hcTimeout();
	} finally {
		stop.removeEventListener("abort", onStop);
		stop.throwIfAborted();
	}
}

// The states of plainText(): the text, ESC, ESC with intermediate bytes, a CSI sequence, a control
// string. The transitions follow the parser of Ghostty (vendor/ghostty/src/terminal/parse_table.zig
// of herdr-core).
const TEXT = 0;
const ESCAPE = 1;
const ESCAPE_MORE = 2;
const CSI = 3;
const OSC = 4;
// DCS, SOS, PM and APC: only ST ends them, not BEL.
const STRING = 5;
// The control strings and CSI, after ESC (7-bit) and as one C1 character (8-bit).
const AFTER_ESC = { "[": CSI, "]": OSC, P: STRING, X: STRING, "^": STRING, _: STRING };
const C1 = { 155: CSI, 157: OSC, 144: STRING, 152: STRING, 158: STRING, 159: STRING };

/**
 * The text without the control sequences of a terminal, as a terminal parses them (the state
 * machine of the DEC VT500): CSI, the control strings OSC, DCS, SOS, PM and APC in their 7-bit
 * (ESC ]) and 8-bit (U+009D) forms, and ESC sequences with their intermediate bytes. ESC, CAN and
 * SUB end any sequence. In a control string, only ST (ESC \ or U+009C) ends it, and BEL also ends
 * OSC: each other character, also a C1 character, is its payload. Outside a control string, a C1
 * character ends a sequence. A string with no end runs to the end of the text. A line feed and a
 * tab stay, also inside ESC and CSI (a terminal executes them there); each other control character
 * goes, so a CR LF line end is one line feed.
 */
function plainText(text) {
	const parts = [];
	let state = TEXT;
	let from = 0;
	const leave = (at) => {
		if (state === TEXT && at > from) parts.push(text.slice(from, at));
	};
	for (let at = 0; at < text.length; at += 1) {
		const c = text.charCodeAt(at);
		let next = state;
		if (c === 0x1b) next = ESCAPE;
		else if (c === 0x18 || c === 0x1a) next = TEXT;
		else if (state === OSC || state === STRING) {
			if (c !== 0x9c && !(state === OSC && c === 0x07)) continue;
			next = TEXT;
		} else if (c >= 0x80 && c <= 0x9f) next = C1[c] ?? TEXT;
		else if (state === TEXT) {
			if (c >= 0x20 ? c !== 0x7f : c === 0x0a || c === 0x09) continue;
		} else if (c === 0x0a || c === 0x09) {
			parts.push(text[at]);
			continue;
		} else if (c < 0x20 || c === 0x7f) continue;
		else if (state === ESCAPE) next = AFTER_ESC[text[at]] ?? (c < 0x30 ? ESCAPE_MORE : TEXT);
		else if (state === ESCAPE_MORE) next = c < 0x30 ? ESCAPE_MORE : TEXT;
		else if (state === CSI) next = c >= 0x40 && c <= 0x7e ? TEXT : CSI;
		// This character is no text: the text before it stays, and the text starts again after it.
		leave(at);
		state = next;
		from = at + 1;
	}
	leave(text.length);
	return parts.join("");
}

/** The last part of a text within `limit` UTF-8 bytes, cut at a character: { text, cut }. */
function lastPart(text, limit) {
	const bytes = Buffer.from(text, "utf8");
	if (bytes.length <= limit) return { text, cut: false };
	let from = bytes.length - limit;
	// Not inside a character: its continuation bytes are 10xxxxxx.
	while (from < bytes.length && (bytes[from] & 0xc0) === 0x80) from += 1;
	return { text: bytes.subarray(from).toString("utf8"), cut: true };
}
