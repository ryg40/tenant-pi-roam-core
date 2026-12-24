// Runs a program without a shell, with a time limit and a limit on its output.

import { execFile } from "node:child_process";
import type { Failure, Why } from "./own.ts";

/** A read or a change that failed, with what an owner is told. */
export class StoreFailure extends Error {
	readonly failure: Failure;

	constructor(why: Why, detail = "") {
		super(`artifacts: ${why}${detail === "" ? "" : `: ${detail}`}`);
		this.name = "StoreFailure";
		this.failure = { why, detail };
	}
}

/** How a program is run: its time, the most bytes it may print, and its standard input. */
export type RunLimits = { readonly timeoutMs: number; readonly maxBytes: number; readonly input?: string };

/** How a program ended. */
export type Ran = { readonly code: number; readonly stdout: Buffer; readonly stderr: string };

/** Runs `program`; a `StoreFailure` when it isn't there, runs past its time or prints too much. */
export function run(program: string, args: readonly string[], limits: RunLimits): Promise<Ran> {
	return new Promise((resolve, reject) => {
		const child = execFile(
			program,
			args,
			// SIGKILL: a program that ignores SIGTERM would hold the read past its time.
			{ encoding: "buffer", timeout: limits.timeoutMs, maxBuffer: limits.maxBytes, killSignal: "SIGKILL" },
			(error, stdout, stderr) => {
				if (error === null) resolve({ code: 0, stdout, stderr: "" });
				else if (error.code === "ENOENT" || error.code === "EACCES")
					reject(new StoreFailure("no-program", program));
				else if (error.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") reject(new StoreFailure("too-large"));
				else if (typeof error.code === "number") resolve({ code: error.code, stdout, stderr: lastLine(stderr) });
				else reject(new StoreFailure("timeout"));
			},
		);
		// A program that ends before it read its input: how it ended says why.
		child.stdin?.on("error", () => {});
		child.stdin?.end(limits.input ?? "");
	});
}

/** The most characters of a program's words that are shown. */
const DETAIL_MAX = 300;

/** The last line with text of an error output: a program's own reason comes after its warnings. */
function lastLine(stderr: Buffer): string {
	const lines = stderr.toString("utf8").split("\n");
	return (lines.findLast((line) => line.trim() !== "") ?? "").trim().slice(0, DETAIL_MAX).toWellFormed();
}
