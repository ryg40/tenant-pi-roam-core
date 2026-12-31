// The mode `stream`: one session as lines, until standard input closes, a signal ends the engine, or the terminal ends.
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

import { setTimeout as sleep } from "node:timers/promises";
import { Commands } from "./commands.mjs";
import { FileWatcher } from "./file-watch.mjs";
import { lineId } from "./fit.mjs";
import { bindCommand, Refusal } from "./guard.mjs";
import { hcTimeout, SNAPSHOT_MS } from "./hc.mjs";
import { predecessors } from "./history.mjs";
import { BridgeError } from "./output.mjs";
import { stopPrograms } from "./programs.mjs";
import { sendPrompt, stopTurn } from "./prompt.mjs";
import { takeRemoteSlot } from "./remote-slot.mjs";
import { RequestTracker } from "./requests.mjs";
import { respond } from "./respond.mjs";
import { SessionReader } from "./session.mjs";
import { readRecords } from "./spool.mjs";
import {
	agentName,
	followTerminal,
	harnessOf,
	isCoordinator,
	isInReach,
	liveOf,
	shownState,
	splitAddress,
	takesFirst,
} from "./terminals.mjs";
import { Thread } from "./thread.mjs";

/** The wait between two reads: while the agent works, and else. */
const POLL_WORKING_MS = 1_000;
const POLL_IDLE_MS = 3_000;

/** Safety fallback read interval while a local file watcher is active: catches changes that emit no OS event. */
const WATCH_FALLBACK_MS = 3_000;

/** The most parts of the file that one read takes before it looks around. */
const POLL_PARTS = 20;

/** The agent can report its state a moment before it writes the last lines of the turn. */
const SETTLE_MS = 1_000;

/** How long the reads stay fast after a change of the state. */
const FAST_MS = 5_000;

/** The longest wait for the last read, after the end of the terminal. */
const LAST_READ_MS = 1_000;

const STOP_SIGNALS = ["SIGTERM", "SIGINT", "SIGHUP"];
const TURN_OVER = new Set(["idle", "done", "error"]);

const COMMANDS = { "prompt.send": sendPrompt, "turn.stop": stopTurn, "request.respond": respond };

/**
 * The session that a stream reads. `id`: its name in the lines, `null` for a guess and for none. `agent`: the name of
 * its program for `hello`. `ready` counts its `session.ready` lines, and `live` is true after one. `verified`: a read
 * found the file that the agent reported. `guessed`: a read found one without a report. `unwritten`: the last read found
 * that the reported file is not there.
 */
function newSession(key, target, agent) {
	return {
		key,
		agent,
		id: target === null || target.session === null ? null : lineId(target.session),
		target,
		reader: new SessionReader(target?.harness ?? null),
		live: false,
		ready: 0,
		model: null,
		level: null,
		problem: null,
		verified: false,
		guessed: false,
		unwritten: false,
		hadFile: false,
	};
}

/** Whether the agent of `asked` still runs in `now` (both `liveOf`): the same process, in the folders that a guess goes by. */
function isSameAgent({ generation, target }, now) {
	return (
		now.generation === generation &&
		now.target?.instance === target.instance &&
		now.target.cwd === target.cwd &&
		now.target.foregroundCwd === target.foregroundCwd
	);
}

/** One terminal and the session in it. */
export class Chat {
	#output;
	#thread;
	#requests;
	#remote;
	#watcher;
	/** What runs in the terminal (`liveOf`), apart from the session, which keeps its target for the reads. */
	#live = null;
	#status = null;
	/** When the state changed, or the agent came, went, or named its session. */
	#since = -Infinity;
	#session = null;
	/** The `generation` of `liveOf` in which an agent named the session last, `null` once its own status went away. */
	#namedIn = null;
	/** Whether a line named a session. */
	#shown = false;
	#wake = () => {};
	#woken = false;
	#ended = false;
	/** Whether the session takes text from here: only after a read of it. */
	#canSend = false;
	/** The harness of the first `hello`. */
	#greeted = null;
	/** The fields of the last `hello`. */
	#hello = null;

	constructor(output, { remote }) {
		this.#output = output;
		this.#thread = new Thread(output);
		this.#requests = new RequestTracker(output);
		this.#remote = remote;
		this.#watcher = remote
			? null
			: new FileWatcher({
					onChange: () => this.#wakeUp(),
					onError: () => this.#wakeUp(),
				});
	}

	/** The stream now, for the commands. `canType`: it may send a prompt. `byRecord`: it may answer a record. */
	now() {
		return {
			canType: this.#canType,
			byRecord: this.#byRecord,
			session: this.#session,
			live: this.#live,
			thread: this.#thread,
			requests: this.#requests,
		};
	}

