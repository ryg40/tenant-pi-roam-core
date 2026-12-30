// Converts Jira Data Center wiki text into the plugin's safe Block[] representation.

import { safeHref } from "./adf.ts";
import type { Block, Span } from "./own.ts";

/** Maximum number of blocks emitted from one wiki text. */
const BLOCKS_MAX = 2_000;

const NO_URL_END = ".,;:!?'\"";

const MACRO_OPEN = /^\{(code|noformat|quote|panel)(?::([^}]*))?\}([\s\S]*)$/;
const COLOR_OPEN = /\{color(?::[^}]*)?\}/y;
const HEADING = /^h([1-6])\.\s+([\s\S]*)$/;
const LIST_ITEM = /^([*#-]+)\s+([\s\S]*)$/;
const TABLE_ROW = /^\|.*\|$/;
/** A person, by the name or the id of the account. */
const MENTION = /^~(?:accountid:)?(\S.*)$/;
/** A file of the ticket. `[^a-z]` is none: the name ends with a point and its kind. */
const FILE = /^\^.*\.\w{2,5}$/;
/** `!pier.png!` or the address of a picture, also with a size behind it. A "!" at a word is the end of a sentence. */
const PICTURE = /(?<!\w)!(https?:\/\/[^\s!|]+|[^\s!|][^!|\n]*\.[A-Za-z0-9]{2,5})(?:\|[^!\n]*)?!(?!\w)/y;

/** Converts Jira wiki text into `Block[]`; unknown syntax stays as plain text. */
export function wikiBlocks(source: string): Block[] {
	const lines = source.replace(/\r\n?/g, "\n").split("\n");
	const blocks: Block[] = [];
	const push = (block: Block) => {
		if (blocks.length < BLOCKS_MAX) blocks.push(block);
	};
	let paragraph: string[] = [];
	const orderByDepth: number[] = [];
	const flush = () => {
		if (paragraph.length > 0) push({ kind: "text", depth: 0, spans: wikiSpans(paragraph.join("\n")) });
		paragraph = [];
	};
	for (let i = 0; i < lines.length && blocks.length < BLOCKS_MAX; i += 1) {
		const line = lines[i] ?? "";
		const trimmed = line.trim();
		const macro = MACRO_OPEN.exec(trimmed);
		if (macro !== null) {
			const tag = macro[1] as "code" | "noformat" | "quote" | "panel";
			const params = macro[2] ?? "";
			const rest = macro[3] ?? "";
			const closer = `{${tag}}`;
			const inlineClose = rest.indexOf(closer);
			let body: string | undefined;
			if (inlineClose >= 0 && rest.slice(inlineClose + closer.length).trim() === "") {
				body = rest.slice(0, inlineClose);
			} else if (rest.trim() === "") {
				const bodyLines: string[] = [];
				for (i += 1; i < lines.length && lines[i]?.trim() !== closer; i += 1) bodyLines.push(lines[i] ?? "");
				body = bodyLines.join("\n");
			}
			if (body !== undefined) {
				flush();
				orderByDepth.length = 0;
				push(macroBlockOf(tag, params, body));
				continue;
			}
		}
		if (TABLE_ROW.test(trimmed)) {
			flush();
			orderByDepth.length = 0;
			const rows: Span[][][] = [];
			const grid: number[][] = [];
			let head = false;
			let count = 0;
			let rowIndex = i;
			for (; rowIndex < lines.length; rowIndex += 1) {
				const rowText = (lines[rowIndex] ?? "").trim();
				if (!TABLE_ROW.test(rowText)) break;
				const { cells, gaps, isHead } = parseTableRow(rowText);
				// A column of heads has one in the first row too.
				if (rowIndex === i) head = isHead;
				rows.push(cells);
				grid.push([...cells.keys()].filter((x) => !gaps.has(x)).map((x) => count + x));
				count += cells.length;
			}
			i = rowIndex - 1;
			const isShifted = grid.flat().length < count;
			if (rows.length > 0) push({ kind: "table", head, rows, ...(isShifted ? { grid } : {}) });
			continue;
		}
		const heading = HEADING.exec(line);
		if (heading !== null) {
			flush();
			orderByDepth.length = 0;
			push({ kind: "heading", level: Number(heading[1]), spans: wikiSpans(heading[2] ?? "") });
			continue;
		}
		if (/^----\s*$/.test(line)) {
			flush();
			orderByDepth.length = 0;
			push({ kind: "rule" });
			continue;
		}
		const item = LIST_ITEM.exec(line);
		if (item !== null) {
			flush();
			const markers = item[1] ?? "*";
			const depth = markers.length - 1;
			orderByDepth.length = depth + 1;
			let mark = "";
			if (markers.endsWith("#")) {
				const next = (orderByDepth[depth] ?? 0) + 1;
				orderByDepth[depth] = next;
				mark = `${next}.`;
			} else {
				orderByDepth[depth] = 0;
			}
			push({ kind: "item", depth, mark, spans: wikiSpans(item[2] ?? "") });
			continue;
		}
		if (trimmed === "") {
			flush();
			orderByDepth.length = 0;
		} else {
			paragraph.push(line);
		}
	}
	flush();
	return blocks;
}

function macroBlockOf(tag: "code" | "noformat" | "quote" | "panel", params: string, body: string): Block {
	switch (tag) {
		case "code":
			return { kind: "code", language: languageOf(params), text: body };
		case "noformat":
			return { kind: "code", language: "", text: body };
		case "quote":
			return { kind: "quote", spans: wikiSpans(body) };
		case "panel": {
			const title = paramOf(params, "title");
			const spans = wikiSpans(body);
			if (title !== "") {
				const prefix = wikiSpans(title).map((span): Span => ({ ...span, marks: [...span.marks, "strong"] }));
				if (spans.length > 0) prefix.push({ text: "\n", marks: [], href: "", as: "text" });
				return { kind: "panel", tone: "info", spans: [...prefix, ...spans] };
			}
			return { kind: "panel", tone: "info", spans };
		}
	}
}

function paramOf(params: string, wanted: string): string {
	for (const part of params.split("|")) {
		const eq = part.indexOf("=");
		if (eq === -1) continue;
		if (part.slice(0, eq).trim().toLowerCase() === wanted) return part.slice(eq + 1).trim();
	}
	return "";
}

function languageOf(params: string): string {
	const trimmed = params.trim();
	if (trimmed === "") return "";
	let bare = "";
	for (const part of trimmed.split("|")) {
		const item = part.trim();
		if (item === "") continue;
		const eq = item.indexOf("=");
		if (eq === -1) {
			if (bare === "") bare = item;
			continue;
		}
		if (item.slice(0, eq).trim().toLowerCase() === "language") return item.slice(eq + 1).trim();
	}
	return bare;
}

/**
 * The cells of a row, and whether each of them is a head: "||User||Password||". `gaps`: the empty cells that are only the
 * middle of a "||" in a row with "|", as in "|ada||abc12|", where Jira has one sign and no cell.
 */
function parseTableRow(line: string): {
	readonly cells: Span[][];
	readonly gaps: ReadonlySet<number>;
	readonly isHead: boolean;
} {
	const delim = line.startsWith("||") ? "||" : "|";
	const cells: string[] = [];
	const gaps = new Set<number>();
	let isHead = delim === "||";
	let from = delim.length;
	let i = from;
	let noCodeClose = false;
	let noBracketClose = false;
	while (i < line.length) {
		const ch = line[i];
		if (ch === "{" && line[i + 1] === "{" && !noCodeClose) {
			const end = line.indexOf("}}", i + 2);
			if (end > i + 2) {
				i = end + 2;
				continue;
			}
			if (end === -1) noCodeClose = true;
		}
		if (ch === "!") {
			PICTURE.lastIndex = i;
			if (PICTURE.test(line)) {
				i = PICTURE.lastIndex;
				continue;
			}
		}
		if (ch === "[" && !noBracketClose) {
			const end = line.indexOf("]", i + 1);
			if (end > i + 1) {
				i = end + 1;
				continue;
			}
			if (end === -1) noBracketClose = true;
		}
		// "\|" is a sign of the cell. Behind a line break, "\\", the cell can end.
		if (ch === "\\" && /[\\|]/.test(line[i + 1] ?? "")) {
			i += 2;
			continue;
		}
		if (ch === "|") {
			if (from === i && delim === "|") gaps.add(cells.length);
			cells.push(line.slice(from, i).trim());
			// Behind a head there can be a value: "||Password|abc12|".
			const isValueNext = !line.startsWith(delim, i);
			i += isValueNext ? 1 : delim.length;
			if (isValueNext && i < line.length) isHead = false;
			from = i;
			continue;
		}
		i += 1;
	}
	if (from < line.length) cells.push(line.slice(from).trim());
	return { cells: cells.map((cell) => wikiSpans(cell)), gaps, isHead };
}

function wikiSpans(text: string): Span[] {
	const spans: Span[] = [];
	let plainFrom = 0;
	// Track delimiters known to have no closing match ahead so repeated unclosed markers stay O(n).
	let noCodeClose = false;
	let noBracketClose = false;
	let noColorClose = false;
	let noStarClose = false;
	let noUnderClose = false;
	const flushPlain = (until: number) => {
		if (until > plainFrom) spans.push({ text: text.slice(plainFrom, until), marks: [], href: "", as: "text" });
	};
	let i = 0;
	while (i < text.length) {
		const ch = text[i];
		// A sign behind a `\` is no mark. The `\` stays in the words.
		if (ch === "\\" && /[\\{}[\]*_|^~!]/.test(text[i + 1] ?? "")) {
			i += 2;
			continue;
		}
		if (ch === "{" && text[i + 1] === "{" && !noCodeClose) {
			const end = text.indexOf("}}", i + 2);
			if (end > i + 2) {
				flushPlain(i);
				spans.push({ text: text.slice(i + 2, end), marks: ["code"], href: "", as: "text" });
				i = end + 2;
				plainFrom = i;
				continue;
			}
			if (end === -1) noCodeClose = true;
		}
		if (ch === "{" && !noColorClose) {
			COLOR_OPEN.lastIndex = i;
			const open = COLOR_OPEN.exec(text);
			if (open !== null) {
				const innerStart = i + open[0].length;
				const close = text.indexOf("{color}", innerStart);
				if (close >= innerStart) {
					flushPlain(i);
					spans.push(...wikiSpans(text.slice(innerStart, close)));
					i = close + "{color}".length;
					plainFrom = i;
					continue;
				}
				noColorClose = true;
			} else if (text.startsWith("{color:", i)) {
				// No `}` comes any more: each further `{color:` would be read to the end of the text.
				noColorClose = true;
			}
		}
		if (ch === "[" && !noBracketClose) {
			const close = text.indexOf("]", i + 1);
			if (close === -1) {
				noBracketClose = true;
			} else {
				const link = linkSpans(text.slice(i + 1, close));
				if (link !== undefined) {
					flushPlain(i);
					spans.push(...link);
					i = close + 1;
					plainFrom = i;
					continue;
				}
			}
		}
		if (ch === "!") {
			PICTURE.lastIndex = i;
			const picture = PICTURE.exec(text);
			if (picture !== null) {
				flushPlain(i);
				spans.push({ text: picture[1] ?? "", marks: [], href: "", as: "picture" });
				i = PICTURE.lastIndex;
				plainFrom = i;
				continue;
			}
		}
		if (ch === "*" && !noStarClose) {
			const pair = pairAt(text, i, "*", "strong");
			if (pair === "none") {
				noStarClose = true;
			} else if (pair !== undefined) {
				flushPlain(i);
				spans.push(...pair.spans);
				i = pair.end;
				plainFrom = i;
				continue;
			}
		}
		if (ch === "_" && !noUnderClose) {
			const pair = pairAt(text, i, "_", "em");
			if (pair === "none") {
				noUnderClose = true;
			} else if (pair !== undefined) {
				flushPlain(i);
				spans.push(...pair.spans);
				i = pair.end;
				plainFrom = i;
				continue;
			}
		}
		if (ch === "h" && (text.startsWith("http://", i) || text.startsWith("https://", i))) {
			let end = i;
			while (end < text.length && !/[\s<>()]/.test(text[end] ?? "")) end += 1;
			while (end > i && NO_URL_END.includes(text[end - 1] ?? "")) end -= 1;
			const raw = text.slice(i, end);
			const href = safeHref(raw);
			if (href !== "") {
				flushPlain(i);
				spans.push({ text: raw, marks: [], href, as: "text" });
				i = end;
				plainFrom = i;
				continue;
			}
		}
		i += 1;
	}
	flushPlain(text.length);
	return spans;
}

/** What stands between "[" and "]": a link, a person, or a file of the ticket; `undefined`: only words. */
function linkSpans(inner: string): Span[] | undefined {
	PICTURE.lastIndex = 0;
	// A picture as the label can have a "|" of its own.
	const sep = inner.indexOf("|", PICTURE.test(inner) ? PICTURE.lastIndex : 0);
	const label = sep === -1 ? "" : inner.slice(0, sep);
	const [target = ""] = inner.slice(sep + 1).split("|");
	const person = MENTION.exec(target)?.[1];
	if (person !== undefined) return [{ text: `@${label || person}`, marks: [], href: "", as: "mention" }];
	// A file stays in Jira, as a picture does, but not the words that somebody gave the link.
	if (FILE.test(target))
		return [{ text: label || target.slice(1), marks: [], href: "", as: label === "" ? "picture" : "text" }];
	const address = /^mailto:(\S+)$/i.exec(target)?.[1];
	if (address !== undefined) return [{ text: label || address, marks: [], href: "", as: "text" }];
	const href = safeHref(target);
	if (href === "") return undefined;
	const spans = label.includes("!") ? wikiSpans(label) : [];
	if (spans.some((span) => span.as === "picture")) return spans.map((span) => ({ ...span, href }));
	return [{ text: label || href, marks: [], href, as: "text" }];
}

function pairAt(
	text: string,
	start: number,
	mark: "*" | "_",
	kind: "strong" | "em",
): { spans: Span[]; end: number } | "none" | undefined {
	const prev = text[start - 1] ?? "";
	const next = text[start + 1] ?? "";
	if (mark === "_" && /\w/.test(prev)) return undefined;
	if (next === "" || /\s/.test(next)) return undefined;
	let close = text.indexOf(mark, start + 1);
	while (close > 0 && text[close - 1] === "\\") close = text.indexOf(mark, close + 1);
	if (close === -1) return "none";
	if (close === start + 1) return undefined;
	const beforeClose = text[close - 1] ?? "";
	const afterClose = text[close + 1] ?? "";
	if (/\s/.test(beforeClose)) return undefined;
	if (mark === "_" && /\w/.test(afterClose)) return undefined;
	// A person or a picture between the marks is one there too.
	const inner = wikiSpans(text.slice(start + 1, close));
	return { spans: inner.map((span) => ({ ...span, marks: [...span.marks, kind] })), end: close + 1 };
}
