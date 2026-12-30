// The part of a description that is ours: from its heading to its last line. All else in the description is somebody
// else's and stays as it is, letter by letter.

import { blocksOf } from "./adf.ts";
import { blocksToText } from "./blocks-text.ts";
import { adfOfMarkdown, wikiOfMarkdown } from "./markdown.ts";
import type { Block } from "./own.ts";
import { listAt, textAt } from "./request.ts";
import { wikiBlocks } from "./wiki.ts";

/** What goes to Jira. `was`: the words of the first prompt that this one takes the place of; `null`: there is none. */
export type FirstPromptWrite = {
	readonly text: string;
	readonly to: { readonly kind: "comment" } | { readonly kind: "description"; readonly was: string | null };
};

/** The heading of the part. A teammate finds it by these words, and so does the next first prompt. */
export const TITLE = "First prompt for an agent";

/** The last line of the part, with its day. */
export const endLine = (day: string) => `End of the first prompt, written on ${day}.`;

const END = /^End of the first prompt, written on (\d{4}-\d{2}-\d{2})\.$/;

/** What a piece of a description is for the search of the part: its heading, its last line, or anything else. */
type Edge = { readonly kind: "title" } | { readonly kind: "end"; readonly day: string } | { readonly kind: "other" };

const OTHER: Edge = { kind: "other" };

const edgeOf = (isHeading: boolean, text: string): Edge => {
	const words = text.trim();
	if (isHeading) return words === TITLE ? { kind: "title" } : OTHER;
	const day = END.exec(words)?.[1];
	return day === undefined ? OTHER : { kind: "end", day };
};

/** Where the part stands: from the piece `from` up to and with `to`. */
export type Place =
	| { readonly kind: "none" }
	| { readonly kind: "there"; readonly from: number; readonly to: number; readonly day: string }
	/** One of its edges is gone, or there twice. */
	| { readonly kind: "unclear" };

function placeIn(edges: readonly Edge[]): Place {
	const titles = edges.flatMap(({ kind }, index) => (kind === "title" ? [index] : []));
	const ends = edges.flatMap((edge, index) => (edge.kind === "end" ? [{ index, day: edge.day }] : []));
	const [from] = titles;
	const [end] = ends;
	if (from === undefined && end === undefined) return { kind: "none" };
	if (from === undefined || end === undefined || titles.length > 1 || ends.length > 1 || end.index < from)
		return { kind: "unclear" };
	return { kind: "there", from, to: end.index, day: end.day };
}

/** The part in a description as the page has it. */
export const placeInBlocks = (blocks: readonly Block[]): Place =>
	placeIn(
		blocks.map((block) => {
			if (block.kind !== "heading" && block.kind !== "text") return OTHER;
			return edgeOf(block.kind === "heading", block.spans.map(({ text }) => text).join(""));
		}),
	);

/** `pieces` with `part` in the place of the one that stands at `place`, or at the end when there is none. */
export const withPart = <T>(pieces: readonly T[], place: Place, part: readonly T[]): T[] =>
	place.kind === "there" ? pieces.toSpliced(place.from, place.to - place.from + 1, ...part) : [...pieces, ...part];

/** The words of the part in a description as the page has it; `null`: there is none, or its edges are unclear. */
export function partIn(blocks: readonly Block[]): string | null {
	const place = placeInBlocks(blocks);
	return place.kind === "there" ? blocksToText(blocks.slice(place.from, place.to + 1)) : null;
}

/** Why nothing is written. `there`: the part has the new words already, as after an answer that was lost. */
type Not = "there" | "changed" | "unclear";

/** A description with the part in it, or why nothing is written. */
export type Placed =
	| { readonly kind: "placed"; readonly description: unknown; readonly length: number }
	| { readonly kind: Not };

/**
 * `description`, as Jira Cloud has it, with `markdown` as the part: in the place of the one with the words `was`, or at
 * the end (`null`: there was none). The other blocks are the same objects that Jira gave.
 */
export function placedInAdf(description: unknown, markdown: string, was: string | null): Placed {
	const blocks = listAt(description, "content") ?? [];
	const place = placeIn(
		blocks.map((block) => {
			const type = textAt(block, "type");
			return type === "heading" || type === "paragraph" ? edgeOf(type === "heading", textIn(block)) : OTHER;
		}),
	);
	const part = adfOfMarkdown(markdown);
	const not = whyNot(place, blocksOf(description), blocksOf(part), was);
	if (not !== undefined) return { kind: not };
	const content = withPart(blocks, place, listAt(part, "content") ?? []);
	const next = { type: "doc", version: 1, ...(description as object | null), content };
	return { kind: "placed", description: next, length: textIn(next).length };
}

/** The same for the wiki text of Jira Data Center. */
export function placedInWiki(description: string, markdown: string, was: string | null): Placed {
	const lines = [...description.matchAll(/([^\r\n]*)(?:\r\n|\r|\n|$)/g)].map(({ 1: text = "", index }) => ({
		text,
		at: index,
		end: index + text.length,
	}));
	const place = placeIn(
		lines.map(({ text }) => {
			const heading = /^\s*h[1-6]\.\s+(.*)$/.exec(text)?.[1];
			return edgeOf(heading !== undefined, heading ?? text);
		}),
	);
	const part = wikiOfMarkdown(markdown);
	const not = whyNot(place, wikiBlocks(description), wikiBlocks(part), was);
	if (not !== undefined) return { kind: not };
	const next =
		place.kind === "there"
			? description.slice(0, lines[place.from]!.at) + part + description.slice(lines[place.to]!.end)
			: `${description}${description === "" ? "" : "\n\n"}${part}`;
	return { kind: "placed", description: next, length: next.length };
}

/**
 * Why `part` does not go into the description `now`, in the place of the part with the words `was`; `undefined`: it does.
 * `place`: where that one stands in what Jira gave. When the page would find it elsewhere, nobody can say where it ends.
 */
export function whyNot(
	place: Place,
	now: readonly Block[],
	part: readonly Block[],
	was: string | null,
): Not | undefined {
	if (place.kind === "unclear" || place.kind !== placeInBlocks(now).kind) return "unclear";
	const words = partIn(now);
	if (words !== null && words === partIn(part)) return "there";
	// The words and not the day: a teammate can correct them on the day when they were written.
	return words === was ? undefined : "changed";
}

/** All text in a node of a document of Jira. A document that is deeper than this is none that a person wrote. */
function textIn(node: unknown, depth = 0): string {
	if (depth > 50) return "";
	return textAt(node, "text") + (listAt(node, "content") ?? []).map((inner) => textIn(inner, depth + 1)).join("");
}