	get #canType() {
		return this.#canSend && (!this.#remote || isCoordinator(this.#live.terminal));
	}

	/** Whether the agent that runs names the session. When it names none, the last session stays (`#bind`) without this. */
	get #confirmed() {
		if (this.#session === null) return false;
		const { target, id } = this.#session;
		return id !== null && this.#live.target?.session === target.session;
	}

	/** Whether the terminal still names the session, and its harness takes an answer from here. */
	get #byRecord() {
		if (!this.#confirmed || this.#ended) return false;
		const { target, verified } = this.#session;
		if (!this.#remote || target.harness.remote.sends) return this.#canType;
		return verified && isCoordinator(this.#live.terminal);
	}

	/** Takes the terminal as it is now. */
	update(terminal) {
		this.#live = liveOf(terminal, this.#live);
		const harness = harnessOf(terminal);
		if (!this.#output.opened) {
			if (harness === null) this.#refuse("unsupported_agent", "No agent with a chat runs in this terminal.");
			if (this.#remote && !this.#isReadable(harness))
				this.#refuse("other_machine", "This agent on another machine cannot be read.");
		} else if (
			this.#remote &&
			((harness !== null && harness !== this.#greeted) || !this.#isReadable(this.#greeted))
		) {
			throw new BridgeError("other_machine", "The agent on the other machine changed. Open the chat again.");
		}
		this.#bind();
		if (this.#confirmed) this.#namedIn = this.#live.generation;
		// A Pi that stops its screen (an external editor, another TUI mode) clears its status, and hc drops the records with it.
		else if (this.#status?.state && !terminal.status) this.#namedIn = null;
		this.#noteStatus(harness);
		if (!this.#byRecord) this.#requests.dropRecords();
	}

	#refuse(code, text) {
		this.#output.hello({ agent: agentName(this.#live.terminal), reason: code });
		throw new BridgeError(code, text);
	}

	/** Whether a terminal of another machine with this harness can be read. */
	#isReadable({ remote }) {
		return remote.reads === "all" || isCoordinator(this.#live.terminal);
	}

	/**
	 * Takes the session that the terminal names. When it names none any more, the last one stays: the agent clears its
	 * record before the next one comes, and when it ends.
	 */
	#bind() {
		const { target } = this.#live;
		const known = this.#session;
		const key = target === null ? "none" : JSON.stringify([target.harness.kind, target.session, target.path]);
		if (known?.key === key) {
			if (target !== null) known.target = target;
			return;
		}
		if (known !== null && (target === null || (target.session === null && known.id !== null))) return;
		this.#watcher?.close();
		this.#session = newSession(key, target, agentName(this.#live.terminal));
		this.#canSend = false;
		if (this.#shown) this.#changed();
		this.#wakeUp();
	}

	#changed() {
		this.#requests.closeAll();
		this.#output.write("session.changed", { session: this.#session.id });
	}

	#noteStatus(harness) {
		const { status, turn } = this.#live.terminal;
		const now = {
			state: status?.state ?? null,
			kind: status?.kind ?? null,
			msg: status?.msg || null,
			core_turn: turn ?? null,
			confirmed: this.#confirmed,
			has_parent: predecessors(this.#live.terminal).length > 0,
			/** The state for the pages. A look at the agent changes it, and says nothing about the file of the session. */
			shown: shownState(this.#live.terminal),
			harness,
		};
		const before = this.#status;
		this.#status = now;
		if (before !== null) {
			const names = ["state", "kind", "harness", "confirmed"];
			if (names.some((name) => now[name] !== before[name])) {
				this.#since = performance.now();
				this.#wakeUp();
			}
			const { harness: _harness, shown, ...fields } = now;
			const changed = shown !== before.shown || Object.keys(fields).some((name) => now[name] !== before[name]);
			if (this.#session.live && changed) {
				this.#output.write("session.state", { ...fields, state: shown });
			}
		}
		this.#requests.noteStatus(now, this.#session.live);
	}

	/** Reads the session again and again until `signal` aborts, or to its last part after `end`. */
	async run(signal) {
		signal.addEventListener("abort", () => this.#wakeUp());
		try {
			while (!signal.aborted) {
				this.#woken = false;
				const last = this.#ended;
				const more = await this.#readOnce(this.#session, signal, last);
				if (more) continue;
				if (last) return;
				await this.#pause(signal);
			}
		} finally {
			this.#watcher?.close();
		}
	}

	/** The terminal has ended: `run` reads the session one last time. */
	end() {
		this.#ended = true;
		this.#watcher?.close();
		this.#requests.closeAll();
		// A read that runs now can miss the last lines.
		stopPrograms();
		this.#wakeUp();
	}

	#wakeUp() {
		this.#woken = true;
		this.#wake();
	}

	async #pause(signal) {
		// A read of another machine costs more: only an end cuts its wait short.
		const isCut = () => !this.#remote || this.#ended || signal.aborted;
		if (this.#woken && isCut()) return;
		const { state } = this.#status;
		const sinceChange = performance.now() - this.#since;
		const works = state === "working" || state === "blocked" || sinceChange < FAST_MS;
		let waitMs;
		if (this.#remote) {
			waitMs = POLL_IDLE_MS;
		} else if (this.#watcher?.active) {
			if (state === "blocked") waitMs = POLL_WORKING_MS;
			else if (sinceChange < SETTLE_MS && TURN_OVER.has(state)) waitMs = Math.max(50, SETTLE_MS - sinceChange + 10);
			else waitMs = WATCH_FALLBACK_MS;
		} else if (this.#watcher?.failed) {
			// Watcher failed: fall back to polling every second, never to silence.
			waitMs = POLL_WORKING_MS;
		} else {
			waitMs = works ? POLL_WORKING_MS : POLL_IDLE_MS;
		}
		await new Promise((resolve) => {
			const timer = setTimeout(resolve, waitMs);
			this.#wake = () => {
				if (!isCut()) return;
				clearTimeout(timer);
				resolve();
			};
		});
		this.#wake = () => {};
	}

	/** One read of the session, and its lines. True when there is more to read at once. */
	async #readOnce(session, signal, last) {
		const started = performance.now();
		const isPast = () => signal.aborted || session !== this.#session || last !== this.#ended;
		// A guess starts from the agent that runs.
		const readable = session.target !== null && (session.id !== null || this.#live.target !== null || last);
		const asked = this.#live;
		/** Whether what was read is a guess for an agent that is no more the one that runs: the read starts again. */
		const isOther = () => readable && session.id === null && !last && !isSameAgent(asked, this.#live);
		let part = { found: false, guessed: false, replaced: false, more: false };
		if (session.target !== null && !readable) {
			this.#greet(session);
			return false;
		}
		for (let count = 0; readable && count < POLL_PARTS; count += 1) {
			const answer = await session.reader.read(session.target, last);
			if (isPast()) return false;
			if (isOther()) return true;
			part = session.reader.take(answer);
			if (part.error !== undefined) break;
			session.verified ||= session.id !== null && part.found && !part.guessed;
			session.guessed ||= session.id === null && part.found;
			session.unwritten = session.id !== null && !part.found;
			this.#greet(session);
			if (part.replaced && session.live) {
				session.live = false;
				this.#changed();
			}
			if (!part.more) break;
		}
		this.#greet(session);
		this.#noteProblem(session, part);
		if (part.error !== undefined) {
			this.#canSend = false;
			this.#watcher?.close();
			return false;
		}
		if (!last && this.#watcher !== null) {
			const watchPath = session.reader.watchPath(session.target);
			const retry = !session.hadFile && session.reader.file.path !== null;
			session.hadFile ||= session.reader.file.path !== null;
			if (this.#watcher.watch(watchPath, { retry })) this.#woken = true;
		}
		if (part.more) return true;
		const spool = last ? null : await this.#readSpool(session);
		if (isPast()) return false;
		if (isOther()) return true;
		const { turns, model, level } = session.reader;
		if (!session.live) this.#writeSnapshot(session, turns);
		else if (session.model !== model || session.level !== level)
			this.#output.write("session.model", { model, level });
		session.model = model;
		session.level = level;
		this.#thread.write(turns, (turn) => last || this.#isOver(turn, started));
		if (!last) {
			this.#requests.sync({
				terminal: this.#live.terminal,
				session,
				thread: this.#thread,
				spool,
				byRecord: this.#byRecord,
				byKeys: this.#canType && !session.target?.harness.recordOnly,
			});
		}
		if (!session.live) {
			this.#output.write("session.ready", { session: session.id });
			this.#shown = true;
			session.live = true;
			session.ready += 1;
		}
		return false;
	}

	/** The records of what the agent waits for, or `null`. */
	async #readSpool({ target, verified }) {
		const { state, kind } = this.#status;
		if (state !== "blocked" || !verified || !Object.hasOwn(target.harness.requests, kind ?? "")) return null;
		const known = target.harness.requests[kind];
		const spool = await readRecords(target, typeof known === "string" ? known : known.record);
		// The records are of the kind that the agent waited for as the read began.
		return this.#status.state === state && this.#status.kind === kind ? spool : null;
	}

	/** Works out whether `session` takes text. Writes `hello` before the first line, and again when it says something else. */
	#greet(session) {
		const { id, agent, verified, guessed, unwritten } = session;
		if (this.#output.opened && this.#ended) return;
		const { terminal } = this.#live;
		this.#greeted ??= harnessOf(terminal);
		let reason = null;
		// The agent ended, or a person stopped it with Ctrl+Z.
		if (harnessOf(terminal) === null) reason = "unsupported_agent";
		else if (!isInReach(terminal, this.#greeted)) reason = "other_machine";
		else if (id === null) reason = guessed ? "guessed" : "no_record";
		// Not the process that named the session, or that one after a shell or a stop of its screen. `/new` does neither.
		else if (!this.#confirmed && this.#live.generation !== this.#namedIn) reason = "no_record";
		// The agent names its session when it starts, and writes the file with the first prompt.
		else if (unwritten ? !takesFirst(session, terminal) : !verified) reason = "no_session_file";
		this.#canSend = reason === null && !this.#ended;
		const created = terminal.created_ms ?? null;
		const last = this.#hello;
		if (last?.agent === agent && last.reason === reason && last.created === created) return;
		this.#hello = { agent, reason, created };
		this.#output.hello(this.#hello);
	}

	/** One line when a problem starts. The words of the reader can name a path: they go to standard error. */
	#noteProblem(session, part) {
		let problem = null;
		if (part.error !== undefined) problem = "read_failed";
		else if (!part.found && session.id === null) problem = "no_session";
		if (problem === session.problem) return;
		session.problem = problem;
		if (problem === "read_failed") {
			console.error(part.error);
			this.#output.write("error", { code: problem, text: "The session file cannot be read now." });
		} else if (problem === "no_session") {
			this.#output.write("error", { code: problem, text: "No session of this terminal is found yet." });
		}
	}

	#writeSnapshot(session, turns) {
		const { shown, kind, confirmed, has_parent } = this.#status;
		const { model, level } = session.reader;
		const fields = { session: session.id, state: shown, kind, confirmed, model, level };
		this.#output.write("session.snapshot", { ...fields, has_parent, ...this.#thread.start(turns) });
	}

	/** Whether the last turn is over: the agent does not work and runs no tool, or it is gone. `started`: when its read started. */
	#isOver(turn, started) {
		if (started - this.#since < SETTLE_MS) return false;
		const { state, harness } = this.#status;
		return harness === null || (TURN_OVER.has(state) && turn.runningTools === 0);
	}
}

/** Runs to the end of the stream and ends the process. Throws the error that ends the stream. */
export async function runStream(address, output) {
	const remote = splitAddress(address).machine !== null;
	const slot = remote ? takeRemoteSlot() : null;
	let reason;
	try {
		reason = await readStream(address, output, new Chat(output, { remote }));
	} finally {
		slot?.release();
	}
	if (typeof reason !== "string") throw reason;
	await output.exit(reason);
}

/** Runs `chat` until something ends the stream: gives the reason of the end, or the error. */
async function readStream(address, output, chat) {
	const stop = new AbortController();
	const { signal } = stop;
	const end = (reason) => stop.abort(reason);
	const commands = new Commands(output, handlersOf(chat), () => bindCommand(chat.now()));
	const stopped = new Promise((resolve) => signal.addEventListener("abort", resolve));
	signal.addEventListener("abort", () => commands.close());
	for (const name of STOP_SIGNALS) process.once(name, () => end("signal"));
	process.stdout.on("error", () => end("stdout_closed"));
	commands.read(process.stdin).then(
		() => end("stdin_closed"),
		() => end("stdin_closed"),
	);
	follow(address, chat, commands, signal, end).then(() => end("terminal_ended"), end);
	await stopped;
	stopPrograms();
	if (!output.opened) output.hello();
	commands.finish();
	return signal.reason;
}

/** The commands of `chat`, each one with the refusal of a check as its answer. */
function handlersOf(chat) {
	const guarded = (run) => async (command, signal, bound) => {
		try {
			return await run({ now: () => chat.now(), signal, bound }, command);
		} catch (error) {
			if (error instanceof Refusal) return error.answer;
			throw error;
		}
	};
	return Object.fromEntries(Object.entries(COMMANDS).map(([type, run]) => [type, guarded(run)]));
}

/** Gives the terminal at `address` to `chat` until it ends, and lets the last read finish. */
async function follow(address, chat, commands, signal, failed) {
	let running = null;
	const slow = setTimeout(() => failed(hcTimeout()), SNAPSHOT_MS);
	try {
		for await (const terminal of followTerminal(address, signal)) {
			clearTimeout(slow);
			try {
				chat.update(terminal);
			} catch (error) {
				// The stream ends now, not after `hc events` has ended: a read that runs now writes no line any more.
				failed(error);
				throw error;
			}
			running ??= chat.run(signal).catch(failed);
		}
	} finally {
		clearTimeout(slow);
	}
	if (running === null) throw new BridgeError("no_terminal", "This terminal is not running.");
	commands.close();
	chat.end();
	await Promise.race([running, sleep(LAST_READ_MS)]);
}
