// What the command and a server in the foreground print: without terminal controls on a terminal, each byte elsewhere.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { printShown, shown, shownUnlessJson } from "../src/terminal-text.ts";

const TEXT = "a\u001b[1;31mb\u001b[0m\tc\u001b]0;title\u0007\u001b]8;;link\u001b\\d\u009b1m\r\ne\u001b(B\u0000f";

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

describe("text for a terminal", () => {
	it("has no control but tabs and newlines", () => {
		assert.equal(shown(TEXT), "ab\tcd1m\nef");
		assert.equal(shown("plain é 漢 🙂\n"), "plain é 漢 🙂\n");
	});

	it("is what a terminal gets; a pipe gets each byte", () => {
		const terminal = stream(true);
		const pipe = stream(false);
		printShown([terminal.stream, pipe.stream]);
		let done = 0;
		for (const each of [terminal, pipe]) each.stream.write(TEXT, () => done++);
		assert.deepEqual(terminal.got, [shown(TEXT)]);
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
		assert.deepEqual(terminal.got, [shown(TEXT), "", "漢", "2J"]);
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

	it("beside JSON: a value as it is, each other line without controls", () => {
		const json = JSON.stringify({ name: "a\u009bb", text: TEXT });
		const terminal = stream(true);
		const pipe = stream(false);
		printShown([terminal.stream, pipe.stream], shownUnlessJson);
		for (const each of [terminal, pipe]) {
			each.stream.write(`${json}\n`);
			each.stream.write(`pi-roam: ${TEXT}\n`);
			each.stream.write(`${json}\n${TEXT}\n`);
		}
		const line = `${TEXT.split("\n").map(shown).join("\n")}\n`;
		assert.deepEqual(terminal.got, [`${json}\n`, `pi-roam: ${line}`, `${json}\n${line}`]);
		assert.deepEqual(pipe.got, [`${json}\n`, `pi-roam: ${TEXT}\n`, `${json}\n${TEXT}\n`]);
		const pretty = JSON.stringify({ name: "a\u009bb" }, null, 2);
		assert.equal(shownUnlessJson(pretty), pretty);
	});

	describe("an error that ends the program", () => {
		const helper = JSON.stringify(new URL("../src/terminal-text.ts", import.meta.url).href);
		/** Runs a program that ends with an error, on a stand-in terminal or not. */
		function ended(terminal: boolean, listener = ""): { status: number | null; stderr: string } {
			const program = `import { printShown, printUncaught } from ${helper};
Object.defineProperty(process.stderr, "isTTY", { value: ${terminal} });
printShown([process.stderr]);
printUncaught();
${listener}
setTimeout(() => { throw new Error("a\\u001b[2Jb"); }, 1);`;
			const args = [
				...process.execArgv.filter((arg) => arg.startsWith("--conditions")),
				"--input-type=module",
				"-e",
				program,
			];
			return spawnSync(process.execPath, args, { encoding: "utf8", timeout: 20_000 });
		}

		it("is printed without controls on a terminal", () => {
			const { status, stderr } = ended(true);
			assert.equal(status, 1);
			assert.match(stderr, /^Error: ab\n/);
			assert.equal(stderr, shown(stderr));
		});

		it("is printed by Node elsewhere", () => {
			const { status, stderr } = ended(false);
			assert.equal(status, 1);
			assert.ok(stderr.includes("Error: a\u001b[2Jb"));
		});

		it("is left to another listener", () => {
			const { status, stderr } = ended(true, 'process.on("uncaughtException", () => process.exit(7));');
			assert.equal(status, 7);
			assert.equal(stderr, "");
		});
	});
});
