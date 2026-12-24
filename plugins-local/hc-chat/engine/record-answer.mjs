// The answer to a request through its record in the folder of the requests.
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

import { lineId } from "./fit.mjs";
import { checkAll, Refusal } from "./guard.mjs";
import { answerRecord } from "./spool.mjs";
import { runningCall } from "./transcript.mjs";

const OTHER_KIND = {
	question: "the agent waits for something other than a question",
	permission: "the agent waits for something other than a permission",
};

/** Whether the agent reports that it waits for a request of this `kind`: the reason why not, or `null`. */
export function waitRefusal({ state, kind: waitsFor }, kind) {
	if (state !== "blocked") return "the agent is not blocked";
	return waitsFor === kind ? null : OTHER_KIND[kind];
}

/** The call of the question `item`, only while it is the open one of the session. */
export function openCall({ now, bound }, item) {
	const shown = now().thread.question(item);
	if (shown !== null && shown.answered !== null) throw new Refusal("the question is already answered");
	const call = runningCall(bound.session.reader.turns);
	if (shown === null || call?.question?.state !== "pending" || lineId(call.key) !== item) {
		throw new Refusal("the item is not the open question");
	}
	return { call, turn: shown.turn };
}

/**
 * Answers `request` through its record, after all checks, while the record still asks what the line of `request` says,
 * for the same call.
 * `exact`: with no unread line in the session.
 * `take()` runs directly before the answer goes, and may refuse it.
 */
export async function answerByRecord(command, request, answer, { exact = false, take = () => {} } = {}) {
	const { id, kind, tool_call_id, questions, tool, arg, arg_truncated } = request.line;
	const assertOpen = () => {
		if (command.now().requests.open(id)?.line !== request.line) throw new Refusal("the request is not open");
		if (request.item !== undefined) openCall(command, request.item);
	};
	assertOpen();
	await checkAll(command, { way: "byRecord", exact, state: (status) => waitRefusal(status, kind) });
	assertOpen();
	take();
	// A permission has no `tool_call_id`, a question no `tool`: JSON leaves them out, so nothing is compared for them.
	const shown = { tool_call_id, questions, tool, arg, arg_truncated };
	return answerRecord(command.bound.target, { id, shown, ...answer });
}
