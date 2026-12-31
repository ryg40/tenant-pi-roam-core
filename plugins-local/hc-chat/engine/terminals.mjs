// What a terminal of hc says about its agent: which one runs in front, which session it names, and what it reports.
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

import { HARNESSES } from "./harnesses.mjs";
import { hcEvents } from "./hc.mjs";

/** The record with which an extension or a hook inside the agent names its session: the ID in its title, the path in its message. */
export const SESSION_RECORD = "desktop-chat";

/** The record with which the extension of `tenant.hc-start` names the session and the process of its Pi. */
const PROCESS_RECORD = "pi-process";

const SESSION_ID = /^[A-Za-z0-9-]+$/;

const SHELLS = new Set([..."sh bash dash ash csh zsh fish ksh tcsh nu cmd pwsh powershell".split(" ")]);

/** The flag of a shell that runs one command: a wrapper (`bash -lc`, `zsh -ic`). */
const WRAPPER_FLAG = /^-[il]*c$/;

/** The programs that run an agent as a script. */
const INTERPRETERS = new Set(["node", "nodejs", "bun"]);

/** `machine/t7` as `{ machine, bare }`; `machine` is `null` for this one. */
export function splitAddress(address) {
	const slash = address.indexOf("/");
	return slash === -1
		? { machine: null, bare: address }
		: { machine: address.slice(0, slash), bare: address.slice(slash + 1) };
}

/** Whether the program of `terminal` still runs. */
export function isLive(terminal) {
	return !terminal.state || terminal.state === "live";
}

/** Whether `terminal` ended for good: hc gives a kept one a shell again, unless its program exited or was killed. */
export function isEnded(terminal) {
	return !isLive(terminal) && !(terminal.keep && !["exited", "killed"].includes(terminal.reason));
}

/** The harness that the program name or the reported app `name` belongs to, or `null`. */
export function harnessNamed(name) {
	const word = `${name ?? ""}`.toLowerCase();
	return HARNESSES.find((harness) => harness.programs.includes(word)) ?? null;
}

/**
 * The harness that runs in `terminal`, or `null`: what the agent reports, else its program. The core can keep a report
 * after the agent ended, so a plain shell in front has none.
 */
export function harnessOf(terminal) {
	const foreground = terminal.foreground;
	const program = programName(foreground?.argv?.[0] || foreground?.name);
	if (SHELLS.has(program) && !foreground.argv?.some((arg) => WRAPPER_FLAG.test(arg))) return null;
	return harnessNamed(terminal.status?.app || program);
}

/**
 * The harness that the process in front shows itself, by its name and its command line, or `null`; never by the report.
 * Of a wrapper the command counts: which of its children runs now is not seen.
 */
export function foregroundHarness(terminal) {
	const { name, argv } = terminal.foreground ?? {};
	const words = Array.isArray(argv) ? argv.filter((arg) => typeof arg === "string") : [];
	const shown = new Set([harnessNamed(programName(name)), commandHarness(words)].filter(Boolean));
	return shown.size === 1 ? [...shown][0] : null;
}

