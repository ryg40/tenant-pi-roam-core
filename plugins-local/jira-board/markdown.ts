// The Markdown of a new ticket for Jira: as Atlassian's document format (ADF) for Jira Cloud, and as wiki text for Jira Data
// Center. It knows what tickets use: headings, lists, quotes, code, rules and marks in a line. All else stays text. The other
// way, from Jira to the page, is in `adf.ts` and `wiki.ts`; a comment goes as plain text (`adfOf` there).
// https://developer.atlassian.com/cloud/jira/platform/apis/document/structure/

/** A run of text with its marks. */
type Run = {
	readonly text: string;
	readonly code?: true;
	readonly strong?: true;
	readonly em?: true;
	readonly strike?: true;
	readonly href?: string;
};

/** A line, with its place in the whole text. */
type Line = { readonly text: string; readonly at: number };

/** A block. A list item is a paragraph and the lists below it. */
type Block =
	| { readonly kind: "heading"; readonly level: number; readonly runs: readonly Run[] }
	| { readonly kind: "paragraph"; readonly runs: readonly Run[] }
	| { readonly kind: "code"; readonly language: string; readonly lines: readonly Line[] }
	| { readonly kind: "quote"; readonly blocks: readonly Block[] }
	| { readonly kind: "list"; readonly ordered: boolean; readonly items: readonly (readonly Block[])[] }
	| { readonly kind: "rule" };

/** `markdown` as an ADF document. `change` gets the words when the marks around them are read: what it gives has none. */
export function adfOfMarkdown(markdown: string, change = (words: string) => words): unknown {
	const content = blocksOf(linesOf(markdown)).map((block) => adfBlock(withWords(block, change)));
	return { type: "doc", version: 1, content: content.length === 0 ? [{ type: "paragraph", content: [] }] : content };
}

/** `block` with its words and addresses changed by `change`. */
function withWords(block: Block, change: (words: string) => string): Block {
	const inside = (blocks: readonly Block[]) => blocks.map((inner) => withWords(inner, change));
	switch (block.kind) {
		case "heading":
		case "paragraph": {
			const runs = block.runs.map(({ text, href, ...marks }) => ({
				...{ ...marks, text: change(text) },
				...(href === undefined ? {} : { href: change(href) }),
			}));
			return { ...block, runs };
		}
		case "code":
			return { ...block, lines: block.lines.map(({ text, at }) => ({ text: change(text), at })) };
		case "quote":
			return { ...block, blocks: inside(block.blocks) };
		case "list":
			return { ...block, items: block.items.map(inside) };
		case "rule":
			return block;
	}
}

/** `markdown` as wiki text. */
export function wikiOfMarkdown(markdown: string): string {
	return blocksOf(linesOf(markdown))
		.map((block) => wikiBlock(block, ""))
		.join("\n\n");
}

/** The places of the lines of `markdown` that are inside a block of code, without the marks around it. */
export function codeIn(markdown: string): ReadonlySet<number> {
	const placesIn = (blocks: readonly Block[]): readonly number[] =>
		blocks.flatMap((block) => {
			switch (block.kind) {
				case "code":
					return block.lines.map(({ at }) => at);
				case "quote":
					return placesIn(block.blocks);
				case "list":
					return block.items.flatMap(placesIn);
				default:
					return [];
			}
		});
	return new Set(placesIn(blocksOf(linesOf(markdown))));
}

const linesOf = (markdown: string): readonly Line[] => textsOf(markdown).map((text, at) => ({ text, at }));

/** The lines of a text, whichever way they end. */
export const textsOf = (markdown: string): readonly string[] => markdown.split(/\r\n?|\n/);

