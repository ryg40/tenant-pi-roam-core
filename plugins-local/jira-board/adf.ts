// Converts between Atlassian Document Format (ADF) and the plugin's safe Block[] representation.

import { at, listAt, textAt } from "./json.ts";
import type { Block, Span } from "./own.ts";

/** Maximum nesting depth accepted when reading arbitrary ADF trees. */
const DEPTH_MAX = 50;

/** Maximum number of blocks emitted from one document. */
const BLOCKS_MAX = 2_000;

/** Maximum number of ADF nodes visited in one document to bound single-block payloads. */
const NODES_MAX = 20_000;

type WalkState = {
	readonly push: (block: Block) => boolean;
	visited: number;
	/** Whether a limit left something out. */
	isCut: boolean;
};

const takeNode = (state: WalkState): boolean => {
	state.visited += 1;
	if (state.visited > NODES_MAX) state.isCut = true;
	return state.visited <= NODES_MAX;
};

const isTooDeep = (treeDepth: number, state: WalkState): boolean => {
	if (treeDepth > DEPTH_MAX) state.isCut = true;
	return treeDepth > DEPTH_MAX;
};

/** Trailing sentence punctuation excluded from bare HTTP URLs. */
const NO_URL_END = ".,;:!?'\"";

const PANEL_TONES = new Set(["info", "note", "success", "warning", "error"]);

/** Keeps `raw` only when `URL.parse` accepts it as an http or https address. */
export function safeHref(raw: unknown): string {
	if (typeof raw !== "string") return "";
	const url = URL.parse(raw);
	return url !== null && (url.protocol === "http:" || url.protocol === "https:") ? raw : "";
}

/** Converts an arbitrary ADF value into `Block[]`, stopping at depth and block limits. */
export const blocksOf = (document: unknown): Block[] => readAdf(document).blocks;

/** The same, and whether a limit cut something off: then the blocks are not the whole document. */
export function readAdf(document: unknown): { readonly blocks: Block[]; readonly isCut: boolean } {
	const blocks: Block[] = [];
	const push = (block: Block): boolean => {
		if (blocks.length >= BLOCKS_MAX) {
			state.isCut = true;
			return false;
		}
		blocks.push(block);
		return true;
	};
	const state: WalkState = { push, visited: 0, isCut: false };
	walkBlock(document, 0, 0, state);
	return { blocks, isCut: state.isCut };
}

/** Converts plain comment text into an ADF document: paragraphs at empty lines, hardBreaks, and http links. */
export function adfOf(text: string): { type: "doc"; version: 1; content: unknown[] } {
	const normalized = text.replace(/\r\n?/g, "\n");
	const parts = normalized.split(/\n[ \t]*\n+/);
	const content: unknown[] = [];
	for (const part of parts) {
		const trimmed = part.trim();
		if (trimmed === "") continue;
		const lines = trimmed.split("\n");
		const inline: unknown[] = [];
		for (let i = 0; i < lines.length; i += 1) {
			if (i > 0) inline.push({ type: "hardBreak" });
			inline.push(...adfLine(lines[i] ?? ""));
		}
		content.push({ type: "paragraph", content: inline });
	}
	return { type: "doc", version: 1, content: content.length === 0 ? [{ type: "paragraph", content: [] }] : content };
}

function adfLine(line: string): unknown[] {
	const out: unknown[] = [];
	const urlPattern = /https?:\/\/[^\s<>()]+/g;
	let from = 0;
	for (let match = urlPattern.exec(line); match !== null; match = urlPattern.exec(line)) {
		const start = match.index;
		let end = start + match[0].length;
		while (end > start && NO_URL_END.includes(line[end - 1] ?? "")) end -= 1;
		const rawUrl = line.slice(start, end);
		const href = safeHref(rawUrl);
		if (href === "") continue;
		if (start > from) out.push({ type: "text", text: line.slice(from, start) });
		out.push({ type: "text", text: rawUrl, marks: [{ type: "link", attrs: { href } }] });
		from = end;
		urlPattern.lastIndex = end;
	}
	if (from < line.length) out.push({ type: "text", text: line.slice(from) });
	return out;
}

