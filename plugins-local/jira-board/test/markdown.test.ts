// A document of a repository as the text of a page of Confluence: one example for each rule of the converter.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { textAt } from "../json.ts";
import { adfOfDocument, adfOfMarkdown, documentIn } from "../markdown.ts";

const text = (words: string, ...marks: string[]) => ({
	...{ type: "text", text: words },
	...(marks.length === 0 ? {} : { marks: marks.map((type) => ({ type })) }),
});
const link = (words: string, href: string, ...marks: string[]) => ({
	...text(words),
	marks: [{ type: "link", attrs: { href } }, ...marks.map((type) => ({ type }))],
});
const paragraph = (...content: object[]) => ({ type: "paragraph", content });
const code = (words: string, attrs = {}) => ({ type: "codeBlock", attrs, content: [text(words)] });
const list = (type: string, ...content: object[]) => ({ type, content: [{ type: "listItem", content }] });

/** The blocks of a page with the text `markdown`. */
const blocks = (markdown: string) => adfOfDocument(markdown).content;

describe("the title and the text of a document", () => {
	it("leaves out the front matter, the first heading 1 and each comment, and nothing inside code", () => {
		const kept = "Use `<!-- due -->` and `# x`.\n\n```html\n# no title\n<!-- stays -->\n```\n\n## Next\n\nEnd.";
		const source = `---\nowner: Ada\n---\n<!-- first\n\n# not this -->\n\`\`\`sh\n# nor this\n\`\`\`\n\n# The \`tide\` table\n\n${kept} <!-- last -->\n`;
		const { title, text } = documentIn(source);
		assert.equal(title, "The tide table");
		assert.deepEqual(blocks(text), blocks(`\`\`\`sh\n# nor this\n\`\`\`\n\n${kept}`));
	});

	it("loses no words between two rules, behind a comment without an end, or at a second heading 1", () => {
		const { title, text } = documentIn("---\nWords.\n# One\nMore.\n\n---\n\n# Two\n\n<!-- open");
		assert.equal(title, "One");
		assert.deepEqual(blocks(text), blocks("---\nWords.\n\nMore.\n\n---\n\n# Two\n\n<!-- open"));
	});

	it("keeps the space between two words around a comment", () => {
		assert.deepEqual(blocks(documentIn("One <!-- a -->two <!-- b --> three").text), [
			paragraph(text("One two three")),
		]);
	});

	it("lets no comment out behind a comment with a fence", () => {
		const source = "<!--\n```\n-->\nOne\n\n<!--\n~~~\n-->\nTwo\n<!-- hidden -->";
		assert.deepEqual(blocks(documentIn(source).text), [paragraph(text("One")), paragraph(text("Two"))]);
	});
});

describe("the text of a document as ADF", () => {
	it("breaks a line only behind two spaces or a backslash", () => {
		const broken = { type: "hardBreak" };
		assert.deepEqual(blocks("one\ntwo  \nthree\\\nfour"), [
			paragraph(text("one two"), broken, text("three"), broken, text("four")),
		]);
	});

	it("reads code inside bold text and inside the name of a link", () => {
		assert.deepEqual(blocks("**Run `a_b` now** or [see `c`](https://example.com/d)"), [
			paragraph(
				...[text("Run ", "strong"), text("a_b", "code"), text(" now", "strong"), text(" or ")],
				...[link("see ", "https://example.com/d"), link("c", "https://example.com/d", "code")],
			),
		]);
	});

	it("keeps the first number of a list", () => {
		assert.deepEqual(blocks("4. Four"), [{ ...list("orderedList", paragraph(text("Four"))), attrs: { order: 4 } }]);
	});

	it("keeps the lines of code in a step as they are", () => {
		assert.deepEqual(blocks("1. Run\n\n\t```sh\n\ta &&\n\t    b\n\t```"), [
			list("orderedList", paragraph(text("Run")), code("a &&\n    b", { language: "sh" })),
		]);
	});

	it("keeps each cell of a table", () => {
		const row = (type: string, ...cells: object[][]) => ({
			type: "tableRow",
			content: cells.map((cell) => ({ type, content: [paragraph(...cell)] })),
		});
		assert.deepEqual(blocks("| A | B | C |\n| --- | :-: | --- |\n| `x \\| y` | | c \\| d |\n| last |\n\nEnd."), [
			{
				type: "table",
				content: [
					row("tableHeader", [text("A")], [text("B")], [text("C")]),
					row("tableCell", [text("x | y", "code")], [], [text("c | d")]),
					row("tableCell", [text("last")], [], []),
				],
			},
			paragraph(text("End.")),
		]);
	});

	it("makes code of a table inside a list or a quote", () => {
		const table = "| A | B |\n| --- | --- |\n| 1 | 2 |";
		assert.deepEqual(blocks(`- Item\n\n${table.replace(/^/gm, "  ")}`), [
			list("bulletList", paragraph(text("Item")), code(table)),
		]);
		assert.deepEqual(blocks(`> Words\n>\n${table.replace(/^/gm, "> ")}`), [
			{ type: "blockquote", content: [paragraph(text("Words")), code(table)] },
		]);
	});

	it("shows the address of a mail link, and only the words of a link to a file", () => {
		assert.deepEqual(blocks("[Ask Ada](mailto:ada@example.com), [`set-up`](set-up.md#key)"), [
			paragraph(text("Ask Ada (ada@example.com)"), text(", "), text("set-up", "code")),
		]);
	});

	it("says where a picture of the repository was", () => {
		const says = (markdown: string) => textAt(blocks(markdown), "0", "content", "0", "text");
		// More than its description, which alone would read as words of the document.
		assert.match(says("![The settings](a.png)"), /\w.*The settings/);
		assert.match(says("![](b.png)"), /^(?!.*b\.png).*\w/);
	});

	it("leaves a ticket as it was", () => {
		assert.deepEqual(adfOfMarkdown("| A |\n| --- |\n**`b`**\n\n4. Four"), {
			...{ type: "doc", version: 1 },
			content: [
				paragraph(
					text("| A |"),
					{ type: "hardBreak" },
					text("| --- |"),
					{ type: "hardBreak" },
					text("`b`", "strong"),
				),
				list("orderedList", paragraph(text("Four"))),
			],
		});
	});
});
