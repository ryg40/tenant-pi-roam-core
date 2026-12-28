// What an agent waits for, as the lines `request.open` and `request.closed`: a question, a permission or a login.
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.
//
// The `method` of a line says how it can be answered here: `hook` through the record of the agent (`spool.py`), `keys` by
// typing into its terminal, `terminal` not at all.

import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { lineId } from "./fit.mjs";
import { answerable } from "./questions.mjs";
import { leaseOf } from "./spool.mjs";
import { instanceOf } from "./terminals.mjs";
import { oneLine } from "./tool-text.mjs";
import { runningCall } from "./transcript.mjs";

const IN_TERMINAL = { method: "terminal", respond: { decisions: [], free_text: false } };
const BY_RECORD = { method: "hook", respond: { decisions: ["accept"], free_text: true } };
const BY_KEYS = { method: "keys", respond: { decisions: ["accept"], free_text: false } };

const UNKNOWN = {
	question: "Question waiting in terminal",
	permission: "Permission needed in terminal",
	auth: "Login needed in terminal",
};

/** The most calls whose record is remembered. */
const RECORDED_MAX = 64;

/** The open requests of one stream. */
export class RequestTracker {
	#output;
	/** By ID: `{ line, source, item, leaseMs, timer }`. `source`: `record`, `call`, `permission`, or `state` for what only the terminal says. */
	#open = new Map();
	/** What the agent waits for now, how often that changed, and since when, or `null` when the stream did not see it start. */
	#waitsFor = null;
	#episode = 0;
	#episodeAt = null;
	#started = false;
	#permissionEndedAt = null;
	#closedPermissions = new Set();
	/** The questions of a record-only harness that had a record: once the agent no longer waits, no line of the call follows. */
	#recorded = new Set();

	constructor(output) {
		this.#output = output;
	}

	/** The open request with this ID, or `undefined`. */
	open(id) {
		return this.#open.get(id);
	}

