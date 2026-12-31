// Tests for RestJira against the local stand-in: tickets in pages, column-scoped transitions, no write retry, and secret scrubbing.

import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { Desk } from "../desk.ts";
import { Failure } from "../failure.ts";
import { formOf, rowsOf } from "../fields.ts";
import { Interactions } from "../interactions.ts";
import { RestJira } from "../jira.ts";
import type { BoardNow } from "../own.ts";
import type { StoredProject } from "../project-store.ts";
import { startStandInJira } from "./stand-in-jira.ts";

const TEST_KEY = "invented-jira-token-value-9876";
const TEST_EMAIL = "ada.example@example.invalid";
const TEST_PAIR = `${TEST_EMAIL}:${TEST_KEY}`;
const TEST_BASIC = `Basic ${Buffer.from(TEST_PAIR).toString("base64")}`;

process.env.JIRA_BOARD_TEST_KEY = TEST_KEY;

/** The cards of the stand-in: its epic, its subtask and the ticket outside the columns are none. */
const CARDS = ["DEMO-1", "DEMO-2", "DEMO-3", "DEMO-4", "DEMO-5"];

/** The project of its boards, as the settings have it after the tick. */
const TICKED: StoredProject = {
	...{ place: "", id: "10000", key: "DEMO", name: "Demo", ticked: true, revision: 1 },
	choices: { cardOff: [], ticketOff: [], ticketOn: [], form: [], values: [], goal: null },
};

