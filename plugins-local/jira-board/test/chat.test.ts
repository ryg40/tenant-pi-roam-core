// What stands between a question of the chat, the model and the page: the block of the tools, the check of an answer, and
// how far its changes are.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { sightOf } from "../board-table.ts";
import { answerTo } from "../chat.ts";
import { agentIn } from "../chat-session.ts";
import { progressOf, stepsOf } from "../chat-steps.ts";
import { DemoJira } from "../demo.ts";
import { Failure } from "../failure.ts";
import type { ChangeState, Part } from "../own-chat.ts";

const VIEW = { query: "", people: [], epics: [], types: [], lanes: "none" as const, only: [], hidden: [] };

/** Asks an agent that says `answers`, one after the other. */
async function asked({ isGuarded = true, answers }: { readonly isGuarded?: boolean; readonly answers: object[] }) {
	const { board } = await new DemoJira().board("1");
	const sent: string[] = [];
	const question = {
		...{
			text: "Move the bug to Done",
			view: VIEW,
			open: null,
			before: undefined,
			now: Date.now(),
			today: "2026-12-30",
		},
		sight: sightOf(board, board.tickets),
		textsOf: async () => ({}),
	};
	const { state } = await answerTo(question, {
		guarded: async () => isGuarded,
		say: async (text) => {
			sent.push(text);
			return JSON.stringify(answers[sent.length - 1]);
		},
	});
	return { state, sent };
}

const text = { component: "Text", text: "Two tickets go to Done." };
const moveOf = (key: string) => ({ component: "Move", key, column: "Done" });

describe("a question of the chat", () => {
	it("does not go to the model while the tools of its session are not blocked", async () => {
		const { state, sent } = await asked({ isGuarded: false, answers: [{ components: [text] }] });
		assert.deepEqual(sent, []);
		assert.deepEqual(state, { kind: "failed", why: "unguarded" });
	});

	it("gets no part of an answer with a key that the board does not have", async () => {
		const wrong = { components: [text, moveOf("TIDE-11"), moveOf("TIDE-999")] };
		const { state, sent } = await asked({ answers: [wrong, wrong] });
		assert.equal(sent.length, 2);
		assert.deepEqual(state, { kind: "failed", why: "unfit" });
	});

	it("stays here when a project loses its tick while the session is still read", async () => {
		let isTicked = true;
		const control = {
			answer: async () => {
				isTicked = false;
				return { state: "idle", answers: [] };
			},
			send: async () => assert.fail("the message went"),
		};
		const ctx = { get: async () => control } as unknown as Parameters<typeof agentIn>[1];
		const agent = agentIn(ids.workspace("chat"), ctx, () => {
			if (!isTicked) throw new Failure("not-ticked");
		});
		await assert.rejects(agent.say("The board"), Failure);
	});
});

describe("a ticket with a new title and a comment", () => {
	it("is not known only until the title is in Jira, and is not done whole when the comment is skipped", async () => {
		const { board } = await new DemoJira().board("1");
		const key = "TIDE-13";
		const was = board.tickets.find((ticket) => ticket.key === key)?.summary ?? "";
		const both = { kind: "change", was: "", now: "", state: "open", revision: 0 } as const;
		const parts: Part[] = [
			{ ...both, change: { kind: "edit", key, edit: { kind: "summary", was, now: "New" } } },
			{ ...both, change: { kind: "comment", key, text: "Hello" } },
		];
		const taken = {
			...board,
			tickets: board.tickets.map((one) => (one.key === key ? { ...one, summary: "New" } : one)),
		};
		const progress = (now: typeof board, ...states: ChangeState[]) =>
			progressOf(stepsOf(parts), now, (at) => states[at] ?? "open");
		// The answer to the title was lost, and the comment never went.
		assert.deepEqual(progress(board, "sent", "open"), ["unknown"]);
		assert.deepEqual(progress(taken, "sent", "open"), ["now"]);
		assert.deepEqual(progress(taken, "sent", "skipped"), ["part"]);
	});
});
