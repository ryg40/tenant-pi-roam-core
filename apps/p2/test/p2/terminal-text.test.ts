// What p2's programs print: without terminal controls but colors on a terminal, each byte elsewhere.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { printShown, shown } from "../../src/runtime/terminal-text.ts";

const COLOR = "\u001b[1;31m";
const TEXT = `a${COLOR}b\u001b[0m\tc\u001b]0;title\u0007\u001b[2Jd\u009b1m\r\ne\u001b(B\u0000f`;
const CLEAN = `a${COLOR}b\u001b[0m\tcd1m\nef`;

/** A stream that keeps what it gets. */
function stream(isTTY: boolean): { stream: NodeJS.WriteStream; got: unknown[] } {
	const got: unknown[] = [];
	const write = (chunk: unknown, done?: () => void): boolean => {
		got.push(chunk);
		done?.();
		return true;
	};
	return { stream: { isTTY, write } as unknown as NodeJS.WriteStream, got };
}

/** Runs a program that calls `printShown` with a terminal as stderr, then `rest`, and ends with an error. */
function failing(rest: string): { status: number | null; stderr: string } {
	const code = `import { printShown } from ${JSON.stringify(new URL("../../src/runtime/terminal-text.ts", import.meta.url).href)};
		process.stderr.isTTY = true;
		printShown();
		${rest}
		throw new Error(${JSON.stringify(TEXT)});`;
	return spawnSync(process.execPath, ["--input-type=module", "--eval", code], { encoding: "utf8" });
}

describe("text for a terminal", () => {
	it("has no control but colors, tabs and newlines", () => {
		assert.equal(shown(TEXT), CLEAN);
		assert.equal(shown(CLEAN), CLEAN);
		assert.equal(shown("plain é 漢 🙂\n"), "plain é 漢 🙂\n");
	});

	it("is what a terminal gets; a pipe gets each byte", () => {
		const terminal = stream(true);
		const pipe = stream(false);
		printShown([terminal.stream, pipe.stream]);
		let done = 0;
		for (const each of [terminal, pipe]) each.stream.write(TEXT, () => done++);
		assert.deepEqual(terminal.got, [CLEAN]);
		assert.deepEqual(pipe.got, [TEXT]);
		assert.equal(done, 2);
	});

	it("reads bytes as text, with a character that is cut between two writes", () => {
		const terminal = stream(true);
		const pipe = stream(false);
		printShown([terminal.stream, pipe.stream]);
		const bytes = Buffer.from(TEXT);
		const cut = Buffer.from("漢\u009b2J");
		const chunks = [bytes, new Uint8Array(cut.subarray(0, 2)), cut.subarray(2, 4), cut.subarray(4)];
		const order: number[] = [];
		for (const each of [terminal, pipe])
			for (const [index, chunk] of chunks.entries())
				assert.equal(
					each.stream.write(chunk, () => order.push(index)),
					true,
				);
		assert.deepEqual(terminal.got, [CLEAN, "", "漢", "2J"]);
		assert.deepEqual(pipe.got, chunks);
		assert.deepEqual(order, [0, 1, 2, 3, 0, 1, 2, 3]);
	});

	it("reads a string by its encoding", () => {
		const terminal = stream(true);
		printShown([terminal.stream]);
		let done = 0;
		for (const encoding of ["hex", "base64", "latin1", "utf8"] as const)
			terminal.stream.write(Buffer.from("a\u001b[2Jb").toString(encoding), encoding, () => done++);
		assert.deepEqual(terminal.got, ["ab", "ab", "ab", "ab"]);
		assert.equal(done, 4);
	});

	it("is what an error that ends the program prints, with exit code 1", () => {
		const { status, stderr } = failing("");
		assert.equal(status, 1);
		assert.ok(stderr.includes(`Error: ${CLEAN}`));
	});

	it("leaves the error to another listener and its exit code", () => {
		const { status, stderr } = failing(
			'process.once("uncaughtException", () => { console.error("own report"); process.exit(7); });',
		);
		assert.equal(status, 7);
		assert.equal(stderr, "own report\n");
	});
});