describe("RestJira (cloud stand-in)", () => {
	let server: Awaited<ReturnType<typeof startStandInJira>>;
	let jira: RestJira;

	before(async () => {
		server = await startStandInJira(TEST_BASIC);
		jira = new RestJira(
			{ way: "cloud", address: server.url, email: TEST_EMAIL, key: "$JIRA_BOARD_TEST_KEY" },
			{ doneDays: 14 },
			async () => true,
		);
	});

	beforeEach(() => {
		server.setMode("normal");
		server.clearAsked();
	});

	after(async () => {
		await server.stop();
	});

	it("reads a board of several pages whole", async () => {
		const { board, partial } = await jira.board("1", AbortSignal.timeout(10_000));
		assert.deepEqual(
			board.tickets.map((one) => one.key),
			CARDS,
		);
		assert.equal(partial, false);
	});

	it("keeps the last board when a page in the middle fails", async () => {
		const states: BoardNow[] = [];
		const { promise: failed, resolve } = Promise.withResolvers<void>();
		const publish = (now: BoardNow) => {
			states.push(now);
			if (states.length === 1) {
				server.setMode("busy-second-page");
				desk.again();
			} else resolve();
		};
		const desk = new Desk(new Interactions(jira), "1", publish, () => [TICKED]);
		const end = new AbortController();
		const following = desk.follow(withAbortSignal(end.signal, context));
		await failed;
		end.abort();
		await following;
		const [first, last] = states;
		assert(first?.kind === "board" && last?.kind === "board");
		assert.equal(last.trouble?.why, "busy");
		assert.deepEqual(last, { ...first, trouble: last.trouble });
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
		const outcome = await jira.comment("DEMO-1", "First line\nSecond line", "team");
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
		const outcome = await jira.comment("DEMO-1", "Should fail cleanly", "team");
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

describe("a field that an open ticket only shows", () => {
	/** The ids of the fields that the settings switch on. */
	const SWITCHED = [10110, 10111, 10112, 10113, 10114, 10115, 10116, 10117].map((id) => `customfield_${id}`);
	const APPROVERS = "customfield_10112";
	const MARKET = "customfield_10113";
	const plain = (text: string) => ({ text, marks: [], href: "", as: "text" });
	const TABLE = [
		{ kind: "text", depth: 0, spans: [plain("The dock has two servers.")] },
		{
			kind: "table",
			head: true,
			rows: [
				[[plain("Env")], [plain("Host")]],
				[[plain("Test")], [plain("dock-test")]],
			],
		},
	];
	const words = (text: string) => ({ kind: "text", text });
	const limit = { kind: "limit", isOver: false, isPaused: false, end: Date.parse("2026-12-31T12:00:00Z") };
	const CONTEXT = { kind: "long", blocks: TABLE };
	const sprint = (name: string, state: string) => ({ name, state });

	/** Runs `use` with a client of a stand-in. */
	const withJira = async (
		way: "cloud" | "data-center",
		use: (jira: RestJira, server: Awaited<ReturnType<typeof startStandInJira>>) => Promise<void>,
	) => {
		const server = await startStandInJira(way === "cloud" ? TEST_BASIC : `Bearer ${TEST_KEY}`, way);
		const its = { address: server.url, key: "$JIRA_BOARD_TEST_KEY" };
		const settings = way === "cloud" ? { way, ...its, email: TEST_EMAIL } : { way, ...its };
		try {
			await use(new RestJira(settings, { doneDays: 14 }, async () => true), server);
		} finally {
			await server.stop();
		}
	};
	const signal = () => AbortSignal.timeout(10_000);
	const shownIn = async (jira: RestJira, board: string, key: string) => {
		const read = await jira.board(board, signal());
		const { others } = await jira.details(read.board, key, SWITCHED, signal());
		return Object.fromEntries(others.map(({ id, value }) => [id, value]));
	};

	it("has a value by its type, those of Jira itself without a setting", () =>
		withJira("cloud", async (jira, server) => {
			const sprints = [sprint("Sprint 42", "active"), sprint("Sprint 41", "closed"), sprint("Sprint 40", "closed")];
			assert.deepEqual(await shownIn(jira, "1", "DEMO-7"), {
				resolution: words("Done"),
				resolutiondate: { kind: "time", at: Date.parse("2026-12-20T10:29:29.908Z") },
				customfield_10020: { kind: "sprints", sprints },
				customfield_10111: words("Harbour team"),
				customfield_10112: words("Mo Example, Ada Example"),
				customfield_10113: words("Benelux, Nordics"),
				customfield_10114: { kind: "day", day: "2026-12-24" },
				customfield_10115: { kind: "time", at: Date.parse("2026-12-24T09:29:29.908Z") },
				customfield_10116: CONTEXT,
				customfield_10117: words(server.fieldsOf("DEMO-7").customfield_10117),
			});
			assert.deepEqual(await shownIn(jira, "5", "HELP-3"), {
				customfield_10101: words("Get IT help"),
				customfield_10102: { ...limit, seconds: 10_800 },
				customfield_10103: { ...limit, isPaused: true, seconds: 5_400 },
				customfield_10104: { ...limit, isOver: true, seconds: 4_500 },
				customfield_10105: { kind: "limit-done", isKept: true },
				customfield_10106: { kind: "limit-done", isKept: false },
				customfield_10110: words("English"),
			});
		}));

	it("has the sprints of an old Data Center, which are texts, and a table out of wiki text", () =>
		withJira("data-center", async (jira) => {
			const its = await shownIn(jira, "1", "DEMO-7");
			const sprints = [sprint("Dock [2]", "future"), sprint("Dock, part 1", "closed")];
			assert.deepEqual(its.customfield_10020, { kind: "sprints", sprints });
			assert.deepEqual(its.customfield_10116, CONTEXT);
		}));

	it("is left out when nobody knows its form, or its day does not exist, and the others stay", () =>
		withJira("cloud", async (jira) =>
			assert.deepEqual(await shownIn(jira, "1", "DEMO-8"), { customfield_10113: words("Benelux") }),
		));

	it("is offered in the settings also when the account can only read it, and not in a new ticket", () =>
		withJira("cloud", async (jira) => {
			const types = await jira.types("10000", signal());
			const rows = rowsOf(types, await jira.openFields("10000", signal()), TICKED.choices);
			assert.equal(rows.find(({ id }) => id === APPROVERS)?.ticket, false);
			for (const { type } of types) {
				const form = [{ type: type.id, field: APPROVERS, on: true }];
				const its = formOf(types, type.id, { ...TICKED.choices, form }, []);
				assert(its !== undefined && !its.fields.some(({ id }) => id === APPROVERS), type.name);
			}
			// Without a switch: the ticket always shows these, or nobody can.
			for (const name of ["Sprint", "Request Type", "Time to resolution", "Development"])
				assert(!rows.some((one) => one.name === name), name);
		}));

	it("counts as one that the account can only read, whichever type has a closed ticket, but not when all have", () =>
		withJira("cloud", async (jira, server) => {
			const types = await jira.types("10000", signal());
			// The newest ticket of the first type, of the second and of the last one.
			for (const [closed, isReadOnly] of [
				[[], true],
				[["DEMO-9"], true],
				[["DEMO-7", "DEMO-8"], true],
				[["DEMO-7", "DEMO-8", "DEMO-9"], false],
			] as const) {
				server.setClosed(closed);
				const rows = rowsOf(types, await jira.openFields("10000", signal()), TICKED.choices);
				assert.equal(rows.find(({ id }) => id === APPROVERS)?.isReadOnly, isReadOnly, closed.join());
				assert.equal(rows.find(({ id }) => id === MARKET)?.isReadOnly, false, closed.join());
			}
		}));
});

describe("RestJira (data center stand-in)", () => {
	it("reads a board of several pages whole by their places", async () => {
		const server = await startStandInJira(`Bearer ${TEST_KEY}`, "data-center");
		try {
			const jira = new RestJira(
				{ way: "data-center", address: server.url, key: "$JIRA_BOARD_TEST_KEY" },
				{ doneDays: 14 },
				async () => true,
			);
			const { board } = await jira.board("1", AbortSignal.timeout(10_000));
			assert.deepEqual(
				board.tickets.map((one) => one.key),
				CARDS,
			);
			const pages = server.asked.filter((req) => req.url.pathname === "/rest/agile/1.0/board/1/sprint/42/issue");
			assert.deepEqual(pages.map((req) => req.url.searchParams.get("startAt")).sort(), ["0", "3", "6"]);
		} finally {
			await server.stop();
		}
	});
});
