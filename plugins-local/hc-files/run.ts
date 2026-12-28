// Runs a program without a shell, with a limit on its time and its output, in a process group of its own.

import { spawn } from "node:child_process";
import type { Why } from "./own.ts";

/** Something that the page cannot have, with the reason it is told. */
export class Refusal extends Error {
	readonly why: Why;
	readonly detail: string;

	constructor(why: Why, detail = "") {
		super(`hc-files: ${why}${detail === "" ? "" : `: ${detail}`}`);
		this.name = "Refusal";
		this.why = why;
		this.detail = detail;
	}
}

/** How a program is run: its whole environment, the most bytes that it may print, and its standard input. */
export type RunOptions = {
	readonly env: Readonly<Record<string, string>>;
	readonly cwd: string;
	readonly maxBytes: number;
	readonly input?: string;
	/** What the page calls the program, when it is not `program`. */
	readonly name?: string;
};

/** How a program ended. `cut`: `out` is not all, because it printed more than `maxBytes` or left a child that holds the output. */
export type Ran = { readonly code: number; readonly out: Buffer; readonly error: string; readonly cut: boolean };

/** The longest time that a program may run. */
const TIME_MS = 15_000;

/** How long the output is read after the program ended: a child that it left behind can hold it open for good. */
const DRAIN_MS = 1_000;

/** The most that is kept of a program's error output. */
const ERROR_MAX = 4096;

/** Runs `program`; a `Refusal` when it cannot start (`missing`) or runs past its time. */
export function run(program: string, args: readonly string[], missing: Why, options: RunOptions): Promise<Ran> {
	const { promise, resolve, reject } = Promise.withResolvers<Ran>();
	const child = spawn(program, args, {
		cwd: options.cwd,
		env: { ...options.env },
		shell: false,
		detached: true,
		stdio: ["pipe", "pipe", "pipe"],
	});
	const kill = () => {
		if (child.pid === undefined) return;
		try {
			process.kill(-child.pid, "SIGKILL");
		} catch {
			// The group is gone already.
		}
	};
	const chunks: Buffer[] = [];
	let size = 0;
	let cut = false;
	let late = false;
	let error = "";
	let drain: NodeJS.Timeout | undefined;
	const timer = setTimeout(() => {
		late = true;
		kill();
	}, TIME_MS);
	child.stdout.on("data", (chunk: Buffer) => {
		if (cut) return;
		const room = options.maxBytes - size;
		cut = chunk.length > room;
		chunks.push(cut ? chunk.subarray(0, room) : chunk);
		size += chunk.length;
		if (cut) kill();
	});
	child.stderr.on("data", (chunk: Buffer) => {
		if (error.length < ERROR_MAX) error += chunk.toString("utf8");
	});
	child.on("error", (cause: NodeJS.ErrnoException) => {
		clearTimeout(timer);
		// A folder that is gone gives the same code as a program that is gone.
		reject(new Refusal(cause.code === "ENOENT" || cause.code === "EACCES" ? missing : "failed", cause.message));
	});
	child.on("exit", () => {
		drain = setTimeout(() => {
			cut = true;
			child.stdout.destroy();
			child.stderr.destroy();
		}, DRAIN_MS);
	});
	child.on("close", (code) => {
		clearTimeout(timer);
		clearTimeout(drain);
		if (late) reject(new Refusal("timeout", options.name ?? program));
		else resolve({ code: code ?? -1, out: Buffer.concat(chunks), error: firstLine(error), cut });
	});
	// A program that ends before it read its input: how it ended says why.
	child.stdin.on("error", () => {});
	child.stdin.end(options.input ?? "");
	return promise;
}

/**
 * The variables `names` of the Pi's environment that are set, and the family of the Pi, so that a `pi-roam` that the
 * program starts acts on that family: a program gets no other, so no secret of the Pi.
 */
export function environment(names: readonly string[]): Record<string, string> {
	return Object.fromEntries(
		[...names, "PI_ROAM_FAMILY"].flatMap((name) => (process.env[name] ? [[name, process.env[name]]] : [])),
	);
}

function firstLine(text: string): string {
	return (text.trim().split("\n")[0] ?? "").slice(0, 300).toWellFormed();
}
