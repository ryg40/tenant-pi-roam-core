// The check of the prompt "Rewrite": what the new text of the model lost of the old one.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { wikiWords } from "../description.ts";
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
