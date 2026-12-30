// The prompt "Rewrite": what goes to the model of a ticket, and the check of what comes back. What got
// lost (`facts.ts`) is shown to the person; it holds nothing back.

import { arr, checkValue, obj, type Static, str } from "@earendil-works/pi-roam/v1";
import type { Words } from "./description.ts";
import { namesIn } from "./hidden.ts";
import { HEADING } from "./markdown.ts";
import type { Draft } from "./own-rewrite.ts";
import type { Read } from "./prompt-run.ts";
import { promptFor } from "./prompts.ts";
import { parsed } from "./request.ts";

/** The most characters of a description that go to the model. A cut text would lose what stands behind the cut. */
export const TEXT_MAX = 20_000;

const Said = obj({
	title: str({ min: 1, max: 255 }),
	text: str({ min: 1, max: 32_767 }),
	missing: arr(str({ max: 1_000 }), { max: 5 }),
	left_out: arr(obj({ words: str({ max: 2_000 }), why: str({ max: 1_000 }) }), { max: 50 }),
	note: str({ max: 1_000 }),
});

/** The message for the words of a ticket of the type `type`. `template`: the text of a new ticket of this type. */
export function rewriteMessage(words: Words, type: string, template: string): string {
	const headings = template.split("\n").flatMap((line) => HEADING.exec(line)?.[2]?.trim() ?? []);
	return promptFor("rewrite", {
		headings,
		ticket: { type, title: words.title, text: words.text },
		stays: words.staysText,
	});
}

/** Reads the answer of the model about `words`. */
export function draftIn(said: string, words: Words): Read<Draft> {
	const value = parsed(said.slice(said.indexOf("{"), said.lastIndexOf("}") + 1));
	const wrong = checkValue(Said, value);
	if (wrong !== undefined) return { kind: "unfit", why: wrong };
	const { title, text, missing, left_out: leftOut, note } = value as Static<typeof Said>;
	// A question goes to Jira as a comment, where nothing puts the hidden part back.
	if (missing.some((question) => /\bHIDDEN_\d/.test(question)))
		return { kind: "unfit", why: "A question in `missing` can't name a hidden key or email." };
	const { mark, stays, hidden } = words;
	const known = namesIn(`${words.title}\n${words.text}`);
	const made = [...namesIn([title, text, ...leftOut.map((one) => one.words)].join("\n"))].find(
		(name) => !known.has(name),
	);
	if (made !== undefined)
		return { kind: "unfit", why: `${made} does not stand in the title or the text of the ticket.` };
	return {
		kind: "fits",
		value: {
			was: { title: words.title, text: words.text, mark },
			now: { title: title.replace(/\s+/g, " ").trim(), text: text.trim() },
			stays: [...stays],
			...{ hidden, missing, leftOut, note },
		},
	};
}

/** The least characters of a line that is no chance when two texts have it. */
const LINE_MIN = 15;

/** The lines of what stays that `text` has too, though the old text did not: in Jira they would stand there two times. */
export function repeatedIn(text: string, words: Words): readonly string[] {
	return linesOf(words.staysText).filter((line) => text.includes(line) && !words.text.includes(line));
}

const linesOf = (text: string) =>
	text
		.split("\n")
		.map((line) => line.replace(/^[\s>-]*(?:\[[ x]\] )?/, "").trim())
		.filter((line) => line.length >= LINE_MIN);
