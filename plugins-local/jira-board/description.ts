// The title and the description of a ticket for a text that takes their place: what Markdown can write goes to the
// writer, and all else (pictures, tables, panels, lists of tasks) stays in Jira as it is, below the new text.

import { createHash } from "node:crypto";
import { blocksOf, safeHref } from "./adf.ts";
import { Hidden } from "./hidden.ts";
import { adfOfMarkdown, wikiOfMarkdown } from "./markdown.ts";
import type { Block } from "./own.ts";
import { withoutSecretCells } from "./private.ts";
import { listAt, textAt } from "./request.ts";
import { type Markdown, markdownOf, withTexts } from "./to-markdown.ts";
import { wikiBlocks } from "./wiki.ts";

/** The heading of the part that `/sharpen` keeps at the end of a description. A new text leaves that part alone. */
export const FIRST_PROMPT = "First prompt for an agent";

/** A piece of a description as Jira has it (`T`), and as blocks. `stays`: Markdown can't write it. */
type Piece<T> = { readonly raw: T; readonly blocks: readonly Block[]; readonly stays: boolean };

/** The words of a ticket. Keys and emails in them have a name in their place (`HIDDEN_1`). */
export type Words = {
	/** Another one after each change of the title or the description in Jira. */
	readonly mark: string;
	readonly title: string;
	/** What a new text takes the place of, as Markdown. */
	readonly text: string;
	/** What stays below the new text, for the page, and as Markdown for the model. */
	readonly stays: readonly Block[];
	readonly staysText: string;
	/** How many keys and emails are hidden. */
	readonly hidden: number;
	/** A new title and text as Jira takes them: with what stays, and with what was hidden. */
	readonly put: (now: { readonly title: string; readonly text: string }) => {
		readonly title: string;
		readonly description: unknown;
	};
};

/** The words of a ticket of Jira Cloud, whose descriptions are documents (`null`: none). */
export function cloudWords(title: string, document: unknown): Words {
	const pieces = (listAt(document, "content") ?? []).map((raw) => ({
		raw,
		blocks: blocksOf(withAddresses(raw)),
		stays: !canWrite(raw),
	}));
	return wordsFrom(title, document, pieces, (text, stays, hidden) => {
		const written = adfOfMarkdown(text, (words) => hidden.shown(words));
		const content = text.trim() === "" && stays.length > 0 ? [] : (listAt(written, "content") ?? []);
		return { type: "doc", version: 1, content: [...content, ...stays] };
	});
}

/** The words of a ticket of Jira Data Center, whose descriptions are wiki text. */
export function wikiWords(title: string, source: string): Words {
	return wordsFrom(title, source, wikiPieces(source), (text, stays, hidden) => {
		// A hidden part is wiki text as it stood in Jira, with each `\` of it: it goes in last. Its name can have one too.
		const written = wikiOfMarkdown(text).replace(/HIDDEN\\?(_\d+)/g, (_, number) => hidden.shown(`HIDDEN${number}`));
		return [written, ...stays].filter((part) => part !== "").join("\n\n");
	});
}

/** The words of a ticket of the demo, which keeps blocks. */
export function demoWords(title: string, blocks: readonly Block[]): Words {
	const pieces = blocks.map((raw) => ({ raw, blocks: [raw], stays: isOnlyJiras(raw) }));
	return wordsFrom(title, blocks, pieces, (text, stays, hidden) => [
		...blocksOf(adfOfMarkdown(text, (words) => hidden.shown(words))),
		...stays,
	]);
}

function wordsFrom<T>(
	title: string,
	raw: unknown,
	pieces: readonly Piece<T>[],
	joined: (text: string, stays: readonly T[], hidden: Hidden) => unknown,
): Words {
	const prompt = pieces.findIndex(({ blocks: [first] }) => isFirstPrompt(first));
	const isWritten = ({ stays }: Piece<T>, index: number) => !stays && (prompt < 0 || index < prompt);
	const kept = pieces.filter((piece, index) => !isWritten(piece, index));
	const hidden = new Hidden();
	const stays = kept.flatMap(({ blocks }) => blocks);
	const hide = ({ text, own }: Markdown) => hidden.hide(text, own);
	const words = {
		title: hidden.hide(title),
		// In the finished text: in the blocks, an email with a part in bold is two words.
		text: hide(markdownOf(pieces.filter(isWritten).flatMap(({ blocks }) => blocks))),
		staysText: hide(markdownOf(withoutSecretCells(stays))),
		stays: withTexts(stays, (text) => hidden.hide(text)),
	};
	return {
		...words,
		// It goes to the page and back, so it is short. Jira gives a text that nobody changed in the same form again.
		mark: createHash("sha256")
			.update(JSON.stringify([title, raw]))
			.digest("hex"),
		hidden: hidden.count,
		put: (now) => ({
			title: hidden.shown(now.title),
			description: joined(
				now.text,
				kept.map((piece) => piece.raw),
				hidden,
			),
		}),
	};
}

const isFirstPrompt = (block: Block | undefined) =>
	block?.kind === "heading" &&
	block.spans
		.map(({ text }) => text)
		.join("")
		.trim() === FIRST_PROMPT;

