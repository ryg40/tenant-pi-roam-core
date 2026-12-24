// The mark by which `tenant.hc-agents` counts a chat as a look at its agent (`agentsInSight` there): only on the agent's
// own chat as it is now, and only with rows.
import assert from "node:assert/strict";
import { it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, type EpochMs, ordered } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { pageStandIns, type StandIn, standInRows, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { useHeld } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { UNREAD } from "../follow.ts";
import { Foot } from "../foot.tsx";
import { HcThread, type Head, Row } from "../own.ts";
import { Thread } from "../thread.ts";

const LIVE: Head = { ...UNREAD, link: "live", confirmed: true, session: "s1", write: "yes", state: "idle" };
const ANSWER: Row = { key: "1|a", n: 1, at: null, cut: false, item: { kind: "message", text: "Done." } };

function Page({ address }: { readonly address: string }) {
	const thread = useHeld(HcThread, { address }, ["head", "list"]);
	return thread.kind === "ready" ? <Foot address={address} held={thread.held} /> : null;
}

/** Whether the foot of a chat with `head` and `rows` has the mark. */
async function isMarked(head: Head, rows: readonly Row[]): Promise<boolean> {
	const shown = standInValue<Head>(head);
	const list = standInRows("rows", ordered(Row, { key: ["key"], order: ["n"], direction: "desc" }), rows);
	const never = async () => assert.fail("nobody acts here");
	const thread: StandIn = {
		serve: (host) =>
			host.serve(
				HcThread,
				(_params, _principal, _admitted, self) => ({
					head: shown.watch(self),
					list: list.list(self, "list", { first: 5 }).value,
					more: never,
					body: never,
					again: never,
					send: never,
					stop: never,
					answer: never,
				}),
				{ admit: () => constant(allow({})) },
			),
	};
	const page = await pageStandIns(
		{ as: { person: ids.person("anna"), name: "Anna", owner: true }, serve: [list, thread] },
		context,
	);
	try {
		page.render(<Page address="t1" />);
		await waitFor(() => assert.notEqual(document.querySelector("[data-main-foot]"), null));
		return document.querySelector("[data-hc-current]") !== null;
	} finally {
		await page.close(context);
	}
}

it("marks the chat of the agent, and no old screen, failed read, guess or empty chat", async () => {
	const screen = { kind: "text", at: 0 as EpochMs, text: "old", cut: false } as const;
	const failed = { kind: "failed", problem: { code: "other", text: "" } } as const;
	assert.equal(await isMarked(LIVE, [ANSWER]), true);
	assert.equal(await isMarked({ ...LIVE, screen }, []), false);
	assert.equal(await isMarked({ ...LIVE, screen: failed }, []), false);
	assert.equal(await isMarked({ ...LIVE, guessed: true }, [ANSWER]), false);
	assert.equal(await isMarked(LIVE, []), false);
	assert.equal(await isMarked({ ...LIVE, link: "lost" }, [ANSWER]), false);
});

it("takes the mark away while the agent does not name the session of the chat, and keeps the rows", async () => {
	let head = UNREAD;
	const thread = new Thread({
		rows: () => {},
		head: (change) => {
			head = { ...head, ...change };
		},
	});
	thread.connect();
	const lines = [
		{ type: "hello", agent: "pi", can_send: true, read_only_reason: null },
		{ type: "session.snapshot", session: "s1", state: "working", confirmed: true, turns_total: 1, turns_sent: 1 },
		{ type: "turn.start", turn: 1, user: { text: "Plant the beds", from: "owner" } },
		{ type: "session.ready", session: "s1" },
	];
	for (const line of lines) thread.take(line);
	assert.equal(await isMarked(head, thread.rows), true);
	for (const confirmed of [false, true]) {
		thread.take({ type: "session.state", state: "done", core_turn: 2, confirmed });
		assert.deepEqual([head.link, thread.rows.length], ["live", 1]);
		assert.equal(await isMarked(head, thread.rows), confirmed);
	}
});