// Anyone can write an issue, so each pattern here ends in a time that grows with the length of the line only: what
// follows a mark is taken as it is (`[\s\S]*$` always fits), and code looks at the rest.
const FENCE = /^ {0,3}(`{3,}|~{3,})([\s\S]*)$/;
/** A heading: its marks, and its text. */
export const HEADING = /^ {0,3}(#{1,6})\s([\s\S]*)$/;
const RULE = /^ {0,3}(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/;
const QUOTE = /^ {0,3}> ?/;
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+([\s\S]*)$/;

/** How deep quotes and lists go: a text of any other depth stays flat. */
const DEPTH_MAX = 6;

function blocksOf(lines: readonly Line[], depth = 0): readonly Block[] {
	const blocks: Block[] = [];
	let open: string[] = [];
	const close = () => {
		if (open.length > 0) blocks.push({ kind: "paragraph", runs: runsOf(open.join("\n")) });
		open = [];
	};
	for (let at = 0; at < lines.length; at += 1) {
		const line = lines[at]!.text;
		const fence = FENCE.exec(line);
		if (fence !== null && !fence[2]!.includes("`")) {
			close();
			const code: Line[] = [];
			for (at += 1; at < lines.length && !isFenceEnd(lines[at]!.text, fence[1]!); at += 1) code.push(lines[at]!);
			const language = /^[\w+#.-]*/.exec(fence[2]!.trimStart())![0];
			blocks.push({ kind: "code", language, lines: code });
			continue;
		}
		const heading = HEADING.exec(line);
		if (heading !== null) {
			close();
			blocks.push({ kind: "heading", level: heading[1]!.length, runs: runsOf(headingText(heading[2]!)) });
			continue;
		}
		if (RULE.test(line)) {
			close();
			blocks.push({ kind: "rule" });
			continue;
		}
		if (QUOTE.test(line) && depth < DEPTH_MAX) {
			close();
			const inner: Line[] = [];
			for (; at < lines.length && QUOTE.test(lines[at]!.text); at += 1)
				inner.push({ text: lines[at]!.text.replace(QUOTE, ""), at: lines[at]!.at });
			at -= 1;
			blocks.push({ kind: "quote", blocks: blocksOf(inner, depth + 1) });
			continue;
		}
		const item = ITEM.exec(line);
		if (item !== null && depth < DEPTH_MAX) {
			close();
			const list = listAt(lines, at, depth);
			blocks.push(list.block);
			at = list.end - 1;
			continue;
		}
		if (line.trim() === "") close();
		else open.push(line.trim());
	}
	close();
	return blocks;
}

