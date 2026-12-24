// Runs a program without a shell, in a process group of its own, with a time limit and a limit on its output.

import { spawn } from "node:child_process";
import type { Failure, Why } from "./own.ts";
import { veiled } from "./veil.ts";

/** A read or a change that failed, with what an owner is told: `detail` is veiled here, whatever it came from. */
export class SetupFailure extends Error {
	readonly failure: Failure;

	constructor(why: Why, words = "") {
		const detail = veiled(words);
		super(`configuratr: ${why}${detail === "" ? "" : `: ${detail}`}`);
		this.name = "SetupFailure";
		this.failure = { why, detail };
	}
}

/** How a program is run: its time, and its standard input. */
export type RunLimits = { readonly timeoutMs: number; readonly input?: string };

/** The most bytes that a program may print. */
const OUTPUT_MAX = 4 * 1024 * 1024;

/** From the request to end until the group is killed: a save takes its lock and its temporary file away meanwhile. */
const GRACE_MS = 3000;

/** How long the output is read after the program ended: a child that it left behind can hold it open for good. */
const DRAIN_MS = 1_000;

/** What `program` prints; a `SetupFailure` when it isn't there, fails, runs past its time or prints too much. */
export function run(program: string, args: readonly string[], { timeoutMs, input }: RunLimits): Promise<string> {
	return new Promise((resolve, reject) => {
		const child = spawn(program, args, { detached: true, stdio: ["pipe", "pipe", "ignore"] });
		const chunks: Buffer[] = [];
		let size = 0;
		let stopped: Why | undefined;
		let killer: NodeJS.Timeout | undefined;
		let drain: NodeJS.Timeout | undefined;
		const signal = (name: NodeJS.Signals) => {
			try {
				// The group: the inventory of the kit is a child of the child.
				if (child.pid !== undefined) process.kill(-child.pid, name);
			} catch {
				// It ended meanwhile.
			}
		};
		const stop = (why: Why) => {
			if (stopped !== undefined) return;
			stopped = why;
			signal("SIGTERM");
			killer = setTimeout(() => signal("SIGKILL"), GRACE_MS);
		};
		const timer = setTimeout(() => stop("timeout"), timeoutMs);
		const ended = () => {
			clearTimeout(timer);
			clearTimeout(killer);
			clearTimeout(drain);
		};
		child.stdout.on("data", (chunk: Buffer) => {
			size += chunk.length;
			if (size > OUTPUT_MAX) stop("too-large");
			else chunks.push(chunk);
		});
		child.on("error", (error: NodeJS.ErrnoException) => {
			ended();
			const missing = error.code === "ENOENT" || error.code === "EACCES";
			reject(new SetupFailure(missing ? "no-program" : "failed", program));
		});
		child.on("exit", () => {
			drain = setTimeout(() => child.stdout.destroy(), DRAIN_MS);
		});
		child.on("close", (code) => {
			ended();
			if (stopped !== undefined) reject(new SetupFailure(stopped));
			// Its error output stays here: it can hold words of a file.
			else if (code !== 0) reject(new SetupFailure("failed", `${program}: ${code ?? "signal"}`));
			else resolve(Buffer.concat(chunks).toString("utf8"));
		});
		// A program that ends before it read its input: its exit code says why.
		child.stdin.on("error", () => {});
		child.stdin.end(input ?? "");
	});
}
