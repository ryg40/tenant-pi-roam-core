// The text of a draft: the text of its type, which a person or an agent fills, and then what comes from the issue or the
// workstream.

import { type DraftField, type Issue, VALUE_MAX } from "./own.ts";
import type { Workstream } from "./travelr.ts";

/** An issue with its text. */
export type WholeIssue = Issue & { readonly body: string };

/** The most keys of one issue that are looked for. */
const KEYS_MAX = 5;

/** What has the form of the key of a ticket in `text`, each once. */
export const keysIn = (text: string) =>
	[...new Set(text.match(/(?<![A-Za-z0-9_-])[A-Z][A-Z0-9_]{1,19}-[1-9]\d{0,9}(?![A-Za-z0-9_-])/g))].slice(0, KEYS_MAX);

/** The part with the issue, or with the workstream, begins with one of these lines. */
const FROM_ISSUE = "## From the issue";
const FROM_WORK = "## From the workstream";

/** What a new ticket begins with: a title, and the part of its text that comes from the issue or the workstream. */
export type Begun = { readonly title: string; readonly part: (max: number) => string };

/** What the ticket of `issue` begins with. */
export const begunOf = (issue: WholeIssue): Begun => ({ title: issue.title, part: (max) => issuePart(issue, max) });

/** The title and the text of a new draft, for a type with the text `template` (`""`: none). */
export function firstFields(begun: Begun, type: string, template: string): DraftField[] {
	const title = oneLine(begun.title);
	return [
		{ field: "summary", label: "Title", write: "", values: title === "" ? [] : [cut(title, 255)] },
		{
			field: "description",
			label: "Description",
			write: orderOf(type, template),
			values: [joined(template, begun.part(VALUE_MAX - template.length))],
		},
	];
}

/** What an agent is asked to write; `""`: the type has no text, so there is nothing to fill. */
export function orderOf(type: string, template: string): string {
	if (template.trim() === "") return "";
	return [
		`This text of a ticket of the type ${type}, filled in from the issue. Keep its headings and their order. Put what the`,
		"issue says in place of each line in brackets, and leave out a line of which the issue says nothing. Do not copy the",
		`address or the whole text of the issue: they stand below your text already.\n${template}`,
	].join(" ");
}

/** `description` in its two parts: what a person or an agent writes, and what comes from the issue or the workstream. */
export function partsOf(description: string): { readonly text: string; readonly fromIssue: string } {
	const [at = -1] = [FROM_ISSUE, FROM_WORK]
		.map((line) => `\n${description}`.indexOf(`\n${line}\n`))
		.filter((one) => one !== -1)
		.sort((a, b) => a - b);
	if (at === -1) return { text: description.trim(), fromIssue: "" };
	return { text: description.slice(0, at).trim(), fromIssue: description.slice(at) };
}

/** The two parts as one text. */
export const joined = (text: string, fromIssue: string) =>
	[text.trim(), fromIssue].filter((part) => part !== "").join("\n\n");

/** The address of `issue`, the day when it was finished, and its text, in at most `max` characters. */
function issuePart({ url, body, closed }: WholeIssue, max: number): string {
	const head = `${FROM_ISSUE}\n${url}${closed === null ? "" : `\n\nFinished on ${new Date(closed).toISOString().slice(0, 10)}.`}`;
	const text = cut(body.trim(), Math.max(0, max - head.length - 4));
	return text === "" ? head : `${head}\n\n${text}`;
}

/** The purpose and the milestone of `stream`, and a line with the address for each of `issues`, in `max` characters. */
export function storyPart(
	{ purpose, milestone, milestoneDate }: Workstream,
	issues: readonly { readonly name: string; readonly number: number; readonly title: string; readonly url: string }[],
	max: number,
): string {
	const day = milestoneDate === null || milestoneDate === "" ? "" : ` (${milestoneDate.slice(0, 10)})`;
	const reached = milestone === null || milestone === "" ? [] : [`Milestone: ${oneLine(milestone)}${day}`];
	const lines = issues.map(({ name, number, title, url }) => `- ${name}#${number} ${oneLine(title)}: ${url}`);
	const list = lines.length === 0 ? [] : [`Finished issues:\n\n${lines.join("\n")}`];
	const rest = [...reached, ...list].join("\n\n");
	const about = cut(purpose.trim(), Math.max(0, max - FROM_WORK.length - rest.length - 8));
	return cut(`${FROM_WORK}\n${[about, rest].filter((part) => part !== "").join("\n\n")}`, max);
}

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/** The first `max` characters of `text`, with a mark when it had more. */
function cut(text: string, max: number): string {
	if (text.length <= max) return text;
	// No half of a character that takes two.
	return `${text.slice(0, Math.max(0, max - 1)).replace(/[\ud800-\udbff]$/, "")}…`;
}