/** The harness that a command line starts: its program, the script of an interpreter, or the command of a wrapper. */
function commandHarness(argv) {
	const program = programName(argv[0]);
	const direct = harnessNamed(program);
	if (direct !== null || argv.length < 2) return direct;
	if (INTERPRETERS.has(program)) {
		const script = argv.slice(1).find((arg) => !arg.startsWith("-"));
		return harnessNamed(programName(script).replace(/\.[cm]?js$/, ""));
	}
	const flag = SHELLS.has(program) ? argv.findIndex((arg, at) => at > 0 && WRAPPER_FLAG.test(arg)) : -1;
	if (flag < 0) return null;
	const text = argv[flag + 1] ?? "";
	// The forms with which Herdr and Pi Roam start a program in a shell: the command follows as arguments.
	if (text.includes('"$@"') || text.startsWith("command $argv[2..]")) return commandHarness(argv.slice(flag + 3));
	const named = new Set(
		text
			.split(/[\s;&|()<>`'"]+/)
			.map((word) => harnessNamed(programName(word)))
			.filter(Boolean),
	);
	return named.size === 1 ? [...named][0] : null;
}

/** A program as the word that starts it: its file name, without a login dash or `.exe`. */
function programName(word) {
	return `${word ?? ""}`
		.split(/[\\/]/)
		.pop()
		.replace(/^-|\.exe$/gi, "")
		.toLowerCase();
}

/**
 * The chat of `terminal`: its harness, the session that its record names (`session` and `path`, or `null`: only a guess
 * can find one), and what the reader of the sessions needs. `null`: no agent with a chat, or a record that names no
 * session that can be checked.
 */
export function targetOf(terminal) {
	const harness = harnessOf(terminal);
	if (harness === null) return null;
	const record = terminal.records?.[SESSION_RECORD] ?? null;
	const path = typeof record?.msg === "string" && record.msg.startsWith("/") ? record.msg : null;
	if (record !== null) {
		const names = record.app === harness.app && typeof record.title === "string" && SESSION_ID.test(record.title);
		if (!names || (path === null && harness.needsPath)) return null;
	}
	const session = record?.title ?? null;
	const { foreground } = terminal;
	const shellPid = terminal.pid ?? null;
	const pid = foreground?.pid ?? shellPid;
	return {
		...splitAddress(terminal.address),
		address: terminal.address,
		harness,
		session,
		path,
		pid,
		shellPid,
		createdMs: terminal.created_ms ?? null,
		cwd: terminal.cwd || null,
		foregroundCwd: foreground?.cwd || null,
		// One session of one process of one terminal. The Herdr app claims a question under the same text.
		instance: JSON.stringify([instanceOf(terminal, harness.kind), pid, session, ...harness.instancePaths(path)]),
	};
}

/**
 * Whether the process in front of `terminal` takes the first message of `session` (`stream.mjs`), whose file is not there:
 * only when it says itself that the session is its own. hc can keep the records of an agent that crashed.
 */
export function takesFirst({ target, verified }, terminal) {
	const own = terminal?.records?.[PROCESS_RECORD];
	// A file that was there before: this is no first message.
	if (verified || target.machine !== null || own?.app !== target.harness.app) return false;
	return own.title === target.session && own.msg === `${terminal.foreground?.pid}`;
}

/** One start of a terminal as a text, in the form of the Herdr app. */
export function instanceOf(terminal, kind = "") {
	const { address, id, created_ms: created, pid } = terminal;
	return `ready:${address}|${kind}|id=${id ?? ""}|created=${created ?? ""}|pid=${pid ?? ""}`;
}

/** The process in front as one text: its PID, name and command line, or `null` without one. */
export function processOf(terminal) {
	const { foreground } = terminal;
	if (!Number.isSafeInteger(foreground?.pid)) return null;
	return JSON.stringify([instanceOf(terminal), foreground.pid, foreground.name ?? null, foreground.argv ?? null]);
}

/** The label `skill.role` of `terminal`, or `null`. */
export function roleOf(terminal) {
	const role = terminal.labels?.["skill.role"];
	return typeof role === "string" && role.trim() !== "" ? role.trim() : null;
}

/**
 * The state that `terminal` reports, or `null`; after a work, `done` until somebody looked at its last turn, then `idle`.
 * This is the rule of Herdr (`status.ts` of `tenant.hc-window` and `tenant.hc-agents`): the label `herdr.seen` names the
 * last turn that somebody looked at, and nobody can look at a sub-agent without a pane of its own. One read of a terminal
 * knows less than those two, so two cases differ. They go on with the rule of an own turn when the parent of the sub-agent
 * ended; here it stays `idle`. Without the label they go by what they saw before; here it is `idle`, as at their first sight.
 */
export function shownState({ status, turn, labels, parent }) {
	const word = status?.state ?? null;
	if (word !== "idle" && word !== "done") return word;
	if (parent && !labels?.["herdr.space"]) return "idle";
	const seen = labels?.["herdr.seen"];
	if (typeof seen !== "string" || !/^\+?\d+$/.test(seen)) return "idle";
	return (turn ?? 0) <= Number(seen) ? "idle" : "done";
}

/** Whether `terminal` is the one of a coordinator: on another machine only such a one takes answers. */
export const isCoordinator = (terminal) => roleOf(terminal) === "coordinator";

/** Whether a text can reach an agent with `harness` in `terminal`: on another machine only some coordinators take one. */
export const isInReach = (terminal, harness) =>
	splitAddress(terminal.address).machine === null || (harness.remote.sends && isCoordinator(terminal));

/** Whether the chat of `terminal` can take a text: its agent names its session, and a text can reach it. */
export function takesText(terminal) {
	const target = targetOf(terminal);
	return target !== null && target.session !== null && isInReach(terminal, target.harness);
}

/** The name of the agent in `terminal`, or `null` (a shell). */
export function agentName(terminal) {
	return harnessOf(terminal)?.app ?? terminal.status?.app ?? null;
}

/**
 * What runs in `terminal`, apart from the session that a stream reads. `generation` counts the changes of the process in
 * front since the first one; `before` is the last value.
 */
export function liveOf(terminal, before) {
	const running = processOf(terminal);
	const same = before !== null && before.process === running;
	return {
		terminal,
		target: targetOf(terminal),
		process: running,
		shows: foregroundHarness(terminal),
		generation: (before?.generation ?? 0) + (same ? 0 : 1),
	};
}

/** Yields the terminal at `address` now and after each change, until it ends. Throws as `hcEvents`. */
export async function* followTerminal(address, signal) {
	let terminal = null;
	let seq = 0;
	for await (const event of hcEvents(["--terminal", address], signal)) {
		const { params } = event;
		let next = terminal;
		// The first line, and the fresh start for a reader that fell behind.
		const whole = Array.isArray(event.terminals) ? event : event.method === "missed" ? params : null;
		if (whole !== null) {
			next = whole.terminals.find((each) => each.address === address) ?? null;
			seq = whole.seq;
		} else if (event.method === "event" && params.terminal === address && params.seq > seq) {
			next = changed(terminal, params.type, params.data);
		}
		if (next === null || !isLive(next)) return;
		if (next !== terminal) yield next;
		terminal = next;
	}
}

/** `terminal` after one event of the core; `null` when it is gone. The chat reads no other fact of a terminal. */
function changed(terminal, type, data) {
	switch (type) {
		case "created":
		case "restarted":
			return data;
		case "removed":
			return null;
		case "finished":
			return { ...terminal, state: "finished" };
		case "lost":
			return { ...terminal, pid: null, foreground: null };
		case "status":
			return { ...terminal, status: data.status, records: data.records };
		case "turn":
			return { ...terminal, turn: data.turn };
		case "labels":
			return { ...terminal, labels: data.labels };
		case "foreground":
			return { ...terminal, foreground: data };
		default:
			return terminal;
	}
}
