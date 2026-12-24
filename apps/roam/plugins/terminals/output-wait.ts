// What the agents' calls wait for before they answer (`TerminalWait`), and the wait for a new terminal's shell's first
// prompt before its command is typed (`shellReady`). A timeout is no error.

import type { Context } from "@earendil-works/pi-roam/v1";
import { type MatchThread, SlowPattern } from "./match-thread.ts";
import type { TerminalWait } from "./own.ts";
import { plainText } from "./plain-text.ts";
import type { RunningTerminal } from "./running.ts";

/** Why a wait ended. */
export type Waited = "quiet" | "exit" | "match" | "timeout" | "closed";

/** How long without output a `quiet` wait waits when the call names no time. */
const DEFAULT_QUIET_MS = 500;

/** A `match` tests the plain text of at most this much of the latest output. */
const MATCH_WINDOW = 64 * 1024;

/** How long output may settle before a `match` tests it: output comes in many small chunks. */
const MATCH_SETTLE_MS = 50;

/**
 * Waits on `terminal` as `wait` asks, for the output from `from` on; rejects with `context`'s abort reason. `matcher`
 * tests a pattern; one it stops rejects with its `SlowPattern`, except in the one more test after the timeout. A pattern
 * that isn't one throws before it waits.
 */
export function waitFor(
	terminal: RunningTerminal,
	matcher: MatchThread,
	from: number,
	wait: TerminalWait,
	context: Context,
): Promise<Waited> {
	// Read here for its syntax only: it runs in `matcher`.
	if (wait.until === "match") new RegExp(wait.pattern);
	const signal = context.abortSignal;
	return new Promise((resolve, reject) => {
		let quiet: ReturnType<typeof setTimeout> | undefined;
		let check: ReturnType<typeof setTimeout> | undefined;
		let settled = false;
		/** Whether a test of the pattern is asked for, whether it runs, and whether another must follow it. */
		let testing = false;
		let running = false;
		let again = false;
		/** Whether the timeout came while a test ran: its turn is the last one. */
		let late = false;
		/** How the wait ends once no test is left and none matched. */
		let ending: Waited | undefined;
		const settle = () => {
			settled = true;
			clearTimeout(timeout);
			clearTimeout(quiet);
			clearTimeout(check);
			unwatch();
			signal?.removeEventListener("abort", abort);
		};
		const finish = (why: Waited) => {
			settle();
			resolve(why);
		};
		const abort = () => {
			settle();
			reject(signal?.reason);
		};
		/** Tests the output there is now, after a test that still runs. */
		const testMatch = async (pattern: string, ignoreCase: boolean) => {
			again = true;
			if (testing) return;
			testing = true;
			let tests = 0;
			try {
				while (again && !settled) {
					tests = 0;
					let tested = 0;
					const found = await matcher.test(() => {
						// A wait that ended in the queue takes no turn: other waits stand behind it.
						if (settled || tests === 2) return undefined;
						// One more in the same turn, for output that came while the test ran past the timeout.
						if (tests === 1 && !(late && terminal.ring.end > tested)) return undefined;
						tests += 1;
						tested = terminal.ring.end;
						running = true;
						again = false;
						const { bytes } = terminal.ring.since(Math.max(from, terminal.ring.end - MATCH_WINDOW));
						return { pattern, ignoreCase, text: plainText(new TextDecoder().decode(bytes)) };
					});
					running = false;
					if (settled) return;
					if (found) finish("match");
					else if (late) finish(ending ?? "timeout");
				}
				if (!settled && ending !== undefined) finish(ending);
			} catch (error) {
				if (settled) return;
				// The one more test after the timeout was stopped: the wait ends as it would without that test.
				if (tests === 2 && error instanceof SlowPattern) {
					finish(ending ?? "timeout");
					return;
				}
				settle();
				reject(error);
			} finally {
				testing = false;
			}
		};
		/** Ends the wait as `why`, unless the output there is matches. */
		const end = (why: Waited) => {
			if (wait.until !== "match") finish(why);
			else if (ending === undefined) {
				ending = why;
				void testMatch(wait.pattern, wait.ignoreCase);
			}
		};
		const changed = () => {
			if (terminal.closed) end("closed");
			else if (terminal.ended) end("exit");
			else if (wait.until === "quiet") {
				clearTimeout(quiet);
				quiet = setTimeout(() => finish("quiet"), wait.quietMs ?? DEFAULT_QUIET_MS);
			} else if (wait.until === "match" && ending === undefined && check === undefined) {
				check = setTimeout(() => {
					check = undefined;
					void testMatch(wait.pattern, wait.ignoreCase);
				}, MATCH_SETTLE_MS);
			}
		};
		// A test that runs at the timeout still answers, and so does one more for the output since it began: a match
		// already there counts, whatever the timeout. A test that hasn't started doesn't: those of other waits may be
		// before it.
		const timeout = setTimeout(() => {
			if (running) late = true;
			else finish(ending ?? "timeout");
		}, wait.timeoutMs);
		const unwatch = terminal.watch(changed);
		if (signal?.aborted === true) {
			abort();
			return;
		}
		signal?.addEventListener("abort", abort, { once: true });
		if (wait.until === "match") void testMatch(wait.pattern, wait.ignoreCase);
		changed();
	});
}

/** How long a shell may take to print its first prompt before a command is typed anyway. */
const SHELL_READY_MS = 5000;

/** The pause in output after the shell started printing that says its prompt is out. */
const SHELL_SETTLE_MS = 150;

/**
 * Resolves once `terminal`'s shell printed its first output and paused, ended or closed, or after `SHELL_READY_MS`:
 * typed ahead, a shell without a line editor prints its prompt after the echoed command, so a command's output would
 * start on the prompt's line.
 */
export function shellReady(terminal: RunningTerminal): Promise<void> {
	return new Promise((resolve) => {
		let settle: ReturnType<typeof setTimeout> | undefined;
		const finish = () => {
			clearTimeout(timeout);
			clearTimeout(settle);
			unwatch();
			resolve();
		};
		const changed = () => {
			if (terminal.closed || terminal.ended) finish();
			else if (terminal.ring.end > 0) {
				clearTimeout(settle);
				settle = setTimeout(finish, SHELL_SETTLE_MS);
			}
		};
		const timeout = setTimeout(finish, SHELL_READY_MS);
		const unwatch = terminal.watch(changed);
		changed();
	});
}