function walkBlock(node: unknown, listDepth: number, treeDepth: number, state: WalkState): boolean {
	if (typeof node !== "object" || node === null || isTooDeep(treeDepth, state)) return true;
	if (!takeNode(state)) return false;
	const { push } = state;
	const type = textAt(node, "type");
	const content = listAt(node, "content") ?? [];
	switch (type) {
		case "doc":
			return walkChildren(content, listDepth, treeDepth + 1, state);
		case "paragraph": {
			const spans = inlineSpans(content, treeDepth + 1, state);
			return spans.length === 0 ? true : push({ kind: "text", depth: listDepth, spans });
		}
		case "heading": {
			const rawLevel = Number(at(node, "attrs", "level"));
			const level = Number.isFinite(rawLevel) ? Math.min(6, Math.max(1, Math.trunc(rawLevel))) : 1;
			return push({ kind: "heading", level, spans: inlineSpans(content, treeDepth + 1, state) });
		}
		case "bulletList":
			return walkList(content, "bullet", 1, listDepth, treeDepth + 1, state);
		case "orderedList": {
			const rawOrder = Number(at(node, "attrs", "order"));
			const start = Number.isFinite(rawOrder) && rawOrder >= 0 ? Math.trunc(rawOrder) : 1;
			return walkList(content, "ordered", start, listDepth, treeDepth + 1, state);
		}
		case "taskList":
			return walkTaskList(content, listDepth, treeDepth + 1, state);
		case "decisionList":
			return walkDecisionList(content, listDepth, treeDepth + 1, state);
		case "decisionItem":
			return push({ kind: "item", depth: listDepth, mark: "", spans: inlineSpans(content, treeDepth + 1, state) });
		case "codeBlock": {
			const language = textAt(node, "attrs", "language");
			return push({ kind: "code", language, text: plainText(content, treeDepth + 1, state) });
		}
		case "blockquote":
			return push({ kind: "quote", spans: mergedSpans(content, treeDepth + 1, state) });
		case "panel": {
			const rawTone = textAt(node, "attrs", "panelType");
			const tone = PANEL_TONES.has(rawTone)
				? (rawTone as "info" | "note" | "success" | "warning" | "error")
				: "info";
			return push({ kind: "panel", tone, spans: mergedSpans(content, treeDepth + 1, state) });
		}
		case "table":
			return walkTable(content, treeDepth + 1, state);
		case "rule":
			return push({ kind: "rule" });
		case "mediaSingle":
		case "mediaGroup":
			return walkMedia(content, listDepth, treeDepth + 1, state);
		case "media":
			return push({ kind: "media", name: mediaName(node) });
		case "blockCard":
		case "embedCard": {
			const span = cardSpan(node);
			return span === undefined ? true : push({ kind: "text", depth: listDepth, spans: [span] });
		}
		case "expand":
		case "nestedExpand": {
			const title = textAt(node, "attrs", "title");
			if (title !== "" && !push({ kind: "heading", level: 4, spans: [plainSpan(title)] })) return false;
			return walkChildren(content, listDepth, treeDepth + 1, state);
		}
		default: {
			if (content.length > 0) return walkChildren(content, listDepth, treeDepth + 1, state);
			const text = fallbackTextOf(node);
			return text === "" ? true : push({ kind: "text", depth: listDepth, spans: [plainSpan(text)] });
		}
	}
}

function walkChildren(children: readonly unknown[], listDepth: number, treeDepth: number, state: WalkState): boolean {
	for (const child of children) {
		if (!walkBlock(child, listDepth, treeDepth, state)) return false;
	}
	return true;
}

function walkList(
	items: readonly unknown[],
	style: "bullet" | "ordered",
	start: number,
	listDepth: number,
	treeDepth: number,
	state: WalkState,
): boolean {
	let order = start;
	for (const item of items) {
		if (isTooDeep(treeDepth, state)) return true;
		if (!takeNode(state)) return false;
		const mark = style === "ordered" ? `${order}.` : "";
		if (style === "ordered") order += 1;
		const children = listAt(item, "content") ?? [];
		const first = children[0];
		if (first !== undefined && textAt(first, "type") === "paragraph") {
			const spans = inlineSpans(listAt(first, "content") ?? [], treeDepth + 1, state);
			if (!state.push({ kind: "item", depth: listDepth, mark, spans })) return false;
			if (!walkChildren(children.slice(1), listDepth + 1, treeDepth + 1, state)) return false;
		} else {
			if (!state.push({ kind: "item", depth: listDepth, mark, spans: [] })) return false;
			if (!walkChildren(children, listDepth + 1, treeDepth + 1, state)) return false;
		}
	}
	return true;
}

function walkTaskList(items: readonly unknown[], listDepth: number, treeDepth: number, state: WalkState): boolean {
	for (const item of items) {
		if (isTooDeep(treeDepth, state)) return true;
		if (!takeNode(state)) return false;
		const type = textAt(item, "type");
		if (type === "taskList") {
			if (!walkTaskList(listAt(item, "content") ?? [], listDepth + 1, treeDepth + 1, state)) return false;
			continue;
		}
		const mark = textAt(item, "attrs", "state") === "DONE" ? "[x]" : "[ ]";
		const spans = inlineSpans(listAt(item, "content") ?? [], treeDepth + 1, state);
		if (!state.push({ kind: "item", depth: listDepth, mark, spans })) return false;
	}
	return true;
}

