// The facts of a text that a new one must not lose: ticket keys, addresses, dates and numbers.

import type { Draft } from "./own-rewrite.ts";

const MONTHS =
	"january|february|march|april|may|june|july|august|september|october|november|december|januar|februar|märz|mai|juni|juli|oktober|dezember|jan|feb|mar|apr|jun|jul|aug|sept?|oct|okt|nov|dec|dez";

/** Each kind takes its words out of the text, so that a number in an address or a date is no fact of its own. */
const KINDS: readonly RegExp[] = [
	/https?:\/\/[^\s<>()"`\]]+/g,
	// The name of a hidden key or email.
	/\bHIDDEN_\d+\b/g,
	/\b[A-Z][A-Z0-9_]+-\d+\b/g,
	new RegExp(`\\b\\d{1,2}\\.? (?:${MONTHS})\\b\\.?(?: \\d{4})?`, "gi"),
	new RegExp(`\\b(?:${MONTHS})\\.? \\d{1,2}\\b(?:,? \\d{4}\\b)?`, "gi"),
	// A sign counts: "-10" is not "10". The line in "5-10" and "v-2" is none, nor the dash of a list.
	/(?:(?<![\p{L}\p{N}_.,:/)-])[-−])?\d+(?:[.,:/-]\d+)*/gu,
];

/** The number of an item of a list says nothing of the ticket. In "1. März" it is a day. */
const LIST_NUMBER = new RegExp(`^\\s*\\d{1,9}(?:\\)|\\.(?! (?:${MONTHS})\\b))(?=\\s)`, "gim");

/** The facts of `text`, each one time, in the order of their kinds. */
export function factsOf(text: string): readonly string[] {
	const facts = new Set<string>();
	let rest = text.replace(LIST_NUMBER, "");
	for (const kind of KINDS)
		rest = rest.replace(kind, (words) => {
			facts.add(words.replace(/[.,;:!?'*_]+$/, ""));
			return " ";
		});
	return [...facts];
}

/** The facts of `before` that `after` does not have. */
export function lostFacts(before: string, after: string): readonly string[] {
	const now = new Set(factsOf(after).map(spelled));
	return factsOf(before).filter((fact) => !now.has(spelled(fact)));
}

/** The facts of the old title and text that a person's text of now does not have, and that the model did not name. */
export function lostOf(
	{ was, leftOut }: Pick<Draft, "was" | "leftOut">,
	{ title, text }: { readonly title: string; readonly text: string },
): readonly string[] {
	return lostFacts(`${was.title}\n${was.text}`, [title, text, ...leftOut.map(({ words }) => words)].join("\n"));
}

/** An address says another place with other letters; "1 March" and "1 march" are the same day. */
const spelled = (fact: string) => (fact.startsWith("http") ? fact : fact.toLowerCase().replace("−", "-"));