/** Whether a block has something that only Jira's own editor can write. */
function isOnlyJiras(block: Block): boolean {
	switch (block.kind) {
		case "media":
		case "table":
		case "panel":
			return true;
		case "item":
			return block.mark.startsWith("[");
		default:
			return false;
	}
}

/** The nodes that Markdown writes, or whose words it keeps: a mention becomes a name, a status its word. */
const WRITTEN: ReadonlySet<string> = new Set([
	...["paragraph", "heading", "bulletList", "orderedList", "listItem", "codeBlock", "blockquote", "rule"],
	...["text", "hardBreak", "mention", "emoji", "status", "date", "inlineCard"],
]);

const canWrite = (node: unknown): boolean =>
	WRITTEN.has(textAt(node, "type")) && (listAt(node, "content") ?? []).every(canWrite);

/**
 * `node` with the address of each link that Markdown can't write as words behind its name: "Ada (ada@example.com)". A
 * link with a part in bold is several texts: the address stands behind the last one.
 */
function withAddresses(node: unknown): unknown {
	const content = listAt(node, "content");
	if (content === undefined) return node;
	const inner = content.flatMap((one, index) => {
		const address = otherAddress(one);
		const isLast = address !== "" && address !== otherAddress(content[index + 1]);
		if (!isLast || textAt(one, "text") === address) return [withAddresses(one)];
		return [one, { type: "text", text: ` (${address})` }];
	});
	return { ...(node as object), content: inner };
}

/** The address of the link of a text when it is no address of the web, else `""`. */
function otherAddress(node: unknown): string {
	const link = (listAt(node, "marks") ?? []).find((mark) => textAt(mark, "type") === "link");
	const href = textAt(link, "attrs", "href");
	return safeHref(href) === "" ? href.replace(/^mailto:/i, "") : "";
}

/** The macros of wiki text that Markdown writes too. A colour is a mark in a line. */
const WRITTEN_MACROS: ReadonlySet<string> = new Set(["code", "noformat", "quote", "color"]);
const MACRO = /^\{([a-z][\w-]*)(?::[^}]*)?\}/i;

/** A macro behind other words. One without a value has to be a known one: "/tickets/{id}" has none. */
const MACRO_INSIDE =
	/(?<![\\{])\{(?:([a-z][\w-]*):[^}\n]*|(panel|info|note|warning|tip|expand|toc|anchor|jira|jiraissues|status|html|csv|chart))\}/gi;

/** A link to an email with a name. */
const MAIL_LINK = /\[([^\]|\n]+)\|mailto:([^\]|\s]+)(?:\|[^\]\n]*)?\]/gi;

/** A picture (`!plan.png|thumbnail!`) or a file (`[^plan.pdf]`). */
const FILE = /(?:^|[^\w!\\])![^\s!|][^!|\n]*(?:\|[^!\n]*)?!(?!\w)|\[\^[^\]\n]+\]/;

/** Wiki text in pieces: each macro, each table, each line with a picture or a file, and what stands between them. */
function wikiPieces(source: string): readonly Piece<string>[] {
	const lines = source.replace(/\r\n?/g, "\n").split("\n");
	const pieces: { raw: string[]; stays: boolean }[] = [];
	const add = (raw: readonly string[], stays: boolean, isOwn = false) => {
		const last = pieces.at(-1);
		if (!isOwn && last !== undefined && last.stays === stays) last.raw.push(...raw);
		else pieces.push({ raw: [...raw], stays });
	};
	for (let index = 0; index < lines.length; index += 1) {
		const line = lines[index] ?? "";
		const first = MACRO.exec(line.trim())?.[1];
		const name = first === undefined || first === "color" ? macroInside(line) : first;
		const isHeading = /^h[1-6]\.\s/.test(line);
		if (name !== undefined) {
			const end = macroEnd(lines, index, name);
			const macro = lines.slice(index, end + 1);
			add(macro, !WRITTEN_MACROS.has(name) || (name === "quote" && macro.some(isOnlyWikis)), isHeading);
			index = end;
		} else add([line], isOnlyWikis(line), isHeading);
	}
	return pieces
		.map(({ raw, stays }) => ({ raw: raw.join("\n").trim(), stays }))
		.filter(({ raw }) => raw !== "")
		.map(({ raw, stays }) => ({ raw, blocks: wikiBlocks(raw.replace(MAIL_LINK, "$1 ($2)")), stays }));
}

/** The first macro in `line` that Markdown can't write. */
const macroInside = (line: string) =>
	[...line.matchAll(MACRO_INSIDE)]
		.map(([, valued, known]) => (valued ?? known ?? "").toLowerCase())
		.find((name) => !WRITTEN_MACROS.has(name));

/** Whether a line has something that only wiki text can write: a table, a picture, a file or a macro. */
const isOnlyWikis = (line: string) => line.trim().startsWith("|") || FILE.test(line) || macroInside(line) !== undefined;

/** The last line of the macro that begins at `start`: its own line when nothing closes it, as with `{toc}`. */
function macroEnd(lines: readonly string[], start: number, name: string): number {
	const close = `{${name}}`;
	const [, ...behind] = (lines[start] ?? "").split(new RegExp(`\\{${name}(?::[^}]*)?\\}`, "i"));
	if (behind.length > 1) return start;
	const end = lines.findIndex((line, index) => index > start && line.includes(close));
	return end < 0 ? start : end;
}
