// The check of the prompt "Rewrite": what the new text of the model lost of the old one.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cloudWords, wikiWords } from "../description.ts";
import { lostFacts, lostOf } from "../facts.ts";
import { draftIn, rewriteMessage } from "../rewrite.ts";

const OLD =
	"The PDF has at most 200 KB since 1 March 2026.\n\nAsk in TIDE-14, see https://wiki.example.com/pdf. Try 3 times. Keep it at -10 degrees.";

describe("the message to the model", () => {
	it("has no password out of marks, a list or a table that stays", () => {
		const access =
			"Password\n\n*“mia Acorn5”*\n\nPasswords:\n\n# Maple4Reed\n# must be long\n# Birch6Reed\n\n||User||Password||\n|ada|horse Battery7|\n|leo|Cedar\\|Tulip|" +
			"\n\n||Site|Password|\n|Live|Willow|\n\n||Live|Password|Clover|\n\n|Mail\\|Password|Poplar|" +
			"\n\n||Environment|Production|\n||User||Password||\n|eve|Rowan|\n\n||Path||Password||\n|C:\\temp\\|Aspen|";
		const words = wikiWords("Sign in again", access);
		const message = rewriteMessage(words, "Bug", "");
		assert(message.includes("ada") && message.includes("must be long"));
		assert.equal(
			/mia|Acorn5|Maple4Reed|Birch6Reed|horse|Battery7|Cedar|Tulip|Willow|Clover|Poplar|Rowan|Aspen/.test(message),
			false,
		);
	});

	it("has no password in a column that merged cells or a double sign shift", () => {
		const cell = (text: string, attrs = {}) => ({
			...{ type: "tableCell", attrs },
			content: [{ type: "paragraph", content: [{ type: "text", text }] }],
		});
		const rows = [
			[cell("Site"), cell("User"), cell("Password")],
			[cell("Live", { rowspan: 2 }), cell("ada"), cell("Maple")],
			[cell("leo"), cell("Cedar")],
			[cell("eve", { colspan: 2 }), cell("Birch")],
		].map((content) => ({ type: "tableRow", content }));
		const merged = { type: "doc", version: 1, content: [{ type: "table", content: rows }] };
		const tables =
			"||User||Password||\n|mia||Willow|\n\n||Test||Password||Poplar||\n\n||Login||Password||Host||\n|tom|Rowan|db1|";
		const text = cloudWords("Sign in again", merged).staysText + wikiWords("Sign in again", tables).staysText;
		assert.doesNotMatch(text, /Maple|Cedar|Birch|Willow|Poplar|Rowan/);
		// Heads and the words around stay.
		for (const word of ["Site", "Live", "ada", "leo", "eve", "mia", "Test", "Login", "Host", "tom", "db1"])
			assert(text.includes(word), word);
	});
});

describe("a new text of the model", () => {
	it("comes with each number, date, address and key that it lost and does not name", () => {
		const said = {
			title: "Send a small PDF",
			text: "The PDF is small since 1 May 2026. It has at most 20 KB. Keep it at 10 degrees.",
			missing: [],
			left_out: [{ words: "Try 3 times.", why: "It is no part of the task." }],
			note: "",
		};
		const read = draftIn(JSON.stringify(said), wikiWords("Send a PDF", OLD));
		assert(read.kind === "fits");
		assert.deepEqual(
			new Set(lostOf(read.value, read.value.now)),
			new Set(["https://wiki.example.com/pdf", "TIDE-14", "1 March 2026", "200", "-10"]),
		);
		assert.deepEqual(lostFacts("1. März 2026\n1. Mark the form", "2. März 2026\nMark the form"), ["1. März 2026"]);
	});

	it("does not count with the name of a hidden part that the old one does not have", () => {
		const said = { title: "Ask HIDDEN_1", text: "Ask HIDDEN_2.", missing: [], left_out: [], note: "" };
		const words = wikiWords("Ask ada@example.com", "They know it.");
		assert.equal(draftIn(JSON.stringify(said), words).kind, "unfit");
	});
});
