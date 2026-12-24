// The terminals of hc. They come from `hc events`: its first line holds each terminal in full, and no read of it changes
// the core. (`hc ls` leaves out the records, and `hc get` marks a terminal as seen.)
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

import { spawn } from "node:child_process";
import { addAbortSignal } from "node:stream";
import { parseObject, splitLines } from "./lines.mjs";
import { BridgeError } from "./output.mjs";
import { ended, hcEnv } from "./programs.mjs";

/** The exit codes of `hc` for the error kinds `not_found` and `unavailable`. */
export const NOT_FOUND_EXIT = 3;
export const UNAVAILABLE_EXIT = 5;

/** The longest wait for the first line. */
export const SNAPSHOT_MS = 4_000;

/** The longest answer of `hc connect` that is read: a document of the core holds at most 1 MiB. */
const ANSWER_BYTES = 4 * 1024 * 1024;

/** The error of an `hc` that cannot start. */
export const noHc = () => new BridgeError("no_hc", "The command hc cannot start. It must be on the PATH.");

/** The error of an `hc` that gives no terminals in time. */
export const hcTimeout = () => new BridgeError("hc_timeout", "The command hc gave no terminals in time.");

/** The error of a failed `hc`, by its exit code. */
export function hcError(code) {
	if (code === NOT_FOUND_EXIT) return new BridgeError("no_terminal", "The core of hc has no such terminal.");
	if (code === UNAVAILABLE_EXIT) return new BridgeError("no_core", "No core of hc answers.");
	return new BridgeError("hc_failed", "The command hc failed.");
}

/** Each terminal that the core knows now: on this machine and on connected ones. Rejects when `stop` aborts. */
export async function allTerminals(stop) {
	const late = AbortSignal.timeout(SNAPSHOT_MS);
	const signal = AbortSignal.any([late, stop]);
	try {
		for await (const { terminals } of hcEvents([], signal)) {
			if (Array.isArray(terminals)) return terminals;
		}
	} catch (error) {
		stop.throwIfAborted();
		throw late.aborted ? hcTimeout() : error;
	}
}

/**
 * Yields each JSON line of `hc events`: the first one is `{ seq, terminals }`, each later one a notification
 * `{ method, params }`. The child ends when the loop over it ends and when `signal` aborts. Throws when `hc` cannot
 * start, when it ends, and the reason of `signal`.
 */
export async function* hcEvents(args, signal) {
	const child = spawn("hc", ["events", "--json", ...args], {
		env: hcEnv(),
		stdio: ["ignore", "pipe", "inherit"],
		signal,
		killSignal: "SIGKILL",
	});
	const end = new Promise((resolve) => {
		child.on("error", () => resolve(undefined));
		child.on("exit", resolve);
	});
	try {
		for await (const line of splitLines(addAbortSignal(signal, child.stdout))) {
			const event = parseObject(line);
			if (event !== null) yield event;
		}
		const code = await end;
		signal.throwIfAborted();
		throw code === undefined ? noHc() : hcError(code);
	} catch (error) {
		// The abort also breaks the read of the pipe, with an error of its own.
		signal.throwIfAborted();
		throw error;
	} finally {
		// It only reads, so it needs no time to end. A program that it started can hold the pipe open.
		child.kill("SIGKILL");
		child.stdout.destroy();
		await ended(child);
	}
}

/**
 * One call of the API of the core through `hc connect`: `{ answer, done }`. `answer` settles with the result, or `null`
 * without one; `done` settles when the child has ended.
 */
export function hcCall(method, params, signal) {
	const child = spawn("hc", ["connect"], {
		env: hcEnv(),
		stdio: ["pipe", "pipe", "ignore"],
		signal,
		killSignal: "SIGKILL",
	});
	child.on("error", () => {});
	child.stdin.on("error", () => {});
	child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method, params })}\n`);
	const answer = (async () => {
		try {
			for await (const line of splitLines(addAbortSignal(signal, child.stdout), ANSWER_BYTES)) {
				const reply = parseObject(line);
				return reply?.id === 1 ? (reply.result ?? null) : null;
			}
			return null;
		} catch {
			return null;
		} finally {
			child.kill("SIGKILL");
			child.stdin.destroy();
			child.stdout.destroy();
		}
	})();
	return { answer, done: answer.then(() => ended(child)) };
}
