// The background server's place on Linux, apart from the terminal it was started from: the systemd service its owner
// named, at kill priority 0. Without it a server started in an agent's terminal stays in that terminal's control group
// with its `oom_score_adj`, and ends or stalls with the agents there when they use up the memory.
//
// Only for a Pi whose state folder has the file `own-unit`, the service's name in it, and as root: a test Pi must stay
// inside the memory limit it was started with. The service must be active with `Delegate=yes` (systemd attaches a
// process to no other) and `OOMPolicy=continue` (else one agent's command killed for memory stops the whole Pi). No
// scope of its own instead: before version 253 systemd ends a scope at the first such kill.
//
// The supervisor tries before each server start, so every way of starting comes through here, and a start after a failed
// try, or after a move that came late, puts it right. Its own membership decides, never systemd's answer. systemd never
// gets the environment. When it fails, the log says why (`pi-roam status` the place) and the server starts where it is,
// at kill priority 0 all the same: beside the agents, too, it should end last. What runs the agents' commands goes back
// to a higher kill priority (`plugins/runner/worker-process.ts`, `plugins/environments/local-mode.ts`).

import { execFile } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";

/** The file in a Pi's state folder that names the service. */
const OWN_UNIT = "own-unit";

/** How long systemd may take to answer a call, in seconds (`busctl`'s own limit), and how long `busctl` may run. */
const ANSWER_S = 4;
const WAIT_MS = 5000;

/**
 * What puts this process into the service that `stateDir` names, at kill priority 0: called before each server start.
 * `say` tells how it went, once until that changes.
 */
export function ownUnit(stateDir: string, say: (text: string) => void): () => Promise<void> {
	let said: string | undefined;
	return async () => {
		if (process.platform !== "linux" || process.getuid?.() !== 0) return;
		const text: string[] = [];
		try {
			const unit = unitIn(stateDir);
			if (unit === undefined) return;
			if (!isIn(unit, process.pid)) await attachTo(unit);
			text.push(`runs in ${unit}`);
		} catch (error) {
			text.push(`stays in its control group: ${reasonOf(error)}`);
		}
		try {
			// Below 0 only the host's root may go; a lower one it was started with stays.
			if (Number(readFileSync("/proc/self/oom_score_adj", "utf8")) > 0)
				writeFileSync("/proc/self/oom_score_adj", "0");
		} catch (error) {
			text.push(`keeps its kill priority: ${reasonOf(error)}`);
		}
		const now = text.join("; ");
		if (now !== said) say(now);
		said = now;
	};
}

/** Where the server `pid` runs, for `pi-roam status`; `undefined` when `stateDir` names no service for it. */
export function placeOf(stateDir: string, pid: number): string | undefined {
	if (process.platform !== "linux") return undefined;
	try {
		const unit = unitIn(stateDir);
		if (unit === undefined) return undefined;
		return isIn(unit, pid) ? unit : `NOT in ${unit}`;
	} catch (error) {
		return `not known: ${reasonOf(error)}`;
	}
}

/** The service named in `stateDir`; `undefined` without the file. */
function unitIn(stateDir: string): string | undefined {
	let text: string;
	try {
		text = readFileSync(join(stateDir, OWN_UNIT), "utf8").trim();
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
		throw error;
	}
	// A trust boundary: a file its owner wrote.
	if (!/^[\w@.:-]+\.service$/.test(text)) throw new Error(`${OWN_UNIT} names no service`);
	return text;
}

/** Whether process `pid` is in the service `unit`, by its line of the one hierarchy systemd keeps services in (`0::`). */
function isIn(unit: string, pid: number): boolean {
	const lines = readFileSync(`/proc/${pid}/cgroup`, "utf8").split("\n");
	return lines.some((line) => line.startsWith("0::") && line.endsWith(`/${unit}`));
}

/** Has systemd attach this process to the active service `unit`. */
async function attachTo(unit: string): Promise<void> {
	const manager = ["org.freedesktop.systemd1", "/org/freedesktop/systemd1", "org.freedesktop.systemd1.Manager"];
	const call = ["AttachProcessesToUnit", "ssau", unit, "", "1", String(process.pid)];
	const args = ["--system", "--quiet", `--timeout=${ANSWER_S}`, "call", ...manager, ...call];
	// Of the environment only where `busctl` is: the rest may hold the plugins' keys.
	const options = { timeout: WAIT_MS, env: { PATH: process.env.PATH } };
	const refused = await promisify(execFile)("busctl", args, options).then(
		() => undefined,
		(error: unknown) => error,
	);
	if (!isIn(unit, process.pid)) throw refused ?? new Error(`systemd did not move it to ${unit}`);
}

/** What went wrong, in one line: a failed command's own words where it said some, or that it was ended for its time. */
function reasonOf(error: unknown): string {
	const { stderr, killed } = error as { readonly stderr?: string; readonly killed?: boolean };
	if (killed) return `systemd did not answer in ${WAIT_MS / 1000} s`;
	return stderr?.trim() || (error instanceof Error ? error.message : String(error));
}
