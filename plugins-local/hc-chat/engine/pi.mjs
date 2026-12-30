// Pi: how its programs are named, the rows of its session files, and how its questions are answered.
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

import { isObject } from "./lines.mjs";
import { answerInWords, answerLine, settle, settleByText, trimmed } from "./questions.mjs";
import { levelOf, textIn, timeOf } from "./transcript.mjs";

const QUESTION_TOOL = "ask_user_question";

/**
 * A harness, as each file of this folder reads it. Pi is the one that every edition has.
 *
 * - `app`: the name in its session record. `programs`: its program names, and the apps that it reports.
 * - `emptyInput`: the whole trimmed line between the last two rules when the editor is empty.
 * - `needsPath`: a session record without the path of the file names no session. `instancePaths(path)`: the paths in the
 *   text of one session of one terminal (`targetOf`).
 * - `remote`: `reads` says which of its terminals on another machine can be read, `sends` whether a coordinator there
 *   takes prompts.
 * - `finder`: the Python file that finds its sessions; `null` for the one of the reader itself.
 * - `rows`: reads a row of the session file into the transcript, by the row's type.
 * - `questionTool`: the tool that asks the owner. `takeAnswers(question, result)`: reads the answers from its result.
 * - `requests`: what the folder of the requests holds for it. `question` and `permission` name the kind of the record.
 *   `source`: the Python file that knows these kinds; `null` for the one of the reader itself.
 * - `matches(call, record)`: whether a question record belongs to the call that waits. `isQuestionId(id, record)`:
 *   whether the name of the record is the one that its content gives.
 * - `recordOnly`: only the record can be answered here. Without one, the question stays in the terminal.
 */
export const pi = {
	kind: "pi",
	app: "pi",
	emptyInput: "",
	programs: ["pi", "pi-coding-agent"],
	needsPath: true,
	instancePaths: (path) => [path, null],
	remote: { reads: "coordinators", sends: false },
	finder: null,
	rows: { message: takeMessage, model_change: takeModel, thinking_level_change: takeLevel },
	questionTool: QUESTION_TOOL,
	takeAnswers,
	requests: { question: "pi-question", source: null },
	matches: () => true,
	isQuestionId: () => true,
	recordOnly: true,
};

function takeModel(transcript, { provider, modelId }) {
	if (typeof modelId === "string" && modelId !== "") transcript.model = nameOf(provider, modelId);
}

function takeLevel(transcript, { thinkingLevel }) {
	transcript.level = levelOf(thinkingLevel);
}

const nameOf = (provider, model) => (typeof provider === "string" && provider !== "" ? `${provider}/${model}` : model);

function takeMessage(transcript, row) {
	const { message } = row;
	if (!isObject(message)) return;
	const at = timeOf(row.timestamp ?? message.timestamp);
	switch (message.role) {
		case "user": {
			const text = textIn(message.content);
			const last = transcript.turns.at(-1);
			if (last !== undefined) last.finished = false;
			if (text !== "") transcript.prompt(text, at);
			else {
				transcript.userRow();
				// A prompt with only a picture shows no turn, and the agent works on in the turn of its last reply.
				if (last !== undefined && last.reply !== null) last.reopenedAt = last.items.length;
			}
			break;
		}
		case "toolResult":
			transcript.result({
				id: trimmed(message.toolCallId),
				tool: trimmed(message.toolName),
				content: message.content,
				failed: Boolean(message.isError),
				at,
				extra: { details: message.details },
			});
			break;
		case "assistant":
			takeReply(transcript, row, at);
			break;
	}
}

const STOPS = { toolUse: "tool", error: "failed", aborted: "failed" };

function takeReply(transcript, row, at) {
	const { model, provider, stopReason, content } = row.message;
	if (typeof model === "string" && model !== "") transcript.model = nameOf(provider, model);
	const id = trimmed(row.message.id) ?? trimmed(row.id);
	const stop = stopReason == null ? null : (STOPS[stopReason] ?? "end");
	const { turn, replied } = transcript.agentRow({
		id: id === null ? null : `pi:${id}`,
		at,
		blocks: blocksOf(content),
		stop,
		// Pi can wake without a prompt. A failed attempt is no new work.
		turnOf: (last) => (stop !== "failed" && last.finished ? transcript.notice("The agent continued", at) : last),
	});
	// Text without a stop reason can still come in, and a length limit ends the reply too.
	if (replied && turn === transcript.turns.at(-1)) turn.finished = stopReason === "stop" || stopReason === "length";
}

function blocksOf(content) {
	if (typeof content === "string") return [{ kind: "text", text: content }];
	if (!Array.isArray(content)) return [];
	return content.filter(isObject).flatMap((block) => {
		if (block.type === "text" && typeof block.text === "string") return [{ kind: "text", text: block.text }];
		if (block.type === "thinking") return [{ kind: "thinking", text: `${block.thinking ?? block.text ?? ""}` }];
		if (block.type !== "toolCall") return [];
		const tool = trimmed(block.name) ?? "tool";
		const input = tool === QUESTION_TOOL ? cleanQuestionInput(block.arguments) : block.arguments;
		return [{ kind: "call", id: trimmed(block.id), tool, input }];
	});
}

/**
 * Cleans a Pi question call to match what its tool publishes: reads JSON-encoded lists and objects, turns CRLF into LF,
 * and drops lone CR. Everything else stays for `answerable`.
 */
function cleanQuestionInput(input) {
	if (!isObject(input)) return input;
	const questions = decode(input.questions, Array.isArray);
	return Array.isArray(questions) ? { ...input, questions: questions.map(cleanQuestion) } : input;
}

function cleanQuestion(entry) {
	const question = decode(entry, isObject);
	if (!isObject(question)) return question;
	const options = decode(question.options, Array.isArray);
	return {
		...question,
		question: dropCr(question.question),
		header: dropCr(question.header),
		options: Array.isArray(options) ? options.map(cleanOption) : options,
	};
}

function cleanOption(entry) {
	const option = decode(entry, isObject);
	if (!isObject(option)) return option;
	return { ...option, label: dropCr(option.label), description: dropCr(option.description) };
}

// Removes every CR: CRLF becomes LF, and lone CR is dropped.
const dropCr = (value) => (typeof value === "string" ? value.replaceAll("\r", "") : value);

function decode(value, match) {
	if (typeof value !== "string") return value;
	try {
		const parsed = JSON.parse(value);
		return match(parsed) ? parsed : value;
	} catch {
		return value;
	}
}

/** The question tool of Pi puts the answers into the `details` of its result. */
function takeAnswers(question, { details, failed, text }) {
	if (!isObject(details)) {
		if (failed) settle(question, []);
		else settleByText(question, text);
		return;
	}
	const given = Array.isArray(details.answers) ? details.answers.filter(isObject) : [];
	const answers = question.questions.map((asked, index) => {
		const answer =
			given.find(({ questionIndex }) => questionIndex === index) ??
			given.find((each) => each.question === asked.question);
		const notes = trimmed(answer?.notes);
		if (answer?.kind === "multi") {
			const selected = Array.isArray(answer.selected) ? answer.selected.map(trimmed).filter(Boolean) : [];
			return answerLine(asked, index, { selected, text: trimmed(answer.answer), notes });
		}
		if (answer?.kind === "custom") return answerLine(asked, index, { text: trimmed(answer.answer), notes });
		return answerInWords(asked, index, answer?.answer, notes);
	});
	settle(question, answers, trimmed(details.globalNote));
	if (failed || details.cancelled === true || details.error) question.state = "cancelled";
}
