// The command `request.respond`: the owner's answer to an open request.
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

import { assertBound, assertSession, refused } from "./guard.mjs";
import { checkedAnswers } from "./questions.mjs";
import { answerByRecord } from "./record-answer.mjs";
import { digestOf } from "./requests.mjs";
import { RESPONDERS } from "./responders.mjs";
import { REFUSALS } from "./spool.mjs";

/** Answers the open request `request_id` of the session that the owner saw, while it asks what they saw (`digest`). */
export async function respond(command, { request_id: id, digest, session, decision, answers }) {
	const request = command.now().requests.open(id);
	assertBound(command, { way: request?.line.method === "keys" ? "canType" : "byRecord" });
	assertSession(command, session);
	if (request === undefined) return refused("The request is not open.");
	const { line } = request;
	if (digest !== digestOf(line)) return refused(REFUSALS.changed);
	if (line.method === "terminal") return refused("Answer this request in the terminal.");
	if (!line.respond.decisions.includes(decision)) return refused("The request does not offer this decision.");
	let checked = null;
	if (line.kind === "question") {
		const result = checkedAnswers(answers, line.questions);
		if (result.reason !== undefined) return refused(result.reason);
		checked = result.answers;
		if (!line.respond.free_text && checked.some(({ custom_text: text }) => text !== null)) {
			return refused("This request takes no words of your own.");
		}
	}
	const { harness } = command.bound.target;
	const own = RESPONDERS[harness.kind];
	if (own !== undefined) return own(command, request, decision, checked);
	const outcome = await answerByRecord(command, request, {
		record: harness.requests.question,
		decision,
		answers: checked,
	});
	return outcome.result === "accepted" ? { ...outcome, way: "record" } : outcome;
}
