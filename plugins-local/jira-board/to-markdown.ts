// The blocks of a text of Jira as Markdown, in the form that `markdown.ts` reads.

import type { Block, Span } from "./own.ts";

// Signs that no text has: they stand around the words of Jira until it is known where those are.
const BEGIN = "\uFDD0";
const END = "\uFDD1";

/**
 * Markdown, and where the words of Jira are in it: `own` is as long as `text` and has `OWN` in the place of each sign of
 * theirs, `ADDRESS` in an address without marks. The others are marks of Markdown.
 */
export type Markdown = { readonly text: string; readonly own: string };
export const OWN = BEGIN;
export const ADDRESS = "\uFDD2";

/** `blocks` as Markdown. What it can't write comes as its words. */
export function markdownOf(blocks: readonly Block[]): Markdown {
	const both = blocksText(blocks);
	return {
		text: both.replace(/[\uFDD0-\uFDD2]/g, ""),
		// A line end between two lines of words is one of theirs too.
		own: both
			.replace(/(?<=\uFDD0[^\uFDD1]*)\uFDD1\n\uFDD0/g, "\n")
			.replace(/([\uFDD0\uFDD2])([^\uFDD1]*)\uFDD1/g, (_, sign: string, words: string) => sign.repeat(words.length)),
	};
}

/** The words of Jira, line by line, so that a mark at the start of a line stands outside. */
const own = (words: string) => words.replace(/[^\n]+/g, `${BEGIN}$&${END}`);

/** The address of a link with a name. Its start is a mark: it makes a link of the name of a hidden part too. */
const target = (href: string) => {
	const start = /^https?:\/\//.exec(href)?.[0] ?? "";
	return start + own(href.slice(start.length));
};

function blocksText(blocks: readonly Block[]): string {
	let text = "";
	for (const [index, block] of blocks.entries()) {
		const isInList = block.kind === "item" && blocks[index - 1]?.kind === "item";
		text += `${index === 0 ? "" : isInList ? "\n" : "\n\n"}${blockText(block)}`;
	}
	return text;
}

function blockText(block: Block): string {
	switch (block.kind) {
		case "text":
			return indented(spansText(block.spans), block.depth);
		case "heading":
			return `${"#".repeat(block.level)} ${spansText(block.spans).replaceAll("\n", " ")}`;
		case "item": {
			const [first = "", ...rest] = spansText(block.spans).split("\n");
			const lines = [`${block.mark.startsWith("[") ? `- ${block.mark}` : block.mark || "-"} ${first}`];
			return indented([...lines, ...rest.map((line) => `  ${line}`)].join("\n"), block.depth);
		}
		case "code": {
			const longest = Math.max(2, ...[...block.text.matchAll(/`+/g)].map(([run]) => run.length));
			const fence = "`".repeat(longest + 1);
			return `${fence}${block.language}\n${own(block.text)}\n${fence}`;
		}
		case "quote":
		case "panel":
			return spansText(block.spans).replace(/^/gm, "> ");
		case "table":
			return block.rows.map((row) => row.map(spansText).join(" | ")).join("\n");
		case "rule":
			return "---";
		case "media":
			return own(block.name);
	}
}

const indented = (text: string, depth: number) => text.replace(/^(?=.)/gm, "  ".repeat(Math.max(0, depth)));

/** Signs of Markdown in the words stay as they are: a `\` before each would stand in the way of the writer. */
const spansText = (spans: readonly Span[]) => spans.map(spanText).join("");

function spanText({ text, marks, href }: Span): string {
	if (href !== "")
		return href === text
			? `${ADDRESS}${text}${END}`
			: `[${own(text)}](${/[()\s]/.test(href) ? `<${target(href)}>` : target(href)})`;
	const mark = marks.includes("code")
		? "`"
		: marks.includes("strong")
			? "**"
			: marks.includes("em")
				? "*"
				: marks.includes("strike")
					? "~~"
					: "";
	// A mark holds no space at its ends.
	const [, before = "", words = "", after = ""] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text) ?? [];
	return words === "" ? own(text) : `${own(before)}${mark}${own(words)}${mark}${own(after)}`;
}

/** `blocks` with each text and address in them changed by `change`. */
export function withTexts(blocks: readonly Block[], change: (text: string) => string): Block[] {
	const inSpans = (spans: readonly Span[]) =>
		spans.map((span) => ({ ...span, text: change(span.text), href: change(span.href) }));
	return blocks.map((block): Block => {
		switch (block.kind) {
			case "code":
				return { ...block, text: change(block.text) };
			case "table":
				return { ...block, rows: block.rows.map((row) => row.map(inSpans)) };
			case "media":
				return { ...block, name: change(block.name) };
			case "rule":
				return block;
			default:
				return { ...block, spans: inSpans(block.spans) };
		}
	});
}
