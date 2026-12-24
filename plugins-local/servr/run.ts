// Runs a program without a shell, in a process group of its own, with a time limit and a limit on its output.

import { spawn } from "node:child_process";
import type { Failure, Why } from "./own.ts";

/** A read or a write that failed, with what an owner is told. */
export class ServrFailure extends Error {
	readonly failure: Failure;

	constructor(why: Why, detail = "") {
		super(`servr: ${why}`);
		this.name = "ServrFailure";
		this.failure = { why, detail };
	}
}

/** How a program ended, and what it printed. */
export type Ran = { readonly code: number; readonly stdout: Buffer };

/** The most bytes that a program may print. */
const OUTPUT_MAX = 32 * 1024 * 1024;

/** How long the output is read after the program ended: a child that it left behind can hold it open for good. */
const DRAIN_MS = 1000;

/**
 * Runs `program` with `input`; a `ServrFailure` when it isn't there, runs past `timeoutMs` or prints too much. Nothing
 * that it said on its error output comes back: it can hold an address.
 */
export function run(program: string, args: readonly string[], input: string, timeoutMs: number): Promise<Ran> {
	return new Promise((resolve, reject) => {
		const child = spawn(program, args, { detached: true, stdio: ["pipe", "pipe", "ignore"] });
		const chunks: Buffer[] = [];
		let size = 0;
		let stopped: Why | undefined;
		let drain: NodeJS.Timeout | undefined;
		const stop = (why: Why) => {
			stopped ??= why;
			try {
				// The group: what it started ends with it.
				if (child.pid !== undefined) process.kill(-child.pid, "SIGKILL");
			} catch {
				// It ended meanwhile.
			}
		};
		const timer = setTimeout(() => stop("timeout"), timeoutMs);
		child.stdout.on("data", (chunk: Buffer) => {
			size += chunk.length;
			if (size > OUTPUT_MAX) stop("too-large");
			else chunks.push(chunk);
		});
		child.on("error", (error: NodeJS.ErrnoException) => {
			clearTimeout(timer);
			const missing = error.code === "ENOENT" || error.code === "EACCES";
			reject(new ServrFailure(missing ? "no-program" : "failed", program));
		});
		child.on("exit", () => {
			clearTimeout(timer);
			drain = setTimeout(() => child.stdout.destroy(), DRAIN_MS);
		});
		child.on("close", (code) => {
			clearTimeout(drain);
			if (stopped !== undefined) reject(new ServrFailure(stopped));
			else if (code === null) reject(new ServrFailure("failed"));
			else resolve({ code, stdout: Buffer.concat(chunks) });
		});
		// A program that ends before it read its input: its exit code says why.
		child.stdin.on("error", () => {});
		child.stdin.end(input);
	});
}
