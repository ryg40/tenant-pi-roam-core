// Runs `git` with a limit on its time, its output and its memory, in a process group of its own.

import { spawn } from "node:child_process";
import type { Why } from "./own.ts";

/** Something that the page cannot have, with the reason that it is told. */
export class Refusal extends Error {
	readonly why: Why;
	readonly detail: string;

	constructor(why: Why, detail = "") {
		super(`worktrees: ${why}${detail === "" ? "" : `: ${detail}`}`);
		this.name = "Refusal";
		this.why = why;
		this.detail = detail;
	}
}

/** How `git` is run: its whole environment, its folder, and its limits. */
export type RunOptions = {
	readonly env: Readonly<Record<string, string>>;
	readonly cwd: string;
	readonly timeMs: number;
	readonly maxBytes: number;
};

/** How `git` ended. `cut`: it printed more than `maxBytes`, and was ended there. */
export type Ran = { readonly code: number; readonly out: string; readonly error: string; readonly cut: boolean };

/** The most that is kept of the error output: its end, where a program says why it stopped. */
const ERROR_MAX = 4096;

/** How long `git` may clean up after its time is over. */
const CLEAN_UP_MS = 3_000;

/**
 * Sets the limit and becomes `git`: a repository can make Git read a file that never ends. 1 GiB of data (`-d`, in KiB)
 * leaves out the packs, which Git maps and does not copy. A system without this limit runs Git without it.
 */
const LIMITED = 'ulimit -d 1048576 2>/dev/null; exec git "$@"';

/** What the shell answers when there is no `git`. */
const NOT_FOUND = 127;

/** Runs `git <args>`; a `Refusal` when there is none, when its folder is gone, or when it runs past its time. */
export function runGit(args: readonly string[], options: RunOptions): Promise<Ran> {
	const { promise, resolve, reject } = Promise.withResolvers<Ran>();
	// The text of the shell is constant, and the arguments are only its parameters.
	const child = spawn("/bin/sh", ["-c", LIMITED, "git", ...args], {
		cwd: options.cwd,
		env: { ...options.env },
		detached: true,
		stdio: ["ignore", "pipe", "pipe"],
	});
	const end = (signal: "SIGTERM" | "SIGKILL") => {
		if (child.pid === undefined) return;
		try {
			process.kill(-child.pid, signal);
		} catch {
			// The group is gone already.
		}
	};
	const chunks: Buffer[] = [];
	let size = 0;
	let cut = false;
	let late = false;
	let error = "";
	let killer: ReturnType<typeof setTimeout> | undefined;
	const timer = setTimeout(() => {
		late = true;
		// On this signal Git takes away what it had only begun.
		end("SIGTERM");
		killer = setTimeout(() => end("SIGKILL"), CLEAN_UP_MS);
	}, options.timeMs);
	child.stdout.on("data", (chunk: Buffer) => {
		if (cut) return;
		cut = size + chunk.length > options.maxBytes;
		if (cut) return end("SIGKILL");
		size += chunk.length;
		chunks.push(chunk);
	});
	child.stderr.on("data", (chunk: Buffer) => {
		error = `${error}${chunk.toString("utf8")}`.slice(-ERROR_MAX);
	});
	child.on("error", (cause) => {
		clearTimeout(timer);
		reject(new Refusal("no-folder", cause.message));
	});
	// A program that a hook left behind can keep the output open: the end of `git` counts, and a moment for its output.
	child.on("exit", (code) => {
		clearTimeout(timer);
		clearTimeout(killer);
		const settle = () => {
			clearTimeout(lingering);
			child.stdout.destroy();
			child.stderr.destroy();
			if (late) reject(new Refusal("timeout"));
			else if (code === NOT_FOUND) reject(new Refusal("no-git"));
			else resolve({ code: code ?? -1, out: Buffer.concat(chunks).toString("utf8"), error: lastLines(error), cut });
		};
		const lingering = setTimeout(settle, 1_000);
		child.on("close", settle);
	});
	return promise;
}

/**
 * The variables `names` of the Pi's environment that are set, and the family of the Pi, so that a `pi-roam` that the
 * program starts acts on that family: Git gets no other, so no secret of the Pi.
 */
export function environment(names: readonly string[]): Record<string, string> {
	return Object.fromEntries(
		[...names, "PI_ROAM_FAMILY"].flatMap((name) => (process.env[name] ? [[name, process.env[name]]] : [])),
	);
}

/** The last three lines on one line. */
function lastLines(text: string): string {
	return text.trim().split("\n").slice(-3).join(" ").slice(-500).toWellFormed();
}
