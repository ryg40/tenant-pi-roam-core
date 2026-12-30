// The answer to a request through its record in the folder of the requests.
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

import { checkAll, Refusal } from "./guard.mjs";
import { answerRecord } from "./spool.mjs";
import { runningCall } from "./transcript.mjs";

const OTHER_KIND = {
	question: "The agent waits for something other than a question.",
	permission: "The agent waits for something other than a permission.",
};

/** Whether the agent reports that it waits for a request of this `kind`: the reason why not, or `null`. */
export function waitRefusal({ state, kind: waitsFor }, kind) {
	if (state !== "blocked") return "The agent does not wait for an answer.";
	return waitsFor === kind ? null : OTHER_KIND[kind];
}

/**
 * The call of the open request that `line` shows, or `null` while the session does not show it, as for a permission.
 * Refuses when the request is no longer the same one, or when the session shows its call, but not as the open question.
 */
export function openCall({ now, bound }, line) {
	if (now().requests.open(line.id)?.line !== line) throw new Refusal("The request is not open.");
	const call = bound.session.reader.call(line.tool_call_id);
	if (call !== null && call !== runningCall(bound.session.reader.turns)) {
		throw new Refusal("The question is not open any more.");
	}
	return call;
}

/**
 * Answers `request` through its record, after all checks, while the record still asks what the line of `request` says,
 * for the same call.
 * `exact`: with no unread line in the session.
 * `take()` runs directly before the answer goes, and may refuse it.
 */
export async function answerByRecord(command, request, answer, { exact = false, take = () => {} } = {}) {
	const { id, kind, tool_call_id, questions, tool, arg, arg_truncated } = request.line;
	openCall(command, request.line);
	await checkAll(command, { way: "byRecord", exact, state: (status) => waitRefusal(status, kind) });
	openCall(command, request.line);
	take();
	// A permission has no `tool_call_id`, a question no `tool`: JSON leaves them out, so nothing is compared for them.
	const shown = { tool_call_id, questions, tool, arg, arg_truncated };
	return answerRecord(command.bound.target, { id, shown, ...answer });
}
