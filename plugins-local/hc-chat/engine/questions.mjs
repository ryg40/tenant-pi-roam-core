// The questions that an agent asks its owner: the call in the session, the answers in its result, and the checks of an
// answer that the owner gives in the chat.
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

import { isObject } from "./lines.mjs";

const TEXT_MAX = 2_000;

// The control characters that can drive a terminal: all but tab and new line. And half a character.
// biome-ignore lint/suspicious/noControlCharactersInRegex: these are what the check looks for
const BAD_TEXT = /[\x00-\x08\x0b-\x1f\x7f-\x9f\ud800-\udfff]/u;

const CANCELLED =
	/^\s*(?:User declined to answer|The user doesn't want to proceed|User rejected|Cancelled|Canceled)\b/i;

/**
 * The question of a tool call, or `null`: `{ questions, raw, state, answers, note, receipt }`. `raw` is `input.questions`
 * untrimmed, as the harness gave it for `answerable`. `receipt`: `undefined`, or while an answer of this stream is on its
 * way `null`, then `{ proven, answers }` (the answers that the agent took, when `proven()`).
 */
export function questionOf(input) {
	if (!isObject(input) || !Array.isArray(input.questions)) return null;
	const questions = input.questions.filter(isObject).flatMap((each) => {
		const question = trimmed(each.question);
		if (question === null) return [];
		const options = (Array.isArray(each.options) ? each.options : []).flatMap((option) => {
			const label = trimmed(isObject(option) ? option.label : option);
			return label === null ? [] : [{ label, description: trimmed(option.description) }];
		});
		return [{ question, header: trimmed(each.header), multiSelect: Boolean(each.multiSelect), options }];
	});
	if (questions.length === 0) return null;
	return { questions, raw: input.questions, state: "pending", answers: [], note: null, receipt: undefined };
}

/** A text without its outer spaces, or `null`. */
export function trimmed(value) {
	return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

/** The answer to the question at `index` in the form of a line. */
export function answerLine(question, index, { selected = [], text = null, notes = null } = {}) {
	return { question_index: index, question: question.question, selected, custom_text: text, notes };
}

/** The answer in the words `value`: the labels that it names, and the rest as a typed text. */
export function answerInWords(question, index, value, notes = null) {
	const words = trimmed(Array.isArray(value) ? value.join(", ") : value);
	if (words === null) return answerLine(question, index, { notes });
	const labels = question.options.map(({ label }) => label);
	if (!question.multiSelect || labels.includes(words)) {
		const isOption = labels.includes(words);
		return answerLine(question, index, { selected: isOption ? [words] : [], text: isOption ? null : words, notes });
	}
	// The longest label first: a label can hold a comma.
	labels.sort((a, b) => b.length - a.length);
	const selected = [];
	const typed = [];
	for (let rest = words; rest !== ""; ) {
		const label = labels.find((each) => rest === each || rest.startsWith(`${each},`));
		const part = label ?? rest.split(",", 1)[0];
		if (label === undefined) typed.push(part.trim());
		else if (!selected.includes(label)) selected.push(label);
		rest = rest.slice(part.length + 1).trimStart();
	}
	return answerLine(question, index, { selected, text: typed.filter(Boolean).join(", ") || null, notes });
}

/** Whether an answer line says anything. */
export function isAnswered({ selected, custom_text }) {
	return selected.length > 0 || custom_text !== null;
}

/** Sets the answers of `question`; without any, it was cancelled. */
export function settle(question, answers, note = null) {
	question.answers = answers;
	question.note = note;
	question.state = answers.some(isAnswered) || note !== null ? "answered" : "cancelled";
}

/** Sets the answers from the plain text of a result. */
export function settleByText(question, text) {
	if (text === "" || CANCELLED.test(text)) settle(question, []);
	else if (question.questions.length === 1) settle(question, [answerInWords(question.questions[0], 0, text)]);
	else settle(question, [], text);
}

/**
 * A list of questions as the page can answer it (`multi_select`, a header and a description or `null`), or `null` when
 * one breaks a bound: 1 to 4 questions with 1 to 4 options, no text twice, and no text that is empty or too long.
 */
export function answerable(list) {
	if (!Array.isArray(list) || !within(list.length)) return null;
	const questions = [];
	for (const each of list) {
		if (!isObject(each) || !Array.isArray(each.options) || !within(each.options.length)) return null;
		const header = optional(each.header, 128);
		const options = each.options.map((option) => ({
			label: option?.label,
			description: optional(option?.description, 1_000),
		}));
		const good =
			isText(each.question, TEXT_MAX) &&
			header !== undefined &&
			options.every(({ label, description }) => isText(label, 256) && description !== undefined) &&
			new Set(options.map(({ label }) => label)).size === options.length &&
			!questions.some(({ question }) => question === each.question);
		if (!good) return null;
		questions.push({ question: each.question, header, multi_select: each.multiSelect === true, options });
	}
	return questions;
}

const within = (count) => count >= 1 && count <= 4;

function isText(value, max) {
	return typeof value === "string" && value.trim() !== "" && isBounded(value, max);
}

const isBounded = (value, max) => value.length <= 2 * max && !BAD_TEXT.test(value) && [...value].length <= max;

/** `value`, `null` when it says nothing, or `undefined` when it breaks a bound. */
function optional(value, max) {
	if (value === undefined || value === null) return null;
	if (typeof value !== "string" || !isBounded(value, max)) return undefined;
	return value.trim() === "" ? null : value;
}

/**
 * The owner's `answers` checked against `questions` (of `answerable`): `{ answers }`, or `{ reason }`. Each question has
 * one answer; one choice takes one label or a typed text, several take at least one of them. Nothing is cut.
 */
export function checkedAnswers(answers, questions) {
	if (!Array.isArray(answers) || answers.length === 0) return { reason: "no answers" };
	const checked = questions.map(() => undefined);
	for (const answer of answers) {
		const { question_index: index, selected, custom_text: text = null } = isObject(answer) ? answer : {};
		const question = Number.isSafeInteger(index) ? questions[index] : undefined;
		if (question === undefined) return { reason: "no such question" };
		if (checked[index] !== undefined) return { reason: "a question has two answers" };
		if (text !== null && !isText(text, TEXT_MAX)) return { reason: "the typed answer is not valid" };
		const labels = question.options.map(({ label }) => label);
		if (!Array.isArray(selected) || !selected.every((label) => labels.includes(label))) {
			return { reason: "a label is not an option of the question" };
		}
		if (new Set(selected).size !== selected.length) return { reason: "a label is given twice" };
		const count = selected.length + (text === null ? 0 : 1);
		if (question.multi_select ? count === 0 : count !== 1) {
			return { reason: `a question needs ${question.multi_select ? "at least" : "exactly"} one answer` };
		}
		checked[index] = { question_index: index, selected, custom_text: text };
	}
	return checked.includes(undefined) ? { reason: "a question has no answer" } : { answers: checked };
}
