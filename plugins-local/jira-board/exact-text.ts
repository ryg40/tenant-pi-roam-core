// A long text of Jira as Markdown, only when that Markdown gives the same text again: else a change of one word would take
// away what Markdown can't hold (a table, a panel, a mention, a picture, a color, a second mark on a word).

import { isDeepStrictEqual } from "node:util";
import { blocksOf } from "./adf.ts";
import { adfOfMarkdown, wikiOfMarkdown } from "./markdown.ts";
import { listAt } from "./request.ts";
import { markdownOf } from "./to-markdown.ts";
import { wikiBlocks } from "./wiki.ts";

/** The longest Markdown that a person can send. */
const LENGTH_MAX = 32_767;

/** The Markdown of a document of Jira Cloud; `undefined`: it can't hold all of it. */
export function exactOfAdf(document: unknown): string | undefined {
	const { text } = markdownOf(blocksOf(document));
	const isExact = isDeepStrictEqual(formOf(adfOfMarkdown(text)), formOf(document));
	return isExact && text.length <= LENGTH_MAX ? text : undefined;
}

/** The Markdown of a wiki text of Jira Data Center; `undefined`: it can't hold all of it. */
export function exactOfWiki(source: string): string | undefined {
	const { text } = markdownOf(wikiBlocks(source));
	const isExact = wikiForm(wikiOfMarkdown(text)) === wikiForm(source);
	return isExact && text.length <= LENGTH_MAX ? text : undefined;
}

/**
 * A node to compare: all that Jira has in it, but `localId` (an id of its own), the order of the marks, where a text is
 * cut into neighbours with the same marks, the `order` of a list that starts at 1, and an empty paragraph at the very end
 * of the document, which shows nothing and which the editor of Jira adds.
 */
type Form = {
	/** `type`, `text`, `version`, and what is not known here. */
	readonly own: Readonly<Record<string, unknown>>;
	readonly attrs: Readonly<Record<string, unknown>>;
	readonly marks: readonly Form[];
	readonly content: readonly Form[];
};

function formOf(node: unknown): Form {
	const { attrs, marks: _marks, content: _content, ...own } = recordOf(node);
	const { localId: _id, ...its } = recordOf(attrs);
	if (own.type === "orderedList" && its.order === 1) delete its.order;
	const marks = (listAt(node, "marks") ?? []).map(formOf);
	const content = joined((listAt(node, "content") ?? []).map(formOf));
	const isEndEmpty = own.type === "doc" && isDeepStrictEqual(content.at(-1), EMPTY);
	return {
		...{ own, attrs: its },
		marks: marks.sort((a, b) => String(a.own.type).localeCompare(String(b.own.type))),
		content: isEndEmpty ? content.slice(0, -1) : content,
	};
}

const EMPTY: Form = { own: { type: "paragraph" }, attrs: {}, marks: [], content: [] };

const recordOf = (value: unknown): Record<string, unknown> =>
	typeof value === "object" && value !== null ? { ...value } : {};

/** `nodes` with neighbouring texts of the same marks as one. */
function joined(nodes: readonly Form[]): readonly Form[] {
	const all: Form[] = [];
	for (const node of nodes) {
		const last = all.at(-1);
		if (last?.own.type === "text" && node.own.type === "text" && isDeepStrictEqual(last.marks, node.marks))
			all[all.length - 1] = { ...last, own: { ...last.own, text: `${last.own.text}${node.own.text}` } };
		else all.push(node);
	}
	return all;
}

const ITEM = /^[*#]+\s/;
const HEADING = /^h[1-6]\.\s/;
const CODE = /^\s*\{code(?::[^}]*)?\}\s*$/;
/** A link in brackets, or an address without them and without the signs of the sentence behind it. */
const LINK = /\[([^[\]]*)\]|https?:\/\/[^\s<>()[\]|]*[^\s<>()[\]|.,;:!?'"]/g;
const SELF_NAMED = /^(https?:\/\/[^|\s]+)(?:\|\1)?$/;

/** `line` with each link that has its address as its name in the form `[address]`, which says where the address ends. */
const withLinks = (line: string) =>
	line.replace(LINK, (link, inner?: string) => {
		const address = inner === undefined ? link : SELF_NAMED.exec(inner)?.[1];
		return address === undefined ? link : `[${address}]`;
	});

/**
 * `source` with one way to write what Jira shows the same: one or two line ends around a heading or before a list, line
 * ends at the end, and an address without a name. Code stays as it is.
 */
function wikiForm(source: string): string {
	const lines = source.replaceAll("\r\n", "\n").replace(/\n+$/, "").split("\n");
	let isCode = false;
	return lines
		.flatMap((line, index) => {
			if (isCode) {
				isCode = line.trim() !== "{code}";
				return [line];
			}
			isCode = CODE.test(line);
			const isFree = line === "" && standsApart(lines[index - 1] ?? "", lines[index + 1] ?? "");
			return isFree ? [] : [withLinks(line)];
		})
		.join("\n");
}

/** Whether `next` is a block of its own below `last` without an empty line too. A text right below an item belongs to it. */
const standsApart = (last: string, next: string) =>
	last !== "" && next !== "" && (HEADING.test(last) || HEADING.test(next) || (ITEM.test(next) && !ITEM.test(last)));
