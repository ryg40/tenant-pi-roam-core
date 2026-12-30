// The chat on the page: a press on a proposal sends nothing over a change of somebody else, and the view before an
// answer comes back exactly.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, type EpochMs } from "@earendil-works/pi-roam/v1";
import type { ModelId, ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandIn, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { BoardView } from "../board-view.tsx";
import { marked } from "../chat-store.ts";
import { DemoJira } from "../demo.ts";
import { type BoardViewPrefs, readBoardPrefs, writeBoardPrefs } from "../filter.ts";
import { useBoard } from "../hold.ts";
import { type BoardNow, type Move, OneBoard, type Outcome, type Status } from "../own.ts";
import { Chat, type Part, type Question } from "../own-chat.ts";

const KEY = "TIDE-13";

function Page() {
	const hold = useBoard("1");
	if (hold.kind !== "ready" || hold.held.data.now.kind !== "board") return null;
	const { board } = hold.held.data.now;
	const status = board.tickets.find(({ key }) => key === KEY)?.status.id;
	return (
		<main data-status={status}>
			<BoardView board={board} held={hold.held} onOpen={() => {}} open={null} readAgain={async () => {}} />
		</main>
	);
}

let page: PageStandIns;
let moves: Move[];
/** What Jira says to a move. */
let moved: Outcome;
let comments: string[];
/** What Jira says to a comment. */
let commented: Outcome;
/** What the model says to the next question. */
let parts: Part[];
/** Another status of the ticket in Jira, and the column when it has another one too. */
let change: (status: Status, column?: string) => void;

beforeEach(async () => {
	window.localStorage.clear();
	const { board } = await new DemoJira().board("1");
	const read = { trouble: null, partial: false, hides: { card: [], ticket: [] } };
	const boardNow = standInValue<BoardNow>({ kind: "board", board, at: 1 as EpochMs, ...read });
	const last = standInValue<Question | null>(null);
	change = (status, column) => {
		const tickets = board.tickets.map((one) =>
			one.key === KEY ? { ...one, status, column: column ?? one.column } : one,
		);
		boardNow.set({ kind: "board", board: { ...board, tickets }, at: 2 as EpochMs, ...read });
	};
	moves = [];
	moved = { kind: "done" };
	comments = [];
	commented = { kind: "done" };
	const nothing = async () => null;
	const done = async () => ({ kind: "done" as const });
	const admit = { admit: () => constant(allow({})) };
	const jira: StandIn = {
		serve: (host) => {
			host.serve(
				OneBoard,
				(_params, _principal, _admitted, self) => ({
					...{ now: boardNow.watch(self), again: async () => true, seen: nothing, people: async () => [] },
					...{ edit: done, create: done },
					comment: async ({ text }) => {
						comments.push(text);
						return commented;
					},
					move: async ({ move }) => {
						moves.push(move);
						return moved;
					},
				}),
				admit,
			);
			host.serve(
				Chat,
				(_params, _principal, _admitted, self) => ({
					model: constant({
						...{ kind: "model" as const, name: "Light", provider: "Stand-in", from: "light" as const },
						choice: {
							provider: ids.thing("models") as ProviderId,
							model: "light" as ModelId,
							thinking: "low" as const,
						},
					}),
					last: last.watch(self),
					ask: async ({ id, text }) => {
						last.set({ id, text, state: { kind: "done", answer: { parts, dropped: 0, seen: null } } });
						return null;
					},
					...{ stop: nothing, close: nothing },
					// As the store does it.
					mark: async (mark) => {
						const next = last.value === null ? null : marked(last.value, mark);
						if (next !== null) last.set(next);
						return next !== null;
					},
				}),
				admit,
			);
		},
	};
	page = await pageStandIns({ as: { person: ids.person("anna"), name: "Anna", owner: true }, serve: [jira] }, context);
});

afterEach(() => page.close(context));

const found = (selector: string) =>
	waitFor(() => {
		const element = document.querySelector(selector);
		assert(element !== null, selector);
		return element;
	});

async function ask(answer: Part[]) {
	parts = answer;
	await page.user.type(await found("[data-jb-chat-input]:enabled"), "Do it{Enter}");
	await found('[data-jb-answer="done"]');
}

describe("the chat under the board", () => {
	it("sends nothing at the press when the ticket has another status in Jira by now", async () => {
		page.render(<Page />);
		const { board } = await new DemoJira().board("1");
		const seen = board.tickets.find(({ key }) => key === KEY)?.status.id ?? "";
		const [column] = board.columns.slice(-1);
		assert(column !== undefined);
		const move = { kind: "move" as const, key: KEY, column: column.id, seen };
		await ask([{ kind: "change", change: move, was: "Ready", now: column.name, state: "open", revision: 0 }]);
		const status = board.columns[1]?.statuses[0];
		assert(status !== undefined && status.id !== seen);
		change(status);
		await found(`[data-status="${status.id}"]`);
		await page.user.click(await found("[data-jb-step-press]"));
		await found("[data-jb-step-changed], [data-jb-steps=over]");
		assert.equal(moves.length, 0);
		// The person sees both states now, and the next press is about the one of now.
		await page.user.click(await found("[data-jb-step-press]"));
		await found("[data-jb-steps=over]");
		assert.deepEqual(
			moves.map((one) => one.seen),
			[status.id],
		);
	});

	it("sends nothing at a second press at once, when the first one found a change in Jira", async () => {
		page.render(<Page />);
		const move = { kind: "move" as const, key: KEY, column: "done", seen: "of before" };
		await ask([{ kind: "change", change: move, was: "Ready", now: "Done", state: "open", revision: 0 }]);
		await page.user.dblClick(await found("[data-jb-step-press]"));
		await found("[data-jb-step-changed]");
		await page.user.keyboard("{Enter}");
		assert.equal(moves.length, 0);
	});

	it("sends no comment at a press on a way, when the move was finished on the card", async () => {
		page.render(<Page />);
		const { board } = await new DemoJira().board("1");
		const seen = board.tickets.find(({ key }) => key === KEY)?.status.id ?? "";
		const column = board.columns.at(-1);
		const status = column?.statuses[0];
		assert(column !== undefined && status !== undefined && status.id !== seen);
		moved = { kind: "choose", ways: [{ id: "design", name: "Design review", status, needs: [] }] };
		const both = { kind: "change", was: "", state: "open", revision: 0 } as const;
		await ask([
			{ ...both, change: { kind: "move", key: KEY, column: column.id, seen }, now: column.name },
			{ ...both, change: { kind: "comment", key: KEY, text: "Hello" }, now: "Hello" },
		]);
		await page.user.click(await found("[data-jb-step-press]"));
		await found("[data-jb-step-way]");
		change(status, column.id);
		await found(`[data-status="${status.id}"]`);
		await waitFor(() => assert.equal(document.querySelectorAll("[data-jb-step-way]").length, 0));
		assert.deepEqual(comments, []);
		// The comment still waits, for the button that names it.
		await page.user.click(await found("[data-jb-step-press]"));
		await waitFor(() => assert.deepEqual(comments, ["Hello"]));
	});

	it("sends a comment one time when the same answer is open on two pages", async () => {
		page.render(
			<>
				<Page />
				<Page />
			</>,
		);
		const change = { kind: "comment" as const, key: KEY, text: "Hello" };
		await ask([{ kind: "change", change, was: "", now: "Hello", state: "open", revision: 0 }]);
		const presses = () => [...document.querySelectorAll<HTMLElement>("[data-jb-step-press]")];
		await waitFor(() => assert.equal(presses().length, 2));
		// The first page knows by itself that Jira refused its comment.
		commented = { kind: "refused", trouble: { why: "rights", detail: "" } };
		await page.user.click(presses()[0] as HTMLElement);
		await found("[data-jb-step-note]");
		await waitFor(() => assert.equal(document.querySelectorAll('[data-jb-steps="now"]').length, 2));
		commented = { kind: "done" };
		// Both at once: neither page has heard of the other one.
		for (const press of presses()) press.click();
		await waitFor(() => assert.equal(document.querySelectorAll('[data-jb-steps="over"]').length, 2));
		assert.deepEqual(comments, ["Hello", "Hello"]);
	});

	it("fills the form of the second new ticket with the second one", async () => {
		page.render(<Page />);
		const { board } = await new DemoJira().board("1");
		const type = board.types.find(({ mark }) => mark === "bug")?.id ?? "";
		const fresh = (title: string): Part => ({
			...{ kind: "change", was: "", now: title, state: "open", revision: 0 },
			change: { kind: "new", type, title, text: "", epic: null },
		});
		await ask([fresh("The first"), fresh("The second")]);
		const press = async (selector: string) => page.user.click(await found(selector));
		const title = async () => ((await found("[data-jb-new-summary]")) as HTMLInputElement).value;
		await press("[data-jb-step-press]");
		assert.equal(await title(), "The first");
		await page.user.keyboard("{Escape}");
		await press("[data-jb-step-skip]");
		// The first one is still a ticket that the person did not finish: it goes only by their hand.
		await press("[data-jb-step-press]");
		await found("[data-jb-step-note]");
		await press("[data-jb-new-ticket]");
		await press("[data-jb-new-discard]");
		await press("[data-jb-new-discard-yes]");
		await press("[data-jb-step-press]");
		assert.equal(await title(), "The second");
	});

	it("brings back exactly the view before", async () => {
		const before: BoardViewPrefs = {
			filter: { query: "a", people: [""], epics: [], types: [], only: ["TIDE-14", "TIDE-17"] },
			...{ lanes: "epic", folded: ["epic:"], hidden: ["done"] },
		};
		writeBoardPrefs("1", before);
		page.render(<Page />);
		const view = { query: "", people: [], only: [KEY], lanes: "none" as const, hidden: [] };
		await ask([{ kind: "view", view }]);
		await waitFor(() => assert.deepEqual(readBoardPrefs("1").filter.only, [KEY]));
		await page.user.click(await found("[data-jb-view=back]"));
		await waitFor(() => assert.deepEqual(readBoardPrefs("1").filter.query, "a"));
		assert.deepEqual(readBoardPrefs("1"), before);
	});
});
