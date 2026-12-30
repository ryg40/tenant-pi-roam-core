// An architecture as the one text that goes out, copied or as a comment. A comment goes to Jira as plain text, so the
// marks of the Markdown go, and each line is a paragraph of its own.

import type { Block, Span } from "./own.ts";
import type { Architecture } from "./own-architecture.ts";
import type { JiraT } from "./use-write.ts";

/** The whole text of `architecture`, made from the tickets `keys`. */
export function architectureText(architecture: Architecture, keys: readonly string[], t: JiraT): string {
	const { title, requirements, conflicts, known, design, decisions, steps, assumptions, open, dropped } = architecture;
	const part = (heading: string, lines: readonly string[]) =>
		lines.length === 0 ? [] : [heading, ...lines.map((line) => `- ${line}`)];
	const lost = dropped.map(({ id }) => id);
	return [
		title,
		t("archFrom", keys),
		...part(
			t("archConflicts"),
			conflicts.map(({ keys, what }) => about(keys.join(", "), what)),
		),
		...part(
			t("archRequirements"),
			requirements.map(({ id, key, says, quote }) => `${id}, ${key}: ${says} ${t("archQuote", quote)}`),
		),
		...(lost.length === 0 ? [] : [t("archDroppedText", lost)]),
		...part(
			t("archKnown"),
			known.map(
				({ id, say, quote, kind, path, heading, date }) =>
					// As in a first prompt: the name of a note says nothing to a teammate, and maybe too much.
					`${id}: ${say} ${t("archQuote", quote)} (${t("firstFrom", kind === "document" ? { kind, path, heading, date } : { kind, path: "", heading: "", date })})`,
			),
		),
		`${t("archDesign")}\n\n${plainOf(design)}`,
		...part(
			t("archDecisions"),
			decisions.map(
				(one) => `${one.chosen}${forWords(one.for)}\n${t("archInstead", one.insteadOf)}\n${one.because}`,
			),
		),
		...part(
			t("archSteps"),
			steps.map((one) => `${one.what}${forWords(one.for)}\n${t("archCheck", one.check)}`),
		),
		...part(
			t("archAssumptions"),
			assumptions.map(({ key, what }) => about(key, what)),
		),
		...part(
			t("archOpen"),
			open.map(({ key, question }) => about(key, question)),
		),
	].join("\n\n");
}

/** `words` with the ticket that they are about. */
export const about = (key: string, words: string) => (key === "" ? words : `${key}: ${words}`);

/** The requirements that something is for, behind its words. */
export const forWords = (ids: readonly string[]) => (ids.length === 0 ? "" : ` (${ids.join(", ")})`);

const plainOf = (blocks: readonly Block[]): string =>
	blocks
		.map(plainBlock)
		.filter((words) => words !== "")
		.join("\n\n");

const wordsIn = (spans: readonly Span[]) => spans.map(({ text }) => text).join("");

function plainBlock(block: Block): string {
	switch (block.kind) {
		case "text":
		case "heading":
		case "quote":
		case "panel":
			return wordsIn(block.spans);
		case "item":
			return `${"  ".repeat(block.depth)}${block.mark || "-"} ${wordsIn(block.spans)}`;
		case "code":
			return block.text;
		// The Markdown of a design makes no table and no picture, and a line across says nothing.
		case "table":
		case "rule":
		case "media":
			return "";
	}
}