/** Whether `line` closes the code that `fence` opened: the same mark, at least as often. */
function isFenceEnd(line: string, fence: string): boolean {
	const mark = /^ {0,3}(`+|~+)$/.exec(line.trimEnd())?.[1];
	return mark !== undefined && mark[0] === fence[0] && mark.length >= fence.length;
}

/** The text of a heading without the marks at its end, which stand after a space (`# C#` keeps its own). */
function headingText(rest: string): string {
	const text = rest.trim();
	let end = text.length;
	while (text[end - 1] === "#") end -= 1;
	return end === 0 || /\s/.test(text[end - 1]!) ? text.slice(0, end).trimEnd() : text;
}

/** How wide a space at the start of a line is: a tab counts as four. Code keeps its tabs, so they stay in the line. */
const widthOf = (space: string) => space.replace(/\t/g, "    ").length;

const indentOf = (line: string) => widthOf(line.slice(0, line.length - line.trimStart().length));

/** `line` without the first `width` of its indent. What is left of a tab stays as spaces. */
function outdented(line: string, width: number): string {
	let end = 0;
	let taken = 0;
	for (; taken < width && /\s/.test(line[end] ?? ""); end += 1) taken += widthOf(line[end]!);
	return " ".repeat(Math.max(0, taken - width)) + line.slice(end);
}

/** The list that starts at line `start`, and the line after it. What is indented below an item belongs to it. */
function listAt(lines: readonly Line[], start: number, depth: number): { readonly block: Block; readonly end: number } {
	const first = ITEM.exec(lines[start]!.text)!;
	const indent = widthOf(first[1]!);
	const ordered = /\d/.test(first[2]!);
	const items: Line[][] = [];
	let at = start;
	for (; at < lines.length; at += 1) {
		const { text: line, at: place } = lines[at]!;
		const item = ITEM.exec(line);
		if (item !== null && widthOf(item[1]!) <= indent + 1) {
			if (/\d/.test(item[2]!) !== ordered || widthOf(item[1]!) < indent) break;
			items.push([{ text: item[3]!, at: place }]);
			continue;
		}
		if (line.trim() === "") {
			// Code in an item can have several empty lines: the next line with text says whether they belong to the item. They
			// are taken all at once, so that each is looked at one time.
			let next = at + 1;
			while (lines[next]?.text.trim() === "") next += 1;
			const text = lines[next]?.text ?? "";
			if (indentOf(text) <= indent && !ITEM.test(text)) break;
			for (const empty of lines.slice(at, next)) items.at(-1)!.push({ text: "", at: empty.at });
			at = next - 1;
		} else if (indentOf(line) > indent) items.at(-1)!.push({ text: outdented(line, indent + 2), at: place });
		else break;
	}
	const block = { kind: "list", ordered, items: items.map((item) => blocksOf(item, depth + 1)) } as const;
	return { block, end: at };
}

/** Where a mark in a line can begin. */
const MARK = /[`[<*_~\\]|!\[|https?:\/\//g;

/** What ends an address that stands without marks, and what is no part of one at its end. */
const BARE_END = /[\s<>()]/g;
const NO_BARE_END = ".,;:!?'\"]";

// The ends of the marks. A mark ends after a sign that is no space.
const STRONG = /(?<=\S)\*\*/g;
const STRONG_LINE = /(?<=\S)__(?!\w)/g;
const STRIKE = /(?<=\S)~~/g;
const STAR = /\*/g;
const LINE = /_/g;
const NAME_END = /[\]\n]/g;
const ANGLE_TO_END = /[>\n]/g;
const TO_END = /[)\s]/g;
const ANGLE_END = /[>\s]/g;

/** The runs of `text`. No mark has another one inside but a link: enough for issues, and safe for any text. */
function runsOf(text: string): readonly Run[] {
	const runs: Run[] = [];
	const add = (run: Run) => {
		if (run.text !== "") runs.push(run);
	};
	const marks = new Marks(text);
	let from = 0;
	MARK.lastIndex = 0;
	for (let match = MARK.exec(text); match !== null; match = MARK.exec(text)) {
		const { index } = match;
		const found = marks.at(index);
		if (typeof found === "number") {
			MARK.lastIndex = found;
			continue;
		}
		add({ text: text.slice(from, found.start) });
		add(found.run);
		from = found.end;
		MARK.lastIndex = from;
	}
	add({ text: text.slice(from) });
	return runs;
}

/** A mark with its run, from `start` to `end`. */
type Mark = { readonly run: Run; readonly start: number; readonly end: number };

/**
 * Reads the marks of a text from its start to its end. A text of openers without an end (`**a **a **a`) makes a plain
 * search go to the end for each of them. So each search keeps what it found: the next opener asks from a later place,
 * and the answer is the same until that place is behind it. All searches together read the text a few times.
 */
class Marks {
	readonly #text: string;
	readonly #next = new Map<RegExp, { readonly from: number; readonly at: number }>();
	readonly #tails = new Map<number, number | undefined>();
	/** The places of the runs of backticks by their length, and how many of them are behind. */
	#ticks: Map<number, { readonly at: number[]; behind: number }> | undefined;

	constructor(text: string) {
		this.#text = text;
	}

	/** The mark at `at`, or the place from which to look on when there is none. */
	at(at: number): Mark | number {
		const text = this.#text;
		switch (text[at]) {
			case "`":
				return this.#code(at);
			case "[":
			case "!":
				return this.#link(at) ?? at + 1;
			case "<":
				return this.#angle(at) ?? at + 1;
			case "h":
				return this.#bare(at) ?? at + 1;
			case "~":
				return this.#pair(at, "~~", STRIKE, (run) => ({ text: run, strike: true })) ?? at + 1;
			case "*":
				return (
					this.#pair(at, "**", STRONG, (run) => ({ text: run, strong: true })) ??
					this.#pair(at, "*", STAR, (run) => ({ text: run, em: true })) ??
					at + 1
				);
			case "_":
				// Inside a word it is a part of a name.
				if (/\w/.test(text[at - 1] ?? "")) return at + 1;
				return (
					this.#pair(at, "__", STRONG_LINE, (run) => ({ text: run, strong: true })) ??
					this.#pair(at, "_", LINE, (run) => ({ text: run, em: true })) ??
					at + 1
				);
			default:
				if (!/[\\`*_{}[\]()#+.!~>-]/.test(text[at + 1] ?? "")) return at + 1;
				return { run: { text: text[at + 1]! }, start: at, end: at + 2 };
		}
	}

	/** The first place at or after `from` where `pattern` fits; the length of the text when there is none. */
	#find(pattern: RegExp, from: number): number {
		const known = this.#next.get(pattern);
		if (known !== undefined && known.from <= from && from <= known.at) return known.at;
		pattern.lastIndex = from;
		const at = pattern.exec(this.#text)?.index ?? this.#text.length;
		this.#next.set(pattern, { from, at });
		return at;
	}

	/** What stands between two times `mark`, with no space at its ends. `close` finds the second one. */
	#pair(at: number, mark: string, close: RegExp, run: (text: string) => Run): Mark | undefined {
		const text = this.#text;
		const start = at + mark.length;
		if (!text.startsWith(mark, at) || !/\S/.test(text[start] ?? " ")) return undefined;
		const end = this.#find(close, start + 1);
		if (end === text.length || !/\S/.test(text[end - 1]!)) return undefined;
		if (mark === "_" && /\w/.test(text[end + 1] ?? "")) return undefined;
		return { run: run(text.slice(start, end)), start: at, end: end + mark.length };
	}

	/** Code between two runs of as many backticks. When only a shorter run follows, the first ones stay text. */
	#code(at: number): Mark | number {
		const text = this.#text;
		this.#ticks ??= ticksOf(text);
		let end = at;
		while (text[end] === "`") end += 1;
		for (let length = end - at; length > 0; length -= 1) {
			const ticks = this.#ticks.get(length);
			if (ticks === undefined) continue;
			while (ticks.behind < ticks.at.length && ticks.at[ticks.behind]! < end) ticks.behind += 1;
			const close = ticks.at[ticks.behind];
			if (close === undefined) continue;
			const code = text.slice(end, close);
			return { run: { text: code.trim() || code, code: true }, start: end - length, end: close + length };
		}
		return end;
	}

	/** `[name](address "title")`, also with a `!` before it: an image stays as a link. */
	#link(at: number): Mark | undefined {
		const text = this.#text;
		const open = text[at] === "!" ? at + 2 : at + 1;
		const close = this.#find(NAME_END, open);
		if (!text.startsWith("](", close)) return undefined;
		const to = close + 2;
		const angle = text[to] === "<" ? this.#find(ANGLE_TO_END, to + 1) : -1;
		const ends = [text[angle] === ">" ? angle + 1 : to, this.#find(TO_END, to)];
		for (const until of ends) {
			const end = until === to ? undefined : this.#tail(until);
			if (end === undefined) continue;
			const name = text.slice(open, close);
			const href = text.slice(to, until).replace(/^<|>$/g, "");
			// Only an address of the web: a relative one leads nowhere in Jira.
			const run = /^(?:https?:\/\/|mailto:)/i.test(href) ? { text: name || href, href } : { text: name || href };
			return { run, start: at, end };
		}
		return undefined;
	}

	/** Where a link ends whose address ends at `at`: a title can stand before the bracket. */
	#tail(at: number): number | undefined {
		// Many openers can share one address, with a long title behind it.
		if (!this.#tails.has(at)) this.#tails.set(at, tailOf(this.#text, at));
		return this.#tails.get(at);
	}

	/** `<https://…>` */
	#angle(at: number): Mark | undefined {
		const text = this.#text;
		const scheme = schemeAt(text, at + 1);
		if (scheme === 0) return undefined;
		const end = this.#find(ANGLE_END, at + 1 + scheme);
		if (text[end] !== ">" || end === at + 1 + scheme) return undefined;
		const href = text.slice(at + 1, end);
		return { run: { text: href, href }, start: at, end: end + 1 };
	}

	/** `https://…` without marks, and without the signs of the sentence behind it. */
	#bare(at: number): Mark | undefined {
		const text = this.#text;
		const start = at + schemeAt(text, at);
		let end = this.#find(BARE_END, start);
		while (end > start && NO_BARE_END.includes(text[end - 1]!)) end -= 1;
		if (end - start < 2) return undefined;
		const href = text.slice(at, end);
		return { run: { text: href, href }, start: at, end };
	}
}

/** The length of `http://` or `https://` at `at`, 0 when neither is there. */
const schemeAt = (text: string, at: number) =>
	["http://", "https://"].find((scheme) => text.startsWith(scheme, at))?.length ?? 0;

function ticksOf(text: string): Map<number, { readonly at: number[]; behind: number }> {
	const ticks = new Map<number, { readonly at: number[]; behind: number }>();
	for (const { 0: run, index } of text.matchAll(/`+/g)) {
		const same = ticks.get(run.length) ?? { at: [], behind: 0 };
		same.at.push(index);
		ticks.set(run.length, same);
	}
	return ticks;
}

function tailOf(text: string, at: number): number | undefined {
	if (text[at] === ")") return at + 1;
	let quote = at;
	while (/\s/.test(text[quote] ?? "")) quote += 1;
	if (quote === at || text[quote] !== '"') return undefined;
	const end = text.indexOf('"', quote + 1);
	return end !== -1 && text[end + 1] === ")" ? end + 2 : undefined;
}

const codeOf = (lines: readonly Line[]) => lines.map(({ text }) => text).join("\n");

function adfBlock(block: Block): unknown {
	switch (block.kind) {
		case "heading":
			return { type: "heading", attrs: { level: block.level }, content: adfRuns(block.runs) };
		case "paragraph":
			return { type: "paragraph", content: adfRuns(block.runs) };
		case "code":
			return {
				type: "codeBlock",
				attrs: block.language === "" ? {} : { language: block.language },
				content: codeOf(block.lines) === "" ? [] : [{ type: "text", text: codeOf(block.lines) }],
			};
		case "quote":
			// A quote holds paragraphs, lists and code only.
			return { type: "blockquote", content: adfInner(block.blocks) };
		case "list":
			return {
				type: block.ordered ? "orderedList" : "bulletList",
				content: block.items.map((item) => ({ type: "listItem", content: adfInner(item) })),
			};
		case "rule":
			return { type: "rule" };
	}
}

/** The blocks inside a quote or an item, which starts with a paragraph and has no heading, quote or rule in it. */
function adfInner(blocks: readonly Block[]): readonly unknown[] {
	const inner = blocks.flatMap((block): readonly unknown[] => {
		switch (block.kind) {
			case "heading":
				return [adfBlock({ kind: "paragraph", runs: block.runs.map((run) => ({ ...run, strong: true })) })];
			case "quote":
				return adfInner(block.blocks);
			case "rule":
				return [];
			default:
				return [adfBlock(block)];
		}
	});
	return blocks[0]?.kind === "paragraph" || blocks[0]?.kind === "heading"
		? inner
		: [{ type: "paragraph", content: [] }, ...inner];
}

function adfRuns(runs: readonly Run[]): readonly unknown[] {
	return runs.flatMap(({ text, code, strong, em, strike, href }) => {
		const marks = [
			...(href === undefined ? [] : [{ type: "link", attrs: { href } }]),
			// Code goes with a link only.
			...(code ? [{ type: "code" }] : []),
			...(strong && !code ? [{ type: "strong" }] : []),
			...(em ? [{ type: "em" }] : []),
			...(strike ? [{ type: "strike" }] : []),
		];
		return text
			.split("\n")
			.flatMap((line, at) => [
				...(at === 0 ? [] : [{ type: "hardBreak" }]),
				...(line === "" ? [] : [{ type: "text", text: line, ...(marks.length === 0 ? {} : { marks }) }]),
			]);
	});
}

/** `marks` are those of the lists around a list (`*#`). */
function wikiBlock(block: Block, marks: string): string {
	switch (block.kind) {
		case "heading":
			return `h${block.level}. ${wikiRuns(block.runs)}`;
		case "paragraph":
			return wikiRuns(block.runs);
		case "code":
			return `{code${block.language === "" ? "" : `:${block.language}`}}\n${codeOf(block.lines).replaceAll("{code}", "{ code}")}\n{code}`;
		case "quote":
			return `{quote}\n${block.blocks.map((inner) => wikiBlock(inner, "")).join("\n\n")}\n{quote}`;
		case "list": {
			const mark = `${marks}${block.ordered ? "#" : "*"}`;
			return block.items
				.map((item) => {
					const [first, ...rest] = item;
					const head = first === undefined || first.kind === "list" ? "" : wikiBlock(first, "");
					const below = first?.kind === "list" ? item : rest;
					return [`${mark} ${head}`, ...below.map((inner) => wikiBlock(inner, mark))].join("\n");
				})
				.join("\n");
		}
		case "rule":
			return "----";
	}
}

function wikiRuns(runs: readonly Run[]): string {
	return runs
		.map(({ text, code, strong, em, strike, href }) => {
			const plain = wikiText(text);
			if (href !== undefined) return wikiLink(plain, href);
			if (code) return `{{${plain}}}`;
			if (strong) return `*${plain}*`;
			if (em) return `_${plain}_`;
			return strike ? `-${plain}-` : plain;
		})
		.join("");
}

/** `text` with a `\` before each sign that wiki text would read as a mark. */
const wikiText = (text: string) => text.replace(/[\\{}[\]*_|^~!]/g, "\\$&").replace(/^([#-])(?=\s)/gm, "\\$1");

/**
 * A link with `name`, which is wiki text already. The signs that would end the address, or begin a mention or a macro, go
 * in as `%` and their number. The name of a host can't have them so: then the address stays text.
 */
function wikiLink(name: string, href: string): string {
	const host = URL.parse(href)?.host;
	if (host === undefined || /[[\]]/.test(host)) return name === wikiText(href) ? name : `${name} (${wikiText(href)})`;
	const address = href.replace(/[\\{}[\]|^~!\s]/g, (sign) => `%${sign.charCodeAt(0).toString(16).toUpperCase()}`);
	return `[${name}|${address}]`;
}
