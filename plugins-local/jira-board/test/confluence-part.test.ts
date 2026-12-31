// Our text in a page of Confluence: what people wrote behind it stays as it is, and a text too long to compare is noticed.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readAdf } from "../adf.ts";
import { hasForeignParts, joined, partsOf } from "../confluence-part.ts";
import { adfOfDocument } from "../markdown.ts";

const NEW = adfOfDocument('New "text".\n\n- One');
const NEW_BLOCKS = JSON.stringify(NEW.content).slice(1, -1);

describe("a new text in the place of ours", () => {
	// JSON that JSON.stringify would print in another way: a long number, 1.0, escapes, spaces, a bracket in a word.
	const before = '{ "version" : 1.0, "note":"content", "type":"doc","content": [';
	const ours = String.raw`{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"]}} \" {"}]} , {"type":"rule"}`;
	const title = String.raw`{"attrs":{"level":1.0,"localId":"\u0061"},"type":"heading","content":[{"type":"text","text":"Caf\u00e9 \/ \\"}]}`;
	const people = `${title} ,{"type":"table","attrs":{"width":760.0,"id":12345678901234567890},"content":[]}] , "more":{"content":[1e2]}}`;

	it("leaves all from the first heading 1 on as it is, character for character", () => {
		const parts = partsOf(`${before}${ours},\n${people}`);
		assert.deepEqual(parts, { before, ours, rest: people });
		assert.equal(joined(parts, NEW), `${before}${NEW_BLOCKS},${people}`);
	});

	it("stands before a heading 1 at the start of the page", () => {
		const parts = partsOf(`${before} ${people}`);
		assert.deepEqual(parts, { before, ours: "", rest: people });
		assert.equal(joined(parts, NEW), `${before}${NEW_BLOCKS},${people}`);
	});

	it("takes the whole page when it has no heading 1, or no block at all", () => {
		const rest = '],"version":1}';
		for (const old of [ours, ""]) {
			const parts = partsOf(`${before}${old}${rest}`);
			assert.deepEqual(parts, { before, ours: old, rest });
			assert.equal(joined(parts, NEW), `${before}${NEW_BLOCKS}${rest}`);
		}
	});
});

describe("our text with a part that Pi Roam never writes", () => {
	it("is noticed, but not for an attribute", () => {
		const marked = (mark: object) =>
			JSON.stringify({ type: "paragraph", content: [{ type: "text", text: "a", marks: [mark] }] });
		assert.equal(
			hasForeignParts(NEW_BLOCKS.replace('"type":"paragraph"', '"type":"paragraph","attrs":{"localId":"1"}')),
			false,
		);
		assert.equal(hasForeignParts(marked({ type: "link", attrs: { href: "https://example.com" } })), false);
		for (const foreign of [
			marked({ type: "annotation", attrs: { annotationType: "inlineComment", id: "1" } }),
			marked({ type: "textColor", attrs: { color: "#ff0000" } }),
			marked({ type: "link", attrs: { href: "mailto:ada@example.com" } }),
			'{"type":"mediaSingle","content":[{"type":"media"}]}',
			// It does not end our text, so what a person wrote behind the table would go.
			'{"type":"table","content":[{"type":"tableRow","content":[{"type":"tableCell","content":[{"type":"heading","attrs":{"level":1}}]}]}]}',
			`${NEW_BLOCKS},{"type":"extension"}`,
		])
			assert.equal(hasForeignParts(foreign), true, foreign);
	});
});

describe("a text over the limit of the comparison", () => {
	it("is known as cut, the text of a page and a new one", () => {
		assert.equal(readAdf(NEW).isCut, false);
		// Too many blocks.
		assert.equal(readAdf(adfOfDocument("---\n".repeat(2_001))).isCut, true);
		// One block with too many parts.
		const breaks = Array.from({ length: 20_000 }, () => '{"type":"hardBreak"}').join(",");
		const { ours } = partsOf(`{"type":"doc","content":[{"type":"paragraph","content":[${breaks}]}]}`);
		assert.equal(readAdf({ type: "doc", content: JSON.parse(`[${ours}]`) }).isCut, true);
	});
});
