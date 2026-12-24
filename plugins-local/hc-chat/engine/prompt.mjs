// The commands `prompt.send` and `turn.stop`. The core types a prompt only while the conditions still hold as it starts,
// and never into an input that holds a text of somebody else.
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

import {
	act,
	assertSession,
	checkAll,
	conditionArgs,
	NO_RECEIPT,
	OTHER_PROCESS,
	refused,
	unconfirmed,
} from "./guard.mjs";
import { harnessNamed } from "./terminals.mjs";

const TEXT_BYTES = 60_000;

/** The states in which an agent takes a prompt; `hc send --if` knows only these. */
const TAKES_PROMPT = ["idle", "working", "done"];
const NO_PROMPT = "the agent takes no prompt now";

/** Why the core typed nothing, by the exit code of `hc send` and by the kind of its error. */
const SEND_EXITS = { 2: "usage", 10: "status_mismatch", 12: "draft_held" };
const CORE_REFUSED = "the core refused the send";
const NOT_TYPED = {
	status_mismatch: "the agent changed before the text went in",
	draft_held: "the agent's input holds a draft",
	usage: "hc cannot check the send conditions",
	needs_update: "the core cannot check the send conditions",
	not_found: CORE_REFUSED,
	machine_unknown: CORE_REFUSED,
	invalid_params: CORE_REFUSED,
	needs_target: CORE_REFUSED,
	config: CORE_REFUSED,
	blocked: CORE_REFUSED,
	finished: CORE_REFUSED,
};

/** The kinds of an error of `hc interrupt` that come before the key. On another machine they can also come after it. */
const NO_KEY = new Set(["not_found", "machine_unknown", "finished", "draft_held", "invalid_params"]);
const STOPS = ["stopped", "still_working", "exited", "unknown"];

/** Types a prompt into the agent of the session that the owner saw, and submits it. */
export async function sendPrompt(command, { session, text }) {
	assertSession(command, session);
	if (typeof text !== "string") return refused("no text");
	if (text.trim() === "") return refused("empty text");
	if (Buffer.byteLength(text) > TEXT_BYTES) return refused("text too long");
	// No argument of a program holds a NUL.
	if (text.includes("\0")) return refused("text with a NUL character");
	const { terminal } = await checkAll(command, {
		way: "canType",
		otherProcess: NO_PROMPT,
		state({ state, app }) {
			if (state === "blocked") return "the agent is blocked";
			return TAKES_PROMPT.includes(state) && app ? null : NO_PROMPT;
		},
	});
	const { target } = command.bound;
	const { state, app } = terminal.status;
	const { code, answer, kind } = await act([
		...["send", "--json", "--if", state],
		...conditionArgs(target, app),
		...["--", target.address, text],
	]);
	if (code === 0) {
		if (!Number.isSafeInteger(answer?.turn)) return unconfirmed(NO_RECEIPT);
		return answer.started === false
			? unconfirmed("the agent did not start working")
			: { result: "accepted", reason: null };
	}
	const why = SEND_EXITS[code] ?? kind;
	if (Object.hasOwn(NOT_TYPED, why ?? "")) return refused(NOT_TYPED[why]);
	if (why === "cancelled" && target.machine === null) return refused(CORE_REFUSED);
	// `unavailable` too: the core also says it after it typed.
	return unconfirmed(NO_RECEIPT);
}

/** Presses the stop key of the agent of the session that the owner saw. */
export async function stopTurn(command, { session }) {
	assertSession(command, session);
	const { target } = command.bound ?? {};
	await checkAll(command, {
		way: "canType",
		otherProcess: OTHER_PROCESS,
		state: ({ state, app }) =>
			state === "working" && harnessNamed(app) === target.harness ? null : "the agent is not working",
	});
	// `hc interrupt` has no conditions: a turn that ends right now gets the key too.
	const { code, answer, kind } = await act(["interrupt", "--json", target.address]);
	if (code === 0 && STOPS.includes(answer?.outcome)) return { result: "accepted", reason: answer.outcome };
	if (NO_KEY.has(kind) && target.machine === null) return refused("the core refused the stop");
	return unconfirmed(NO_RECEIPT);
}
