// A text of Jira as Markdown: whole for the agent of a session, and without persons, emails and pictures for another
// plugin.

import type { Cut } from "./failure.ts";
import type { Block, Span } from "./own.ts";

/** What stands in the place of a person. */
const PERSON = "[a person]";

/**
 * An email in the words of a ticket, also half in bold. `react@19.0.0`, `actions/checkout@v4` and `deploy@build01` are
 * none: the host needs a point, and a last part that begins with a letter. `git@github.com:acme/shop.git` is none for
 * its path: without one, `git@` can be the address of a person. Each part has a limit, so a long text costs no more than
 * its length.
 */
const EMAIL =
	/(?<![\p{L}\p{N}._%+-])(?!git@[\p{L}\p{N}.-]{1,255}:[\p{L}\p{N}/~])[\p{L}\p{N}._%+-]{1,64}[*_~`]{0,3}(?:@|%40)[*_~`]{0,3}(?:[\p{L}\p{N}-]{1,63}\.){1,8}\p{L}[\p{L}\p{N}-]{1,62}/giu;

/** `text` with "…" in the place of each email, or with what `cut` gives. */
export const withoutEmails = (text: string, cut: Cut = () => "…") => text.replace(EMAIL, (email) => cut(email));

/** `blocks` as Markdown. */
export function blocksToText(blocks: readonly Block[]): string {
	let text = "";
	let before: Block["kind"] | undefined;
	for (const block of blocks) {
		const part = blockToText(block);
		if (part === "") continue;
		// Two entries of a list stand together. All else needs an empty line, or it becomes a part of what stands before.
		const gap = before === undefined ? "" : before === "item" && block.kind === "item" ? "\n" : "\n\n";
		text += gap + part;
		before = block.kind;
	}
	return text;
}

/** `blocks` without a mention of a person and without a picture, and how many pictures were taken out. */
export function withoutPersons(blocks: readonly Block[]): {
	readonly blocks: readonly Block[];
	readonly pictures: number;
} {
	let pictures = 0;
	const cleared = (spans: readonly Span[]): Span[] =>
		spans.flatMap((span): Span[] => {
			if (span.as === "mention") return [{ text: PERSON, marks: [], href: "", as: "text" }];
			if (span.as !== "picture") return [span];
			pictures += 1;
			// A picture can be the label of a link: the address stays, one time, where the label has no words.
			const label = spans.filter(({ href }) => href !== "" && href === span.href);
			const isWordless = label.every(({ as, text }) => as === "picture" || text.trim() === "");
			const isFirst = label.find(({ as }) => as === "picture") === span;
			return isWordless && isFirst ? [{ ...span, text: span.href, as: "text" }] : [];
		});
	const kept = blocks.flatMap((block): Block[] => {
		switch (block.kind) {
			case "media":
				pictures += 1;
				return [];
			case "code":
			case "rule":
				return [block];
			case "table":
				return [{ ...block, rows: block.rows.map((row) => row.map(cleared)) }];
			default: {
				const spans = cleared(block.spans);
				// A line that had only a picture goes with it.
				return spans.length === 0 && block.spans.length > 0 ? [] : [{ ...block, spans }];
			}
		}
	});
	return { blocks: kept, pictures };
}

function blockToText(block: Block): string {
	switch (block.kind) {
		case "text":
			return indented(spansToText(block.spans), block.depth);
		case "heading":
			return `${"#".repeat(block.level)} ${spansToText(block.spans)}`;
		case "item":
			return `${indent(block.depth)}${markOf(block.mark)} ${spansToText(block.spans)}`;
		case "code": {
			const fence = codeFence(block.text, 3);
			return `${fence}${block.language}\n${block.text}\n${fence}`;
		}
		case "quote":
			return spansToText(block.spans).replace(/^/gm, "> ");
		case "panel":
			return `[${block.tone}] ${spansToText(block.spans)}`;
		case "table":
			return tableToText(block);
		case "rule":
			return "---";
		case "media":
			return `[attachment: ${block.name}]`;
	}
}

/** A dot, a number, or a task, which Markdown knows only behind a dot. */
const markOf = (mark: string) => (mark === "" ? "-" : mark.startsWith("[") ? `- ${mark}` : mark);

function tableToText({ head, rows }: Extract<Block, { kind: "table" }>): string {
	const lines = rows.map((row) =>
		row.map((cell) =>
			spansToText(cell)
				.replace(/\s*\n\s*/g, " ")
				.replaceAll("|", "\\|"),
		),
	);
	const wide = Math.max(...lines.map((cells) => cells.length));
	const empty = Array.from({ length: wide }, () => "");
	// Markdown has no table without a head.
	const [first = empty, ...others] = head ? lines : [empty, ...lines];
	return [first, empty.map(() => "---"), ...others].map((cells) => `| ${cells.join(" | ")} |`).join("\n");
}

const spansToText = (spans: readonly Span[]) => spans.map(spanToText).join("");

function spanToText({ text, marks, href }: Span): string {
	const words = text.trim();
	if (words === "") return text;
	const from = text.indexOf(words);
	let marked = words;
	if (marks.includes("code")) {
		const fence = codeFence(words, 1);
		marked = fence.length === 1 ? `\`${words}\`` : `${fence} ${words} ${fence}`;
	}
	if (marks.includes("strike")) marked = `~~${marked}~~`;
	if (marks.includes("em")) marked = `*${marked}*`;
	if (marks.includes("strong")) marked = `**${marked}**`;
	if (href !== "" && href !== words) marked = `[${marked}](${/[()\s]/.test(href) ? `<${href}>` : href})`;
	// A mark beside a blank is no mark in Markdown.
	return `${text.slice(0, from)}${marked}${text.slice(from + words.length)}`;
}

/** Deep enough for what stands below a dot and below a number. */
const indent = (depth: number) => "    ".repeat(Math.max(0, depth));

const indented = (text: string, depth: number) => (depth > 0 ? text.replace(/^(?=.)/gm, indent(depth)) : text);

/** Backticks, at least `least`, that do not stand in `text`. */
function codeFence(text: string, least: number): string {
	const longest = Math.max(least - 1, ...[...text.matchAll(/`+/g)].map(([ticks]) => ticks.length));
	return "`".repeat(longest + 1);
}
