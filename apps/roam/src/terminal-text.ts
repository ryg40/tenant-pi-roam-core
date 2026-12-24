// Text for a terminal, without control sequences: what `pi-roam` and a server in the foreground print.

import { StringDecoder } from "node:string_decoder";

// A CSI sequence, an OSC, DCS or similar sequence, another escape sequence, or a control character but a tab or newline.
// The text of an OSC or similar sequence stops at a control character.
const CONTROL =
	// biome-ignore lint/suspicious/noControlCharactersInRegex: the controls are what is stripped.
	/\x1b\[[0-?]*[ -/]*[@-~]|\x1b[\]PX^_][^\x00-\x1f\x7f-\x9f]*(?:\x07|\x1b\\)|\x1b[ -/]*[0-~]|[\x00-\x08\x0b-\x1f\x7f-\x9f]/g;

/** `text` without terminal controls (escape sequences and control characters but newlines and tabs). */
export function shown(text: string): string {
	return text.replace(CONTROL, "");
}

/** `text` with each JSON value as it is, and each other line as {@link shown} gives it. */
export function shownUnlessJson(text: string): string {
	if (isJson(text)) return text;
	return text
		.split("\n")
		.map((line) => (isJson(line) ? line : shown(line)))
		.join("\n");
}

function isJson(text: string): boolean {
	try {
		JSON.parse(text);
		return true;
	} catch {
		return false;
	}
}

/**
 * Prints text as `clean` gives it to each of `streams` that is a terminal. Bytes are read as UTF-8, and a character cut
 * between two writes stays whole. A pipe or a file gets each byte.
 */
export function printShown(
	streams: readonly NodeJS.WriteStream[] = [process.stdout, process.stderr],
	clean: (text: string) => string = shown,
): void {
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
			return write(clean(decoder.write(bytes)), ...rest);
		}) as typeof stream.write;
	}
}

/**
 * Prints an error that nothing caught, then ends the program with 1, as Node does. Node writes such an error past
 * `write`, so {@link printShown} does not see it. Only when `stderr` is a terminal, and not when the program has another
 * listener for such an error.
 */
export function printUncaught(stderr: NodeJS.WriteStream = process.stderr): void {
	if (!stderr.isTTY) return;
	process.prependOnceListener("uncaughtException", (error) => {
		if (process.listenerCount("uncaughtException") > 0) return;
		console.error(error);
		process.exit(1);
	});
}
