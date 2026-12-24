// Herdr's status rule: the groups, a turn against the seen label, and an agent without that label.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { groupOf, seenAfter, seenTurn } from "../status.ts";

const FACTS = { turn: 3, seen: 3, ownSeen: true, nested: false };

describe("groupOf", () => {
	it("takes blocked and error as needs you, and working as working, whatever was seen", () => {
		assert.equal(groupOf({ ...FACTS, word: "blocked" }), "needs-you");
		assert.equal(groupOf({ ...FACTS, word: "error", nested: true }), "needs-you");
		assert.equal(groupOf({ ...FACTS, word: "working", seen: 1 }), "working");
	});

	it("tells done from idle by the turn against the seen label", () => {
		assert.equal(groupOf({ ...FACTS, word: "done", turn: 4 }), "done");
		assert.equal(groupOf({ ...FACTS, word: "idle", turn: 4 }), "done");
		assert.equal(groupOf({ ...FACTS, word: "done", ownSeen: false }), "idle", "the label wins over what we saw");
	});

	it("never shows a sub-agent without a pane as done", () => {
		assert.equal(groupOf({ ...FACTS, word: "done", turn: 4, nested: true }), "idle");
	});
});

describe("an agent without a seen label", () => {
	it("is done only after work that was seen going on", () => {
		const first = seenAfter(undefined, "idle");
		assert.equal(groupOf({ ...FACTS, word: "idle", seen: undefined, ownSeen: first }), "idle");
		const working = seenAfter({ word: "idle", ownSeen: first }, "working");
		const ended = seenAfter({ word: "working", ownSeen: working }, "idle");
		assert.equal(groupOf({ ...FACTS, word: "idle", seen: undefined, ownSeen: ended }), "done");
		assert.equal(seenAfter({ word: "idle", ownSeen: ended }, "idle"), false, "still news");
	});

	it("reads a label that is no whole number as missing", () => {
		assert.equal(seenTurn("x"), undefined);
		assert.equal(seenTurn(undefined), undefined);
		assert.equal(seenTurn("12"), 12);
	});
});
