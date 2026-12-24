// The note that hc puts around a text of `hc send` from another terminal: `<hc from="...">the text</hc>`.
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.
//
// Parts adapted from flockbook (https://github.com/minchenlee/flockbook, commit d59799e):
//   xplat/herdr-core/src/conversation/mod.rs
//
// MIT License. Copyright (c) 2026 Minchen Lee
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
// rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
// persons to whom the Software is furnished to do so, subject to the following conditions:
// The above copyright notice and this permission notice shall be included in all copies or substantial portions of the
// Software.
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
// WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
// COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
// OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

const NOTE = /^<hc((?:\s+[\w-]+="[^"]*")*)\s*>([\s\S]*)$/;
const NOTE_TAG = /<\/hc\s*>|<hc(?:\s[^>]*)?>/g;
const PASTED = /^<pasted_content(?:\s+id="([^"]*)")?>/;
const PASTED_TAG = /<(\/?)pasted_content(?:\s+id="([^"]*)")?>/g;

/** The sender that a text starts with, or `null`. The note need not be whole. */
export function hcSenderOf(text) {
	return /^\s*<hc\s+from="([^"]+)"[^>]*>/.exec(text)?.[1] ?? null;
}

/** The sender and the text of a prompt that is one whole note, or `null`. */
export function hcNoteOf(prompt) {
	const [, attributes = "", rest = ""] = NOTE.exec(unpasted(prompt)) ?? [];
	const from = /\sfrom="([^"]+)"/.exec(attributes)?.[1];
	if (from === undefined || from.trim() === "") return null;
	let depth = 1;
	// Behind the last `>` no tag can end.
	for (const tag of rest.slice(0, rest.lastIndexOf(">") + 1).matchAll(NOTE_TAG)) {
		if (tag[0].startsWith("</")) depth -= 1;
		else if (!tag[0].endsWith("/>")) depth += 1;
		if (depth > 0) continue;
		if (rest.slice(tag.index + tag[0].length).trim() !== "") return null;
		return { from, text: withoutOuterLineEnds(rest.slice(0, tag.index)) };
	}
	return null;
}

/** `text` without the line ends at its start and its end. */
function withoutOuterLineEnds(text) {
	let start = 0;
	for (;;) {
		if (text[start] === "\n") start += 1;
		else if (text.startsWith("\r\n", start)) start += 2;
		else break;
	}
	let end = text.length;
	while (end > start && text[end - 1] === "\n") end -= end - 1 > start && text[end - 2] === "\r" ? 2 : 1;
	return text.slice(start, end);
}

/** The text in an envelope of pasted text, when the prompt is one whole envelope; else the prompt. */
function unpasted(prompt) {
	const text = prompt.trim();
	const open = PASTED.exec(text);
	if (open === null) return text;
	const [{ length }, id] = open;
	const rest = text.slice(length);
	const close = pastedEnd(rest, id);
	return close !== null && rest.slice(close.end).trim() === "" ? rest.slice(0, close.start).trim() : text;
}

function pastedEnd(rest, id) {
	const exact = `</pasted_content id="${id}">`;
	const at = id === undefined ? -1 : rest.indexOf(exact);
	if (at >= 0) return { start: at, end: at + exact.length };
	let depth = 1;
	for (const tag of rest.matchAll(PASTED_TAG)) {
		if (tag[1] === "/" && depth === 1 && tag[2] !== undefined && tag[2] !== id) return null;
		depth += tag[1] === "/" ? -1 : 1;
		if (depth === 0) return { start: tag.index, end: tag.index + tag[0].length };
	}
	return null;
}
