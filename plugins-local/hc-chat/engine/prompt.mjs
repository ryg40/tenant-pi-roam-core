// The commands `prompt.send` and `turn.stop`. A held message, a model change and a text for a coordinator need a visibly
// empty input.
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

import { setTimeout as sleep } from "node:timers/promises";
import {
	act,
	assertSession,
	checkAll,
	conditionArgs,
	NO_RECEIPT,
	OTHER_PROCESS,
	readTerminal,
	refused,
	unconfirmed,
} from "./guard.mjs";
import { SNAPSHOT_MS } from "./hc.mjs";
import { parseObject } from "./lines.mjs";
import { runHc } from "./programs.mjs";
import { harnessNamed, isCoordinator, roleOf } from "./terminals.mjs";

const TEXT_BYTES = 60_000;

/** The states in which an agent takes a prompt; `hc send --if` knows only these. */
const TAKES_PROMPT = ["idle", "working", "done"];
const NO_PROMPT = "The agent takes no prompt now.";

/** Why hc typed nothing, by the exit code of `hc send` and by the kind of its error. */
const SEND_EXITS = { 2: "usage", 10: "status_mismatch", 12: "draft_held" };
const CORE_REFUSED = "hc refused to send the text.";
const NOT_TYPED = {
	status_mismatch: "The agent changed before the text went in.",
	draft_held: "A text that is not sent stands in the terminal.",
	usage: "hc cannot check the terminal before it sends.",
	needs_update: "hc is too old to check the terminal before it sends.",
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
export async function sendPrompt(command, { session, text, when, to }) {
	assertSession(command, session);
	if (typeof text !== "string") return refused("There is no text.");
	if (text.trim() === "") return refused("The text is empty.");
	if (Buffer.byteLength(text) > TEXT_BYTES) return refused("The text is too long.");
	// No argument of a program holds a NUL.
	if (text.includes("\0")) return refused("The text has a NUL character.");
	const { terminal, again } = await checkAll(command, {
		way: "canType",
		otherProcess: NO_PROMPT,
		state({ state, app }) {
			if (state === "blocked") return "The agent waits for an answer.";
			if (when && state === "working") return when === "idle" ? "other_turn" : "The agent works now.";
			return TAKES_PROMPT.includes(state) && app ? null : NO_PROMPT;
		},
	});
	const { target } = command.bound;
	const { state, app } = terminal.status;
	const isRetired = when === "idle" && roleOf(terminal) === "retired-coordinator";
	if (isRetired || (to === "coordinator" && !isCoordinator(terminal))) return refused("Another agent took over.");
	if (when === "model" && target.harness.kind !== "pi") return refused("Change the model in the terminal.");
	let before;
	if (when || to === "coordinator") {
		// hc waits for a draft only for a time. Never append one of these to words left in the terminal.
		before = await terminalInput(target);
		if (!before?.empty) return refused("The terminal doesn’t show an empty input. Check it before sending.");
		await again();
	}
	const { offset } = command.bound.session.reader;
	const sentAt = performance.now();
	const { code, answer, kind } = await act([
		...["send", "--json", "--if", state],
		...conditionArgs(target, app),
		...["--", target.address, text],
	]);
	if (code === 0) {
		if (!Number.isSafeInteger(answer?.turn)) return unconfirmed(NO_RECEIPT);
		if (when === "model") {
			// Allow for hc waiting to type, but count the time it already spent watching for a turn.
			const until = sentAt + (answer.held_ms ?? 0) + 16_000;
			const name = text.slice("/model ".length).trim().toLowerCase();
			return modelResult(command, { name, before, offset, until, again, app });
		}
		if (answer.started === false) return unconfirmed("The agent did not start to work.");
		return { result: "accepted", reason: null };
	}
	const why = SEND_EXITS[code] ?? kind;
	if (when === "idle" && why === "status_mismatch") {
		if ((await readTerminal(target.address))?.status?.state === "working") return refused("other_turn");
	}
	if (Object.hasOwn(NOT_TYPED, why ?? "")) return refused(NOT_TYPED[why]);
	if (why === "cancelled" && target.machine === null) return refused(CORE_REFUSED);
	// `unavailable` too: hc also says it after it typed.
	return unconfirmed(NO_RECEIPT);
}

/** Pi clears the editor before it refreshes the catalogs. Only the session or Pi's model picker settles the command. */
async function modelResult({ bound, signal, now }, { name, before, offset, until, again, app }) {
	const { target, session } = bound;
	for (;;) {
		if (signal.aborted || now().session !== session || !session.live || session.ready !== bound.ready)
			return unconfirmed("The session changed before the model showed.");
		const model = session.model?.toLowerCase();
		const id = model?.slice(model.indexOf("/") + 1);
		const selected = model === name || id === name;
		if (selected && session.reader.offset > offset) return { result: "accepted", reason: null };
		const left = until - performance.now();
		if (left <= 0)
			return unconfirmed("Pi did not confirm the model. Check the terminal before sending another message");
		const input = await terminalInput(target, Math.min(left, SNAPSHOT_MS));
		// An unwritten file or a repeated choice needs a new status line, not the old footer.
		if ((selected || !bound.file.path) && input?.status !== before.status) {
			const expected = selected ? id : name.slice(name.indexOf("/") + 1);
			if (input?.status === `model: ${expected}`) return { result: "accepted", reason: null };
		}
		if (input?.list) {
			const esc = await again()
				.then(() => act(["keys", "--json", ...conditionArgs(target, app), "--", target.address, "esc"]))
				.catch(() => null);
			if (esc?.code === 0 && (await terminalInput(target))?.empty)
				return refused("Model change refused. Pi opened its model list");
			return { ...refused("Model change refused. Check the terminal before sending."), listOpen: true };
		}
		await sleep(250);
	}
}

/** Only a complete screen can prove an empty editor or a model search. A draft is neither. */
async function terminalInput({ address, harness }, limit = SNAPSHOT_MS) {
	const { code, stdout } = await runHc(["read", "--json", "--", address], { limit }).catch(() => ({}));
	const screen = code === 0 ? parseObject(stdout) : null;
	if (!screen?.complete || screen.how !== "screen" || typeof screen.text !== "string") return;
	const lines = screen.text.split("\n");
	const end = lines.findLastIndex((line) => line.startsWith("─"));
	if (end < 2) return;
	const above = lines.slice(0, end);
	// A rule in a draft is indented or shorter than the border. Compare before trimming. Pi at work writes its status into
	// the upper border.
	const { length } = lines[end];
	const start = above.findLastIndex((line) => line.length === length && line.startsWith("─") && line.endsWith("─"));
	if (start === end - 2 && lines[end - 1].trim() === harness.emptyInput) {
		const status = above.slice(0, start).findLast((line) => line.trim());
		return { empty: true, status: status?.trim().toLowerCase() };
	}
	const input = above.slice(start + 1).map((line) => line.trim());
	const search = input.findIndex((line) => line.startsWith("> "));
	const hint = search < 0 ? "" : input.slice(search + 1).join(" ");
	return { list: hint.includes("to set as default") };
}

/** Presses the stop key of the agent of the session that the owner saw. */
export async function stopTurn(command, { session }) {
	assertSession(command, session);
	const { target } = command.bound ?? {};
	await checkAll(command, {
		way: "canType",
		otherProcess: OTHER_PROCESS,
		state: ({ state, app }) =>
			state === "working" && harnessNamed(app) === target.harness ? null : "The agent does not work now.",
	});
	// `hc interrupt` has no conditions: a turn that ends right now gets the key too.
	const { code, answer, kind } = await act(["interrupt", "--json", target.address]);
	if (code === 0 && STOPS.includes(answer?.outcome)) return { result: "accepted", reason: answer.outcome };
	if (NO_KEY.has(kind) && target.machine === null) return refused("hc refused to press the stop key.");
	return unconfirmed(NO_RECEIPT);
}