function walkDecisionList(items: readonly unknown[], listDepth: number, treeDepth: number, state: WalkState): boolean {
	for (const item of items) {
		if (isTooDeep(treeDepth, state)) return true;
		if (!takeNode(state)) return false;
		const type = textAt(item, "type");
		if (type === "decisionList") {
			if (!walkDecisionList(listAt(item, "content") ?? [], listDepth + 1, treeDepth + 1, state)) return false;
			continue;
		}
		const spans = inlineSpans(listAt(item, "content") ?? [], treeDepth + 1, state);
		if (!state.push({ kind: "item", depth: listDepth, mark: "", spans })) return false;
	}
	return true;
}

function walkTable(rows: readonly unknown[], treeDepth: number, state: WalkState): boolean {
	if (isTooDeep(treeDepth, state)) return true;
	const parsedRows: Span[][][] = [];
	let head = false;
	for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
		if (!takeNode(state)) break;
		const cells = listAt(rows[rowIndex], "content") ?? [];
		// A column of heads has one in the first row too.
		if (rowIndex === 0) head = cells.length > 0 && cells.every((cell) => textAt(cell, "type") === "tableHeader");
		const parsedCells: Span[][] = [];
		for (const cell of cells) {
			if (!takeNode(state)) break;
			parsedCells.push(mergedSpans(listAt(cell, "content") ?? [], treeDepth + 1, state));
		}
		if (parsedCells.length > 0) parsedRows.push(parsedCells);
	}
	if (parsedRows.length === 0) return true;
	const grid = gridOf(rows);
	return state.push({ kind: "table", head, rows: parsedRows, ...(grid === undefined ? {} : { grid }) });
}

/** Which cell stands at each place of a table with merged cells; `undefined`: it has none, or is too large to say. */
function gridOf(rows: readonly unknown[]): number[][] | undefined {
	const grid: number[][] = rows.map(() => []);
	let count = 0;
	let places = 0;
	for (const [y, row] of rows.entries()) {
		let x = 0;
		for (const cell of listAt(row, "content") ?? []) {
			while (grid[y]?.[x] !== undefined) x += 1;
			const wide = Math.max(1, Number(at(cell, "attrs", "colspan")) || 1);
			const high = Math.min(rows.length - y, Math.max(1, Number(at(cell, "attrs", "rowspan")) || 1));
			places += wide * high;
			if (places > NODES_MAX) return undefined;
			for (const line of grid.slice(y, y + high)) for (let i = 0; i < wide; i += 1) line[x + i] = count;
			count += 1;
		}
	}
	return places === count ? undefined : grid.map((line) => Array.from(line, (cell) => cell ?? -1));
}

function walkMedia(children: readonly unknown[], listDepth: number, treeDepth: number, state: WalkState): boolean {
	const mediaNodes = children.filter((child) => textAt(child, "type") === "media");
	if (mediaNodes.length === 0) {
		if (!state.push({ kind: "media", name: "media" })) return false;
	} else {
		for (const media of mediaNodes) {
			if (!state.push({ kind: "media", name: mediaName(media) })) return false;
		}
	}
	for (const child of children) {
		if (textAt(child, "type") !== "caption") continue;
		const spans = inlineSpans(listAt(child, "content") ?? [], treeDepth, state);
		if (spans.length > 0 && !state.push({ kind: "text", depth: listDepth, spans })) return false;
	}
	return true;
}

function mediaName(node: unknown): string {
	return textAt(node, "attrs", "alt") || textAt(node, "attrs", "id") || textAt(node, "attrs", "url") || "media";
}

const pictureSpan = (node: unknown): Span => ({ text: mediaName(node), marks: [], href: "", as: "picture" });

function cardSpan(node: unknown): Span | undefined {
	const url = textAt(node, "attrs", "url") || textAt(node, "attrs", "data", "url");
	const label = textAt(node, "attrs", "data", "name") || url;
	return label === "" ? undefined : { text: label, marks: [], href: safeHref(url), as: "text" };
}

function fallbackTextOf(node: unknown): string {
	return (
		textAt(node, "text") ||
		textAt(node, "attrs", "text") ||
		textAt(node, "attrs", "title") ||
		textAt(node, "attrs", "url") ||
		textAt(node, "attrs", "shortName")
	);
}

