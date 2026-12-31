// Our text in a page of Confluence, from the start of the page to its first heading 1: where it stands in the characters of
// the page, a new one in its place, and what it holds that Pi Roam never writes. All behind it belongs to people. So the page
// is never parsed and printed again: that would change numbers and escapes.

import { createHash } from "node:crypto";
import { safeHref } from "./adf.ts";
import { Failure } from "./failure.ts";
import { listAt, parsed, textAt } from "./json.ts";
import type { AdfDocument } from "./markdown.ts";

/** The ADF text of a page in three pieces. Together they are the whole text, but for a comma behind `ours`. */
export type PageParts = {
	readonly before: string;
	/** Our blocks, `""` when the page starts with a heading 1. */
	readonly ours: string;
	/** From the first heading 1 on, or from the end of the blocks when there is none. A write leaves it as it is. */
	readonly rest: string;
};

/** Cuts `page`, the ADF text of a page as Confluence gave it. */
export function partsOf(page: string): PageParts {
	const blocks = listAt(parsed(page), "content");
	if (blocks === undefined) throw new Failure("unreadable", "Confluence");
	const { start, places, end } = blockPlaces(page);
	const title = blocks.findIndex(isTitle);
	const ours = title < 0 ? places : places.slice(0, title);
	return {
		before: page.slice(0, start),
		ours: page.slice(ours[0]?.from ?? start, ours.at(-1)?.to ?? start),
		rest: page.slice(places[title]?.from ?? end),
	};
}

/** The ADF text of the page with `text` in the place of our text. */
export function joined({ before, rest }: PageParts, text: AdfDocument): string {
	const ours = text.content.map((block) => JSON.stringify(block)).join(",");
	return `${before}${ours}${rest.startsWith("{") ? "," : ""}${rest}`;
}

/** Whether `text` has a heading 1 of its own, which would end our text. */
export const hasTitle = (text: AdfDocument): boolean => text.content.some(isTitle);

const isTitle = (block: unknown) => textAt(block, "type") === "heading" && textAt(block, "attrs", "level") === "1";

/** A block in the characters of a page. */
type Place = { readonly from: number; readonly to: number };

/** Where the blocks of `page` stand, which is JSON with a list `content`, and where that list starts and ends. */
function blockPlaces(page: string): {
	readonly start: number;
	readonly places: readonly Place[];
	readonly end: number;
} {
	const signs = /"[^"\\]*(?:\\.[^"\\]*)*"|[[\]{}]/g;
	const places: Place[] = [];
	let depth = 0;
	let name = "";
	let start = -1;
	let end = -1;
	let from = 0;
	for (let sign = signs.exec(page); sign !== null; sign = signs.exec(page)) {
		const { 0: text, index } = sign;
		if (text === "{" || text === "[") {
			depth += 1;
			if (start < 0 && depth === 2 && text === "[" && name === "content") start = index + 1;
			else if (start >= 0 && depth === 3) from = index;
		} else if (text === "}" || text === "]") {
			depth -= 1;
			if (start >= 0 && depth === 1) {
				end = index;
				break;
			}
			if (start >= 0 && depth === 2) places.push({ from, to: index + 1 });
		} else if (depth === 1) name = JSON.parse(text);
	}
	return { start, places, end };
}

// What the converter for a document writes (`adfOfDocument`).
const WRITTEN: ReadonlySet<string> = new Set([
	...["paragraph", "heading", "bulletList", "orderedList", "listItem", "codeBlock", "blockquote", "rule"],
	...["table", "tableRow", "tableHeader", "tableCell", "text", "hardBreak"],
]);
const WRITTEN_MARKS: ReadonlySet<string> = new Set(["code", "strong", "em", "strike"]);

/**
 * Whether `ours` holds something that Pi Roam never writes: a comment, a picture, a macro, a color, a link that is no
 * address of the web, or a heading 1, at any depth: inside a table or a quote it does not end our text, but a person can
 * have written notes below it. No other attribute counts, because Confluence adds some by itself.
 */
export function hasForeignParts(ours: string): boolean {
	const isForeign = (node: unknown): boolean =>
		!WRITTEN.has(textAt(node, "type")) ||
		isTitle(node) ||
		(listAt(node, "marks") ?? []).some(isForeignMark) ||
		(listAt(node, "content") ?? []).some(isForeign);
	return (JSON.parse(`[${ours}]`) as unknown[]).some(isForeign);
}

const isForeignMark = (mark: unknown) =>
	textAt(mark, "type") === "link"
		? safeHref(textAt(mark, "attrs", "href")) === ""
		: !WRITTEN_MARKS.has(textAt(mark, "type"));

/** Stands for our text in a page, to see whether somebody changed it. */
export const textMark = (ours: string): string => hashOf(ours);

/** Stands for what a window showed of a page: its space, its version and our text. */
export const pressMark = (space: string, version: number, text: string): string =>
	hashOf(JSON.stringify([space, version, text]));

const hashOf = (text: string) => createHash("sha256").update(text).digest("hex");
