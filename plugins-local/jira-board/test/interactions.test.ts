// What counts as an interaction with Jira: what somebody got to see or changed, not what is read and not what failed.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { Desk } from "../desk.ts";
import { type Interaction, Interactions } from "../interactions.ts";
import { RestJira } from "../jira.ts";
import type { StoredProject } from "../project-store.ts";
import { startStandInJira } from "./stand-in-jira.ts";

process.env.JIRA_BOARD_COUNT_TEST_KEY = "invented-key";

let server: Awaited<ReturnType<typeof startStandInJira>>;
let isTicked: boolean;
let counted: Interaction[];
let interactions: Interactions;
let desk: Desk;
let end: AbortController;
let following: Promise<void>;
/** Runs with each state that the desk gives. */
let tell: () => void;

/** The next state of the desk. */
const told = () =>
	new Promise<void>((done) => {
		tell = done;
	});

const kinds = () => counted.map(({ kind }) => kind);

beforeEach(async () => {
	server = await startStandInJira("Bearer invented-key", "data-center");
	isTicked = true;
	counted = [];
	const settings = { way: "data-center", address: server.url, key: "$JIRA_BOARD_COUNT_TEST_KEY" } as const;
	const jira = new RestJira(settings, { doneDays: 14 }, async () => isTicked);
	interactions = new Interactions(jira, async (one) => counted.push(one));
	const choices = { cardOff: [], ticketOff: [], ticketOn: [], form: [], values: [], goal: null };
	const project: StoredProject = {
		...{ place: server.url, id: "10000", key: "DEMO", name: "Demo" },
		...{ ticked: true, revision: 1, choices },
	};
	desk = new Desk(
		interactions,
		"1",
		() => tell(),
		() => [project],
	);
	const shown = told();
	end = new AbortController();
	following = desk.follow(withAbortSignal(end.signal, context));
	await shown;
});

afterEach(async () => {
	end.abort();
	await following;
	await server.stop();
});

describe("a read of the clock", () => {
	it("does not count, while a person who sees the board does", async () => {
		server.clearAsked();
		// The clock goes on at once, as after its pause, and the board is told once more when its read ended.
		desk.settingsChanged();
		await told();
		assert(server.asked.length > 0);
		assert.deepEqual(kinds(), []);
		interactions.seen("board", "1", "page");
		assert.deepEqual(kinds(), ["board"]);
	});
});

describe("a write that Jira refused, or whose answer was lost", () => {
	it("does not count, while the one that was done does", async () => {
		const press = () => desk.comment(server.url, "DEMO-1", "Mine", "team");
		isTicked = false;
		assert.equal((await press()).kind, "refused");
		isTicked = true;
		server.setMode("cut-write");
		assert.equal((await press()).kind, "unknown");
		assert.deepEqual(kinds(), []);
		server.setMode("normal");
		assert.deepEqual(await press(), { kind: "done" });
		assert.deepEqual(kinds(), ["comment"]);
	});
});
