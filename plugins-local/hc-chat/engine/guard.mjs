// The checks between a command of the owner and the terminal. A command acts only on the session that the stream showed
// when its line came, while the same process runs there, and the checks run again directly before a text or a key goes.
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

import { parseObject } from "./lines.mjs";
import { runHc } from "./programs.mjs";
import { FILE_CHANGED, FILE_UNREAD, isVerified, verifySession } from "./session.mjs";
import { foregroundHarness, isCoordinator, isLive, processOf, takesFirst, targetOf } from "./terminals.mjs";

/** The reason of a command that the end of the engine meets. */
export const ENDING = "The chat engine ends.";
export const OTHER_PROCESS = "Another process runs in the terminal.";
export const OTHER_SESSION = "The terminal names another session now.";
export const TERMINAL_UNREAD = "The terminal cannot be read.";
export const NO_RECEIPT = "hc gave no receipt.";
const OTHER_MACHINE = "The agent runs on another machine, and only a coordinator there takes a text.";

export const refused = (reason) => ({ result: "refused", reason });
export const unconfirmed = (reason) => ({ result: "unconfirmed", reason });

/** The parts of a command that did not come from a check: they end it with their answer. */
export class Refusal extends Error {
	constructor(reason) {
		super(reason);
		this.answer = refused(reason);
	}
}

/** Throws the reason of a check, when it has one. */
export function assertNone(reason) {
	if (reason !== null) throw new Refusal(reason);
}

/** What a command acts on, taken when its line comes, or `null`. The argument is `Chat.now()` of `stream.mjs`. */
export function bindCommand({ session, live }) {
	if (!session?.live || session.id === null) return null;
	const { target, reader, ready } = session;
	return { session, target, live, file: reader.file, ready };
}

/**
 * Whether the stream still shows what the command `bound` is for. `way`: `canType` or `byRecord` of `now()`.
 * `otherProcess`: the reason of this command for another process.
 */
export function assertBound({ now, bound, signal }, { way, otherProcess = OTHER_PROCESS }) {
	if (signal.aborted) throw new Refusal(ENDING);
	const { session, live, ...ways } = now();
	if (!ways[way]) throw new Refusal("This chat takes no text.");
	if (bound === null || session !== bound.session) throw new Refusal("The chat was not ready yet.");
	if (!session.live) throw new Refusal("The session is not ready.");
	const { path, fileId } = session.reader.file;
	if (session.ready !== bound.ready || path !== bound.file.path || fileId !== bound.file.fileId)
		throw new Refusal(FILE_CHANGED);
	const inFront = bound.live.process !== null && bound.live.shows === bound.target.harness;
	if (!inFront || live.generation !== bound.live.generation) throw new Refusal(otherProcess);
	if (live.target?.instance !== bound.target.instance) throw new Refusal(OTHER_SESSION);
}

/** Throws when the owner saw another `session` than the one that the command acts on. */
export function assertSession({ bound }, session) {
	if (bound !== null && session !== bound.session.id) throw new Refusal("The agent has another session now.");
}

/**
 * All checks of a command: the session file names the session, or it was never there and the process in front has
 * named the session itself (`takesFirst`); a new read of the terminal shows the same process with the same session,
 * `state(status)` takes what the agent reports, and nothing changed meanwhile. Gives `{ terminal, again }`: `again()` runs
 * the last checks once more, for a command with several steps.
 */
export async function checkAll(command, options) {
	const { bound } = command;
	const { otherProcess = OTHER_PROCESS, state, exact = false } = options;
	assertBound(command, options);
	const { target, session, file } = bound;
	const start = await verifySession(target);
	const terminal = await readTerminal(target.address);
	if (!start.ok) throw new Refusal(FILE_UNREAD);
	const same =
		file.path === null
			? start.path === null && takesFirst(session, terminal)
			: isVerified(start) && start.path === file.path && start.file_id === file.fileId;
	if (!same || start.size < session.reader.offset) throw new Refusal(FILE_CHANGED);
	assertNone(terminalRefusal(terminal, bound, otherProcess) ?? state(terminal.status ?? {}));
	const again = async () => {
		assertBound(command, options);
		assertNone(await session.reader.refusal(target, file, start.head, { exact }));
		// The read of another machine takes its time.
		assertBound(command, options);
	};
	await again();
	return { terminal, again };
}

/** Why a new read of the terminal is not the one that the command is for, or `null`. */
export function terminalRefusal(terminal, { target, live }, otherProcess = OTHER_PROCESS) {
	if (terminal === null) return TERMINAL_UNREAD;
	if (!isLive(terminal)) return "The terminal ended.";
	const now = targetOf(terminal);
	if (now?.session !== target.session || now.path !== target.path) return OTHER_SESSION;
	if (processOf(terminal) !== live.process || foregroundHarness(terminal) !== target.harness) return otherProcess;
	if (now.instance !== target.instance) return otherProcess;
	return target.machine !== null && !isCoordinator(terminal) ? OTHER_MACHINE : null;
}

/** The terminal at `address` now, or `null`. */
export async function readTerminal(address) {
	try {
		const { code, stdout } = await runHc(["get", "--json", address]);
		const terminal = code === 0 ? parseObject(stdout) : null;
		return terminal?.address === address ? terminal : null;
	} catch {
		return null;
	}
}

/** The conditions that the core checks as a text or a key goes in: the app, and the record that names the session. */
export function conditionArgs({ harness, session }, app = harness.app) {
	return ["--if-app", app, "--if-record", `desktop-chat=${session}`];
}

/** One call of `hc` that acts: `{ code, answer, kind }`, `kind` that of its error. `code` is `null` when it gave no answer. */
export async function act(args) {
	try {
		const { code, stdout, stderr } = await runHc(args);
		const answer = parseObject(stdout) ?? parseObject(stderr);
		return { code, answer, kind: answer?.error?.kind ?? null };
	} catch (error) {
		if (error.notStarted) throw new Refusal("The command hc cannot start.");
		return { code: null, answer: null, kind: null };
	}
}