	/** Takes the state of the agent, before the session is read: a request ends at once with its block. */
	noteStatus({ state, kind }, live) {
		const waitsFor = state === "blocked" ? kind : null;
		if (waitsFor !== this.#waitsFor) {
			const now = performance.now();
			if (this.#waitsFor === "permission") this.#permissionEndedAt = now;
			this.#episode += 1;
			this.#episodeAt = this.#started ? now : null;
			this.#waitsFor = waitsFor;
		}
		this.#started = true;
		if (!live) return;
		for (const [id, { line, source, item }] of this.#open) {
			if ((source !== "call" || this.#recorded.has(item)) && line.kind !== waitsFor) this.#close(id);
		}
	}

	/**
	 * Takes the session as it was just read, with the records of its agent (`readRecords`; `null`: not read).
	 * `byRecord`: the stream may answer through a record. `byKeys`: it may type.
	 */
	sync({ terminal, session, thread, spool, byRecord, byKeys }) {
		const wanted = [];
		const asked = this.#question({ terminal, session, thread, spool, byRecord, byKeys });
		if (asked !== null) wanted.push(asked);
		else if (this.#waitsFor === "question") wanted.push(this.#unknown());
		if (this.#waitsFor === "permission") {
			const record =
				spool &&
				session.target.harness.requests.permission.choose(spool, {
					createdMs: terminal.created_ms,
					since: this.#episodeAt,
					after: this.#permissionEndedAt,
					closed: this.#closedPermissions,
				});
			wanted.push(record ? permissionOf(record, spool, session, byRecord) : this.#unknown());
		}
		if (this.#waitsFor === "auth") wanted.push(this.#unknown());
		const ids = new Set(wanted.map(({ line }) => line.id));
		for (const id of this.#open.keys()) if (!ids.has(id)) this.#close(id);
		for (const request of wanted) this.#show(request);
	}

	/** The request of the question that the session shows last, or `null`. */
	#question({ terminal, session, thread, spool, byRecord, byKeys }) {
		const call = runningCall(session.reader.turns);
		if (call?.question?.state !== "pending") return null;
		const item = lineId(call.key);
		if (thread.question(item) === null) return null;
		const { harness } = session.target;
		if (this.#waitsFor === "question") {
			const record = spool?.records.find(({ tool_call_id: id }) => id === call.id);
			if (record !== undefined && harness.matches(call, record)) {
				const leaseMs = leaseOf(record, spool);
				if (leaseMs > performance.now()) {
					if (harness.recordOnly) {
						if (this.#recorded.size >= RECORDED_MAX) this.#recorded.clear();
						this.#recorded.add(item);
					}
					const way = byRecord ? BY_RECORD : IN_TERMINAL;
					const line = questionLine(record.id, record.tool_call_id, record.questions, way);
					return { line, source: "record", item, leaseMs };
				}
			}
			// A failed read does not say that the record ended.
			const held = [...this.#open.values()].find((each) => each.source === "record" && each.item === item);
			if (spool === null && harness.recordOnly && held !== undefined) {
				return byRecord ? held : { ...held, line: { ...held.line, ...IN_TERMINAL } };
			}
		}
		if (this.#recorded.has(item) && this.#waitsFor !== "question") return null;
		const parts = JSON.stringify([instanceOf(terminal), session.id, item]);
		const id = `call_${createHash("sha256").update(parts).digest("hex").slice(0, 32)}`;
		const questions = answerable(call.question.raw);
		if (questions === null) {
			const summary = "Question too long for the chat; answer in terminal";
			return { line: { id, kind: "question", summary, questions: [], ...IN_TERMINAL }, source: "call", item };
		}
		// Without an ID of its own, the call can be another question after a new read of the file.
		const way = byKeys && !harness.recordOnly && call.id !== null ? BY_KEYS : IN_TERMINAL;
		return { line: questionLine(id, call.id, questions, way), source: "call", item };
	}

	/** The request of a block of which only the terminal tells. */
	#unknown() {
		const kind = this.#waitsFor;
		return {
			line: { id: `${kind}_${this.#episode}`, kind, summary: UNKNOWN[kind], ...IN_TERMINAL },
			source: "state",
		};
	}

	/** Closes each request: the session changed, or the terminal ended. */
	closeAll() {
		for (const id of this.#open.keys()) this.#close(id);
		// The next session, or the same file read again, can show them again.
		this.#closedPermissions.clear();
	}

	/** The stream may answer no record any more: each line says so at once. */
	dropRecords() {
		for (const request of this.#open.values()) {
			if (request.line.method === "hook") this.#show({ ...request, line: { ...request.line, ...IN_TERMINAL } });
		}
	}

	#show(request) {
		const { line, item = "", leaseMs } = request;
		const before = this.#open.get(line.id);
		clearTimeout(before?.timer);
		if (leaseMs !== undefined) {
			request.timer = setTimeout(() => this.#close(line.id), Math.max(0, leaseMs - performance.now()));
			request.timer.unref();
		}
		const same = before !== undefined && (before.item ?? "") === item && isDeepStrictEqual(before.line, line);
		// The line of an answer that is checked now stays the same object (`respond.mjs`).
		this.#open.set(line.id, same ? { ...request, line: before.line } : request);
		if (same) return;
		// No page shows the call: the digest names it.
		const { tool_call_id: _call, ...shown } = line;
		this.#output.write("request.open", { ...shown, item, digest: digestOf(line) });
	}

	#close(id) {
		const { timer, source } = this.#open.get(id);
		clearTimeout(timer);
		if (source === "permission") this.#closedPermissions.add(id);
		this.#open.delete(id);
		this.#output.write("request.closed", { id });
	}
}

/**
 * What a request asks, as one short text: an answer names it, so it counts only for the words that the owner saw, and for
 * a question only for its call.
 */
export function digestOf({ kind, tool_call_id: call, questions, tool, arg, arg_truncated: cut }) {
	return createHash("sha256")
		.update(JSON.stringify([kind, call, questions, tool, arg, cut]))
		.digest("hex");
}

function questionLine(id, call, questions, way) {
	return { id, kind: "question", tool_call_id: call, summary: oneLine(questions[0].question), questions, ...way };
}

function permissionOf(record, spool, { target }, byRecord) {
	const line = target.harness.requests.permission.line(record, byRecord);
	return { line: { ...IN_TERMINAL, ...line }, source: "permission", leaseMs: leaseOf(record, spool) };
}
