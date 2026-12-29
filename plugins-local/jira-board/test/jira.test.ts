// Tests for RestJira against the local stand-in: column-scoped transitions, no write retry, and secret scrubbing.

import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { Failure } from "../failure.ts";
import { RestJira } from "../jira.ts";
import { startStandInJira } from "./stand-in-jira.ts";

const TEST_KEY = "invented-jira-token-value-9876";
const TEST_EMAIL = "ada.example@example.invalid";
const TEST_PAIR = `${TEST_EMAIL}:${TEST_KEY}`;
const TEST_BASIC = `Basic ${Buffer.from(TEST_PAIR).toString("base64")}`;

process.env.JIRA_BOARD_TEST_KEY = TEST_KEY;

describe("RestJira (cloud stand-in)", () => {
	let server: Awaited<ReturnType<typeof startStandInJira>>;
	let jira: RestJira;

	before(async () => {
		server = await startStandInJira(TEST_BASIC);
		jira = new RestJira(
			{ way: "cloud", address: server.url, email: TEST_EMAIL, key: "$JIRA_BOARD_TEST_KEY" },
			{ project: "DEMO", doneDays: 14 },
		);
	});

	beforeEach(() => {
		server.setMode("normal");
		server.clearAsked();
	});

	after(async () => {
		await server.stop();
	});

	it("moves only to a transition targeting the chosen column and sends nothing when there is no way", async () => {
		const { board } = await jira.board("1", AbortSignal.timeout(10_000));
		server.clearAsked();

		const moved = await jira.move(board, { key: "DEMO-1", column: "3", seen: "1", way: null, beside: null });
		assert.deepEqual(moved, { kind: "done" });
		const transitionPosts = server.asked.filter(
			(req) => req.method === "POST" && req.url.pathname === "/rest/api/3/issue/DEMO-1/transitions",
		);
		assert.equal(transitionPosts.length, 1);
		assert.deepEqual(transitionPosts[0]?.body, { transition: { id: "21" } });

		server.clearAsked();
		const blocked = await jira.move(board, { key: "DEMO-2", column: "4", seen: "1", way: null, beside: null });
		assert.deepEqual(blocked, { kind: "refused", trouble: { why: "no-way", detail: "" } });
		const writeCalls = server.asked.filter((req) => req.method === "POST" || req.method === "PUT");
		assert.equal(writeCalls.length, 0);
	});

	it("asks and sends nothing when two ways lead to the same status", async () => {
		const { board } = await jira.board("1", AbortSignal.timeout(10_000));
		server.clearAsked();
		const asked = await jira.move(board, { key: "DEMO-3", column: "4", seen: "2", way: null, beside: null });
		assert.deepEqual(
			server.asked.filter((req) => req.method !== "GET"),
			[],
		);
		assert(asked.kind === "choose");
		assert.deepEqual(
			asked.ways.map((way) => way.name),
			["Cancel as duplicate", "Complete"],
		);
	});

	it("returns unknown without retrying when a write connection closes before an answer", async () => {
		server.setMode("cut-write");
		const outcome = await jira.comment("DEMO-1", "First line\nSecond line");
		assert.deepEqual(outcome, { kind: "unknown" });
		const posts = server.asked.filter(
			(req) => req.method === "POST" && req.url.pathname === "/rest/api/3/issue/DEMO-1/comment",
		);
		assert.equal(posts.length, 1);
	});

	it("removes the key, email, and Basic pair from refused write outcomes and thrown read Failures", async () => {
		const base64Pair = Buffer.from(TEST_PAIR).toString("base64").replace(/=+$/, "");
		const assertClean = (text: string) => {
			assert.equal(text.includes(TEST_KEY), false, "key leaked");
			assert.equal(text.includes(TEST_EMAIL), false, "email leaked");
			assert.equal(text.includes(TEST_PAIR), false, "pair leaked");
			assert.equal(text.includes(base64Pair), false, "base64 pair leaked");
		};

		server.setMode("repeat-key-400");
		const outcome = await jira.comment("DEMO-1", "Should fail cleanly");
		assert.equal(outcome.kind, "refused");
		if (outcome.kind === "refused") {
			assertClean(outcome.trouble.detail);
		}

		await assert.rejects(
			() => jira.board("1", AbortSignal.timeout(10_000)),
			(error: unknown) => {
				assert.ok(error instanceof Failure);
				assertClean(error.message);
				assertClean(error.detail);
				return true;
			},
		);
	});
});