function mergedSpans(nodes: readonly unknown[], treeDepth: number, state: WalkState): Span[] {
	if (isTooDeep(treeDepth, state)) return [];
	const spans: Span[] = [];
	for (let i = 0; i < nodes.length; i += 1) {
		if (!takeNode(state)) break;
		if (i > 0 && spans.length > 0) spans.push(plainSpan("\n"));
		const node = nodes[i];
		const content = listAt(node, "content");
		const type = textAt(node, "type");
		if (type === "paragraph" || type === "heading") {
			spans.push(...inlineSpans(content ?? [], treeDepth + 1, state));
		} else if (type === "codeBlock") {
			const code = plainText(content ?? [], treeDepth + 1, state);
			if (code !== "") spans.push({ text: code, marks: ["code"], href: "", as: "text" });
		} else if (type === "expand" || type === "nestedExpand") {
			const title = textAt(node, "attrs", "title");
			if (title !== "") spans.push({ text: title, marks: ["strong"], href: "", as: "text" });
			if (content !== undefined) {
				if (title !== "" && content.length > 0) spans.push(plainSpan("\n"));
				spans.push(...mergedSpans(content, treeDepth + 1, state));
			}
		} else if (type === "media") {
			spans.push(pictureSpan(node));
		} else if (type === "blockCard" || type === "embedCard") {
			const span = cardSpan(node);
			if (span !== undefined) spans.push(span);
		} else if (type === "taskItem") {
			const mark = textAt(node, "attrs", "state") === "DONE" ? "[x] " : "[ ] ";
			spans.push(plainSpan(mark), ...inlineSpans(content ?? [], treeDepth + 1, state));
		} else if (content !== undefined) {
			spans.push(...mergedSpans(content, treeDepth + 1, state));
		} else {
			spans.push(...inlineSpans([node], treeDepth + 1, state));
		}
	}
	return spans;
}

function inlineSpans(nodes: readonly unknown[], treeDepth: number, state: WalkState): Span[] {
	if (isTooDeep(treeDepth, state)) return [];
	const spans: Span[] = [];
	for (const node of nodes) {
		if (typeof node !== "object" || node === null) continue;
		if (!takeNode(state)) break;
		const type = textAt(node, "type");
		switch (type) {
			case "text": {
				const text = textAt(node, "text");
				if (text !== "") spans.push(textSpan(text, listAt(node, "marks")));
				break;
			}
			case "hardBreak":
				spans.push(plainSpan("\n"));
				break;
			case "mention": {
				const text = textAt(node, "attrs", "text") || `@${textAt(node, "attrs", "id") || "user"}`;
				spans.push({ text, marks: [], href: "", as: "mention" });
				break;
			}
			case "emoji": {
				const text = textAt(node, "attrs", "text") || textAt(node, "attrs", "shortName");
				if (text !== "") spans.push(plainSpan(text));
				break;
			}
			case "inlineCard":
			case "blockCard":
			case "embedCard": {
				const span = cardSpan(node);
				if (span !== undefined) spans.push(span);
				break;
			}
			case "mediaInline":
			case "media":
				spans.push(pictureSpan(node));
				break;
			case "status": {
				const text = textAt(node, "attrs", "text");
				if (text !== "") spans.push({ text, marks: [], href: "", as: "status" });
				break;
			}
			case "date": {
				const raw = textAt(node, "attrs", "timestamp");
				const ms = Number(raw);
				const parsed = raw !== "" && Number.isFinite(ms) ? new Date(ms) : undefined;
				const text =
					parsed !== undefined && Number.isFinite(parsed.getTime()) ? parsed.toISOString().slice(0, 10) : raw;
				if (text !== "") spans.push(plainSpan(text));
				break;
			}
			default: {
				const content = listAt(node, "content");
				if (content !== undefined) spans.push(...inlineSpans(content, treeDepth + 1, state));
				else {
					const text = fallbackTextOf(node);
					if (text !== "") spans.push(plainSpan(text));
				}
				break;
			}
		}
	}
	return spans;
}

function textSpan(text: string, rawMarks: readonly unknown[] | undefined): Span {
	const marks: Span["marks"] = [];
	let href = "";
	if (rawMarks !== undefined) {
		for (const mark of rawMarks) {
			const type = textAt(mark, "type");
			switch (type) {
				case "strong":
				case "em":
				case "code":
				case "strike":
				case "underline":
					if (!marks.includes(type)) marks.push(type);
					break;
				case "link":
					href = safeHref(at(mark, "attrs", "href"));
					break;
			}
		}
	}
	return { text, marks, href, as: "text" };
}

function plainText(nodes: readonly unknown[], treeDepth: number, state: WalkState): string {
	if (isTooDeep(treeDepth, state)) return "";
	let out = "";
	for (const node of nodes) {
		if (typeof node !== "object" || node === null) continue;
		if (!takeNode(state)) break;
		const type = textAt(node, "type");
		if (type === "hardBreak") out += "\n";
		else if (type === "text") out += textAt(node, "text");
		else {
			const content = listAt(node, "content");
			if (content !== undefined) out += plainText(content, treeDepth + 1, state);
		}
	}
	return out;
}

const plainSpan = (text: string): Span => ({ text, marks: [], href: "", as: "text" });
