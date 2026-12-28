// Runs a program without a shell, in a process group of its own, with a time limit and a limit on its output.
// Includes `LineProcess` for keeping a line-framed helper (like `bridge.ts`) warm across requests with idle shutdown.

import { type ChildProcessByStdio, spawn } from "node:child_process";
import type { Readable, Writable } from "node:stream";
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

/** The most bytes that a program or one line answer may print. */
const OUTPUT_MAX = 4 * 1024 * 1024;

/** From the request to end until the group is killed: a save takes its lock and its temporary file away meanwhile. */
const GRACE_MS = 3000;

/** How long the output is read after the program ended: a child that it left behind can hold it open for good. */
const DRAIN_MS = 1_000;

function signalGroup(pid: number | undefined, name: NodeJS.Signals): void {
	if (pid === undefined) return;
	try {
		process.kill(-pid, name);
	} catch {
		// It ended meanwhile.
	}
}

/** What `program` prints; a `SetupFailure` when it isn't there, fails, runs past its time or prints too much. */
export function run(program: string, args: readonly string[], { timeoutMs, input }: RunLimits): Promise<string> {
	return new Promise((resolve, reject) => {
		const child = spawn(program, args, { detached: true, stdio: ["pipe", "pipe", "ignore"] });
		const chunks: Buffer[] = [];
		let size = 0;
		let stopped: Why | undefined;
		let killer: NodeJS.Timeout | undefined;
		let drain: NodeJS.Timeout | undefined;
		const stop = (why: Why) => {
			if (stopped !== undefined) return;
			stopped = why;
			signalGroup(child.pid, "SIGTERM");
			killer = setTimeout(() => signalGroup(child.pid, "SIGKILL"), GRACE_MS);
			killer.unref();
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
			drain.unref();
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

type PendingLine = {
	readonly line: string;
	readonly timeoutMs: number;
	readonly resolve: (answer: string) => void;
	readonly reject: (error: SetupFailure) => void;
};

type LiveChild = {
	readonly child: ChildProcessByStdio<Writable, Readable, null>;
	readonly chunks: Buffer[];
	size: number;
	grace: NodeJS.Timeout | undefined;
	killer: NodeJS.Timeout | undefined;
};

/**
 * A persistent line-framed child process (`stdin` JSON line -> `stdout` JSON line) kept warm across requests, with
 * per-request timeout, output cap, process-group SIGTERM/SIGKILL cleanup, and idle shutdown.
 */
export class LineProcess {
	readonly #program: string;
	readonly #args: readonly string[];
	readonly #initLine: string;
	readonly #idleMs: number;
	readonly #queue: PendingLine[] = [];
	#live: LiveChild | undefined;
	#active: { readonly item: PendingLine; readonly timer: NodeJS.Timeout } | undefined;
	#idleTimer: NodeJS.Timeout | undefined;

	constructor(program: string, args: readonly string[], initLine: string, idleMs: number) {
		this.#program = program;
		this.#args = args;
		this.#initLine = initLine;
		this.#idleMs = idleMs;
	}

	/** Sends one line and awaits its single-line response. */
	call(line: string, timeoutMs: number): Promise<string> {
		return new Promise((resolve, reject) => {
			this.#queue.push({ line, timeoutMs, resolve, reject });
			this.#pump();
		});
	}

	/** Terminates any running child (e.g. after framing error) without failing future calls. */
	reset(): void {
		this.#clearIdle();
		if (this.#active !== undefined) {
			clearTimeout(this.#active.timer);
			const active = this.#active.item;
			this.#active = undefined;
			active.reject(new SetupFailure("failed", `${this.#program}: reset`));
		}
		this.#killLive();
	}

	/** If currently idle, closes the child after `ms` (used when the last reader leaves). */
	idleSoon(ms: number): void {
		if (this.#live === undefined || this.#active !== undefined || this.#queue.length > 0) return;
		this.#armIdle(ms);
	}

	/** Closes the child gracefully (EOF first, signal only after grace time) and rejects every pending request. */
	close(): void {
		this.#clearIdle();
		const queued = this.#queue.splice(0);
		if (this.#active !== undefined) {
			clearTimeout(this.#active.timer);
			const active = this.#active.item;
			this.#active = undefined;
			active.reject(new SetupFailure("failed", `${this.#program}: closed`));
		}
		for (const item of queued) item.reject(new SetupFailure("failed", `${this.#program}: closed`));
		const live = this.#live;
		if (live === undefined) return;
		this.#live = undefined;
		this.#closeGracefully(live);
	}

	#pump(): void {
		if (this.#active !== undefined) return;
		const next = this.#queue.shift();
		if (next === undefined) {
			if (this.#live !== undefined) this.#armIdle(this.#idleMs);
			return;
		}
		this.#clearIdle();
		const live = this.#ensureChild();
		const timer = setTimeout(() => {
			if (this.#active?.item !== next) return;
			this.#failActive(live, "timeout");
		}, next.timeoutMs);
		this.#active = { item: next, timer };
		live.child.stdin.write(`${next.line}\n`);
	}

	#ensureChild(): LiveChild {
		if (this.#live !== undefined) return this.#live;
		const child = spawn(this.#program, this.#args, { detached: true, stdio: ["pipe", "pipe", "ignore"] });
		const live: LiveChild = { child, chunks: [], size: 0, grace: undefined, killer: undefined };
		this.#live = live;

		child.stdin.on("error", () => {});
		child.stdout.on("data", (chunk: Buffer) => {
			if (this.#live !== live) return;
			this.#onData(live, chunk);
		});
		child.on("error", (error: NodeJS.ErrnoException) => {
			clearTimeout(live.grace);
			clearTimeout(live.killer);
			if (this.#live !== live) return;
			this.#live = undefined;
			const missing = error.code === "ENOENT" || error.code === "EACCES";
			const failure = new SetupFailure(missing ? "no-program" : "failed", this.#program);
			if (this.#active !== undefined) {
				clearTimeout(this.#active.timer);
				const item = this.#active.item;
				this.#active = undefined;
				item.reject(failure);
			}
			// Missing binary affects all queued callers immediately; do not loop spawning it.
			for (const item of this.#queue.splice(0)) item.reject(failure);
		});
		child.on("close", (code) => {
			clearTimeout(live.grace);
			clearTimeout(live.killer);
			if (this.#live !== live) return;
			this.#live = undefined;
			if (this.#active !== undefined) {
				clearTimeout(this.#active.timer);
				const item = this.#active.item;
				this.#active = undefined;
				item.reject(new SetupFailure("failed", `${this.#program}: ${code ?? "signal"}`));
			}
			this.#pump();
		});
		child.stdin.write(`${this.#initLine}\n`);
		return live;
	}

	#onData(live: LiveChild, chunk: Buffer): void {
		let offset = 0;
		while (offset < chunk.length) {
			const nl = chunk.indexOf(0x0a, offset);
			if (nl === -1) {
				const tail = offset === 0 ? chunk : chunk.subarray(offset);
				live.size += tail.length;
				if (live.size > OUTPUT_MAX) {
					this.#failActive(live, "too-large");
					return;
				}
				live.chunks.push(tail);
				return;
			}
			const part = chunk.subarray(offset, nl);
			live.size += part.length;
			if (live.size > OUTPUT_MAX) {
				this.#failActive(live, "too-large");
				return;
			}
			if (part.length > 0) live.chunks.push(part);
			const line = Buffer.concat(live.chunks).toString("utf8");
			live.chunks.length = 0;
			live.size = 0;
			offset = nl + 1;
			if (this.#active !== undefined) {
				clearTimeout(this.#active.timer);
				const item = this.#active.item;
				this.#active = undefined;
				item.resolve(line);
				this.#pump();
			}
		}
	}

	#failActive(live: LiveChild, why: Why): void {
		const active = this.#active;
		if (active !== undefined) {
			clearTimeout(active.timer);
			this.#active = undefined;
		}
		if (this.#live === live) {
			this.#live = undefined;
			this.#terminate(live);
		}
		active?.item.reject(new SetupFailure(why));
		this.#pump();
	}

	#killLive(): void {
		const live = this.#live;
		if (live === undefined) return;
		this.#live = undefined;
		this.#terminate(live);
	}

	/** Ends stdin first so an in-flight save finishes cleanly before exiting; signals only after `GRACE_MS`. */
	#closeGracefully(live: LiveChild): void {
		try {
			live.child.stdin.end();
		} catch {
			// Stream already closed.
		}
		live.grace = setTimeout(() => this.#terminate(live), GRACE_MS);
		live.grace.unref();
	}

	#terminate(live: LiveChild): void {
		clearTimeout(live.grace);
		try {
			live.child.stdin.end();
		} catch {
			// Stream already closed.
		}
		signalGroup(live.child.pid, "SIGTERM");
		live.killer = setTimeout(() => signalGroup(live.child.pid, "SIGKILL"), GRACE_MS);
		live.killer.unref();
	}

	#armIdle(ms: number): void {
		this.#clearIdle();
		this.#idleTimer = setTimeout(() => {
			this.#idleTimer = undefined;
			if (this.#active === undefined && this.#queue.length === 0) {
				const live = this.#live;
				if (live !== undefined) {
					this.#live = undefined;
					this.#closeGracefully(live);
				}
			}
		}, ms);
		this.#idleTimer.unref();
	}

	#clearIdle(): void {
		if (this.#idleTimer !== undefined) {
			clearTimeout(this.#idleTimer);
			this.#idleTimer = undefined;
		}
	}
}
