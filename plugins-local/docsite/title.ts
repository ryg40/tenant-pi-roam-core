// The title of a document: its first heading. The text is not trusted, and the server reads it for every document of a
// list: so each pattern here takes a time that grows only with the length of the text, also without a match.

/** The first heading in the first `text` of a document, as plain text; `undefined`: there is none. */
export function headingIn(text: string, format: "markdown" | "html"): string | undefined {
	const found = format === "html" ? inHtml(text) : inMarkdown(text);
	return found === undefined ? undefined : plain(found) || undefined;
}

/** `text` without the block of facts that can stand at the start of a Markdown document. */
export function withoutFrontMatter(text: string): string {
	return text.replace(/^\uFEFF?---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, "");
}

/** A heading as HTML; the limit keeps a text of many open ones from costing much. */
const TAGGED = /<h([1-6])\b[^<>]*>([\s\S]{0,1000}?)<\/h\1>/i;

function inHtml(text: string): string | undefined {
	const body = text.replace(/<(style|script)\b[\s\S]*?(?:<\/\1>|$)/gi, "");
	return TAGGED.exec(body)?.[2] ?? /<title\b[^<>]*>([\s\S]{0,1000}?)<\/title>/i.exec(body)?.[1];
}

function inMarkdown(text: string): string | undefined {
	// One kind of line end first: `^` and `$` below know five, and `\n` is one.
	const prose = withoutFrontMatter(text.replace(/\r\n?|[\u2028\u2029]/g, "\n"))
		// A `#` in code is no heading.
		.replace(/^ {0,3}(`{3,}(?!`)|~{3,}(?!~))[^\n]*\n(?:[\s\S]*?\n {0,3}\1[^\n]*$|[\s\S]*)/gm, "");
	const hashed = /^ {0,3}#{1,6}[ \t]+(\S.*)$/m.exec(prose);
	// No heading: a list or a quote above any line, a table or HTML above dashes.
	const underlined = /^(?!(?:[-*+]|\d+[.)])[ \t]|>|[|<].*\n-)(\S.*)\n(?:=+|-+)[ \t]*$/m.exec(prose);
	const tagged = TAGGED.exec(prose);
	const [first] = [
		{ at: hashed?.index, text: hashed?.[1]?.trimEnd().replace(/\s#+$/, "") },
		{ at: underlined?.index, text: underlined?.[1] },
		{ at: tagged?.index, text: tagged?.[2] },
	]
		.filter(({ at }) => at !== undefined)
		.sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
	return first?.text;
}

const ENTITIES: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** How much of a heading is read. */
const HEADING_MAX = 1000;

/** `heading` without its marks: a list shows it as text. */
function plain(heading: string): string {
	return (
		heading
			.slice(0, HEADING_MAX)
			.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
			.replace(/<\/?[a-z][^>]*>/gi, "")
			.replace(/[`*]/g, "")
			// The dash and the sign that name two parts are common in headings; other names stay as they are written.
			.replace(/&(?:#(\d{1,7})|(amp|lt|gt|quot|apos|nbsp|mdash|ndash|middot));/g, (_whole, code, name) =>
				code === undefined
					? (ENTITIES[name] ?? { mdash: "—", ndash: "–", middot: "·" }[name as "mdash" | "ndash" | "middot"])
					: codePoint(Number(code)),
			)
			.replace(/\s+/g, " ")
			.trim()
			.slice(0, 300)
			.toWellFormed()
	);
}

function codePoint(code: number): string {
	return code <= 0x10ffff ? String.fromCodePoint(code) : "";
}
