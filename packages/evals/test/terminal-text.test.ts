import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { printShown, shown } from "../src/terminal-text.ts";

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
	const code = `import { printShown } from ${JSON.stringify(new URL("../src/terminal-text.ts", import.meta.url).href)};
		process.stderr.isTTY = true;
		printShown();
		${rest}
		throw new Error(${JSON.stringify(TEXT)});`;
	return spawnSync(process.execPath, ["--input-type=module", "--eval", code], { encoding: "utf8" });
}

describe("text for a terminal", () => {
	it("has no control but colors, tabs and newlines", () => {
		expect(shown(TEXT)).toBe(CLEAN);
		expect(shown(CLEAN)).toBe(CLEAN);
		expect(shown("plain é 漢 🙂\n")).toBe("plain é 漢 🙂\n");
	});

	it("is what a terminal gets; a pipe gets each byte", () => {
		const terminal = stream(true);
		const pipe = stream(false);
		printShown([terminal.stream, pipe.stream]);
		let done = 0;
		for (const each of [terminal, pipe]) each.stream.write(TEXT, () => done++);
		expect(terminal.got).toEqual([CLEAN]);
		expect(pipe.got).toEqual([TEXT]);
		expect(done).toBe(2);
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
				expect(each.stream.write(chunk, () => order.push(index))).toBe(true);
		expect(terminal.got).toEqual([CLEAN, "", "漢", "2J"]);
		expect(pipe.got).toEqual(chunks);
		expect(order).toEqual([0, 1, 2, 3, 0, 1, 2, 3]);
	});

	it("reads a string by its encoding", () => {
		const terminal = stream(true);
		printShown([terminal.stream]);
		let done = 0;
		for (const encoding of ["hex", "base64", "latin1", "utf8"] as const)
			terminal.stream.write(Buffer.from("a\u001b[2Jb").toString(encoding), encoding, () => done++);
		expect(terminal.got).toEqual(["ab", "ab", "ab", "ab"]);
		expect(done).toBe(4);
	});

	it("is what an error that ends the program prints, with exit code 1", () => {
		const { status, stderr } = failing("");
		expect(status).toBe(1);
		expect(stderr.includes(`Error: ${CLEAN}`)).toBe(true);
	});

	it("leaves the error to another listener and its exit code", () => {
		const { status, stderr } = failing(
			'process.once("uncaughtException", () => { console.error("own report"); process.exit(7); });',
		);
		expect(status).toBe(7);
		expect(stderr).toBe("own report\n");
	});
});
