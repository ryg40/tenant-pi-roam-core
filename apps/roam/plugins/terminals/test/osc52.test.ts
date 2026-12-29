// Clipboard writes of programs in the output (`osc52.ts`): each whole, valid write is given one time, however the output
// is cut; a read, a write to the primary selection, broken text, a write that another sequence breaks off, one after a
// new screen and one that is too long are none.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Osc52 } from "../osc52.ts";

const base64 = (text: string) => Buffer.from(text).toString("base64");
const osc = (text: string, target = "c", end = "\x07") => `\x1b]52;${target};${base64(text)}${end}`;

/** The writes in `output`, fed in pieces of `size` bytes. */
function writes(output: string, size = Number.POSITIVE_INFINITY): string[] {
	const given: string[] = [];
	const parser = new Osc52((text) => given.push(text));
	const bytes = new TextEncoder().encode(output);
	for (let at = 0; at < bytes.length; at += size) parser.feed(bytes.subarray(at, at + size));
	return given;
}

describe("clipboard writes of programs", () => {
	it("gives each write one time, however the output is cut", () => {
		const output = `a\x1b[1mb${osc("één\n二")}c${osc("two", "", "\x1b\\")}\x1b]0;title\x07${osc("", "s0")}`;
		for (const size of [1, 2, 3, 7, 1000]) assert.deepEqual(writes(output, size), ["één\n二", "two", ""], `${size}`);
	});

	it("gives nothing for a read, the primary selection, and what is no whole, valid text", () => {
		const invalid = [
			"\x1b]52;c;?\x07",
			osc("primary", "p"),
			"\x1b]52;c;YWJ*\x07",
			"\x1b]52;c;/w==\x07",
			"\x1b]52;c;YWJj\x18",
			"\x1b]52;c;YWJj\x1b[0m\x07",
			"\x1b]52;c;YWJj",
			"\x1b]152;c;YWJj\x07",
			"\x1bP52;c;YWJj\x07\x1b\\",
		];
		for (const output of invalid) assert.deepEqual(writes(output), [], JSON.stringify(output));
		assert.deepEqual(writes(`${invalid.join("")}${osc("after")}`), ["after"]);
	});

	it("drops a write longer than 1 MiB, and one that a new screen cut", () => {
		const most = "x".repeat(1 << 20);
		assert.equal(writes(osc(most), 65_536)[0]?.length, most.length);
		assert.deepEqual(writes(`${osc(`${most}x`)}${osc("after")}`, 65_536), ["after"]);

		const given: string[] = [];
		const parser = new Osc52((text) => given.push(text));
		parser.feed(new TextEncoder().encode("\x1b]52;c;YWJj"));
		parser.reset();
		parser.feed(new TextEncoder().encode("\x07"));
		assert.deepEqual(given, []);
	});
});
