// The folder where an agent leaves its requests and waits for the answers: `spool.py` reads it and answers in it, on the
// machine of the terminal.
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

import { parseObject } from "./lines.mjs";
import { exec } from "./programs.mjs";
import { pythonText } from "./session.mjs";

const READ_MS = 3_000;
const ANSWER_MS = 10_000;

const NO_REPLY = { result: "unconfirmed", reason: "the program that answers gave no valid reply" };

/** Why an answer did not count, by the result of `spool.py`. */
export const REFUSALS = {
	changed: "the request changed after it was shown",
	stale: "the request is no longer pending",
	replayed: "an answer to this request was already sent",
	unknown: "the request was not found in the spool",
	invalid: "the response is not valid",
	not_applied: "the agent did not take the answer",
};

/**
 * The records of the kind `record` for the session of `target`, the newest first, or `null` when they cannot be read:
 * `{ records, nowMs, sentAt, repliedAt }`. `nowMs` is the clock of that machine at some moment between `sentAt` and
 * `repliedAt` of `performance.now()` here.
 */
export async function readRecords({ harness, machine, bare, session }, record) {
	const program = ["-I", "-c", pythonText("spool.py", harness.requests.source)];
	const sentAt = performance.now();
	try {
		const args = [...program, "read", bare, session, record];
		const { stdout } = await exec("python3", args, { machine, limit: READ_MS });
		const answer = parseObject(stdout);
		if (answer?.ok !== true) return null;
		return { records: answer.records, nowMs: answer.now_ms, sentAt, repliedAt: performance.now() };
	} catch {
		return null;
	}
}

/** Until when a record counts, on `performance.now()` here: rather too early, whatever the way took, than too late. */
export const leaseOf = ({ expires_at: expires }, { nowMs, sentAt }) => sentAt + Date.parse(expires) - nowMs;

/**
 * Writes one answer to one record while that still asks `answer.shown`, and waits a moment for the receipt of the agent:
 * `{ result, reason }`. Never tried again.
 */
export async function answerRecord({ harness, machine, bare, session }, answer) {
	const program = ["-I", "-c", pythonText("spool.py", harness.requests.source)];
	const input = JSON.stringify({ ...answer, terminal: bare, session });
	let reply;
	try {
		const { stdout } = await exec("python3", [...program, "answer"], { machine, limit: ANSWER_MS, input });
		reply = parseObject(stdout);
	} catch (error) {
		return error.notStarted ? { result: "refused", reason: "the program that answers could not start" } : NO_REPLY;
	}
	if (reply?.ok === true) {
		return reply.confirmed
			? { result: "accepted", reason: null }
			: { result: "unconfirmed", reason: "the agent gave no receipt" };
	}
	return Object.hasOwn(REFUSALS, reply?.result) ? { result: "refused", reason: REFUSALS[reply.result] } : NO_REPLY;
}
