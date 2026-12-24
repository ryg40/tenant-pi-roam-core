// Text for a terminal, without control sequences: what p2's programs print outside the drawn screen.

import { StringDecoder } from "node:string_decoder";

// A color or text style, which stays; or a CSI sequence, an OSC, DCS or similar sequence, another escape sequence, or a
// control character but a tab or newline. The text of an OSC or similar sequence stops at a control character.
const CONTROL =
	// biome-ignore lint/suspicious/noControlCharactersInRegex: the controls are what is stripped.
	/(\x1b\[[0-9;:]*m)|\x1b\[[0-?]*[ -/]*[@-~]|\x1b[\]PX^_][^\x00-\x1f\x7f-\x9f]*(?:\x07|\x1b\\)|\x1b[ -/]*[0-~]|[\x00-\x08\x0b-\x1f\x7f-\x9f]/g;

/** `text` without terminal controls (escape sequences and control characters) but colors, newlines and tabs. */
export function shown(text: string): string {
	return text.replace(CONTROL, "$1");
}

/**
 * Prints text as `shown` gives it to each of `streams` that is a terminal. Bytes are read as UTF-8, and a character cut
 * between two writes stays whole. A pipe or a file gets each byte. Called once, at the start of a program.
 */
export function printShown(streams: readonly NodeJS.WriteStream[] = [process.stdout, process.stderr]): void {
	for (const stream of streams) {
		if (!stream.isTTY) continue;
		const decoder = new StringDecoder("utf8");
		const write = stream.write.bind(stream) as (chunk: unknown, ...rest: unknown[]) => boolean;
		stream.write = ((chunk: unknown, ...rest: unknown[]) => {
			// Any caller can write here: a value that is no text is left to the stream, which refuses it.
			if (typeof chunk !== "string" && !ArrayBuffer.isView(chunk)) return write(chunk, ...rest);
			const encoding = typeof rest[0] === "string" ? (rest.shift() as BufferEncoding) : undefined;
			const bytes =
				typeof chunk === "string"
					? Buffer.from(chunk, encoding)
					: Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
			return write(shown(decoder.write(bytes)), ...rest);
		}) as typeof stream.write;
		// Node prints an error that ends the program past `stream.write`: printed here instead, with the same exit code.
		// First in line, so that any other listener is still there to count: the error is left to it.
		if (stream === process.stderr)
			process.prependOnceListener("uncaughtException", (error) => {
				if (process.listenerCount("uncaughtException") > 0) return;
				console.error(error);
				process.exit(1);
			});
	}
}
