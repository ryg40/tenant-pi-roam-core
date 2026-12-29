// What the page sends to Jira when a ticket changes under the hand of a person.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, type EpochMs } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandIn, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { fireEvent, waitFor } from "@testing-library/dom";
import { BoardView } from "../board-view.tsx";
import { DemoJira } from "../demo.ts";
import { type Change, useOtherTabs } from "../draft.ts";
import { useBoard } from "../hold.ts";
import {
	type BoardNow,
	type Edit,
	type Fresh,
	type Move,
	OneBoard,
	OneTicket,
	type Outcome,
	type Ticket,
	type TicketNow,
} from "../own.ts";
import { TicketPanel } from "../ticket-panel.tsx";

const KEY = "TIDE-13";

function Page({ panel }: { readonly panel: boolean }) {
	useOtherTabs();
	const hold = useBoard("1");
	if (hold.kind !== "ready" || hold.held.data.now.kind !== "board") return null;
	const its = { held: hold.held, board: hold.held.data.now.board, onOpen: () => {} };
	const now = its.board.tickets.find(({ key }) => key === KEY);
	return (
		<main data-now={`${now?.status.id} ${now?.summary}`}>
			{panel ? <TicketPanel {...its} ticketKey={KEY} /> : <BoardView {...its} open={null} />}
		</main>
	);
}

let page: PageStandIns;
let change: (now: Partial<Ticket>) => void;
let moves: Move[];
let edits: Edit[];
let creates: Fresh[];
let outcome: Outcome;

beforeEach(async () => {
	const { board } = await new DemoJira().board("1");
	const details = await new DemoJira().details(board, KEY);
	let at = Date.now() as EpochMs;
	const boardNow = standInValue<BoardNow>({ kind: "board", board, at, trouble: null, partial: false });
	const ticketNow = standInValue<TicketNow>({ kind: "ticket", details, at, trouble: null });
	change = (now) => {
		at = (at + 1) as EpochMs;
		const ticket = { ...details.ticket, ...now };
		const tickets = board.tickets.map((one) => (one.key === KEY ? ticket : one));
		boardNow.set({ kind: "board", board: { ...board, tickets }, at, trouble: null, partial: false });
		ticketNow.set({ kind: "ticket", details: { ...details, ticket }, at, trouble: null });
	};
	moves = [];
	edits = [];
	creates = [];
	outcome = { kind: "done" };
	const again = async () => null;
	const jira: StandIn = {
		serve: (host) => {
			const admit = { admit: () => constant(allow({})) };
			host.serve(
				OneBoard,
				(_params, _principal, _admitted, self) => ({
					now: boardNow.watch(self),
					again,
					move: async (move) => {
						moves.push(move);
						return outcome;
					},
					edit: async ({ edit }) => {
						edits.push(edit);
						return outcome;
					},
					comment: async () => outcome,
					create: async (fresh) => {
						creates.push(fresh);
						return outcome;
					},
					people: async () => [],
				}),
				admit,
			);
			host.serve(
				OneTicket,
				(_params, _principal, _admitted, self) => ({
					now: ticketNow.watch(self),
					again,
					start: async () => ({ session: ids.workspace("s1") }),
					source: async () => Promise.reject(new Error("not used here")),
				}),
				admit,
			);
		},
	};
	const as = { person: ids.person("anna"), name: "Anna", owner: true };
	page = await pageStandIns({ as, serve: [jira] }, context);
});

afterEach(() => page.close(context));

const found = <T extends Element>(selector: string) =>
	waitFor(() => {
		const element = document.querySelector<T>(selector);
		assert(element !== null, selector);
		return element;
	});

describe("a ticket that changes in Jira while a person works on it", () => {
	it("is moved with the status that the card had when the keys took it", async () => {
		page.render(<Page panel={false} />);
		const card = await found<HTMLElement>(`[data-jb-card-trigger="${KEY}"]`);
		const seen = (await new DemoJira().board("1")).board.tickets.find(({ key }) => key === KEY)?.status.id;
		card.focus();
		fireEvent.keyDown(card, { key: " " });
		await found("[data-jb-key-ghost]");
		change({ status: { id: "elsewhere", name: "Elsewhere", stage: "doing" } });
		await found('[data-now^="elsewhere"]');
		fireEvent.keyDown(document.activeElement ?? card, { key: "ArrowRight" });
		fireEvent.keyDown(document.activeElement ?? card, { key: " " });
		await waitFor(() => assert.equal(moves.length, 1));
		assert.equal(moves[0]?.seen, seen);
	});

	it("gets a new title with the value that the editor started from, and a refusal keeps the text", async () => {
		page.render(<Page panel />);
		await page.user.click(await found("[data-ticket-title]"));
		const input = await found<HTMLInputElement>("[data-ticket-title-input]");
		const was = input.value;
		await page.user.type(input, " of mine");
		change({ summary: "Their version" });
		await found('[data-now$="Their version"]');
		outcome = { kind: "changed" };
		await page.user.keyboard("{Enter}");
		await waitFor(() => assert.equal(edits.length, 1));
		assert.deepEqual(edits, [{ kind: "summary", was, now: `${was} of mine` }]);
		await found("[data-ticket-error]");
		assert.equal((await found<HTMLInputElement>("[data-ticket-title-input]")).value, `${was} of mine`);
	});

	it("keeps a draft that Jira did not take when an old value of the page is the same", async () => {
		page.render(<Page panel />);
		await page.user.click(await found("[data-ticket-title]"));
		const input = await found<HTMLInputElement>("[data-ticket-title-input]");
		change({ summary: "Same words" });
		await found('[data-now$="Same words"]');
		await page.user.clear(input);
		await page.user.type(input, "Same words");
		for (const kind of ["changed", "unknown"] as const) {
			outcome = { kind };
			await page.user.type(input, "{Enter}");
			await found("[data-ticket-error], [data-ticket-title]");
			assert(document.querySelector("[data-ticket-title-input]") !== null, `${kind}: the draft is gone`);
		}
		// The answer was lost, and a later read has the words: then Jira has them.
		change({ summary: "Same words" });
		await waitFor(() => assert(document.querySelector("[data-ticket-title-input]") === null));
		assert.equal(edits.length, 2);
	});

	it("keeps its due day when the new date is not complete", async () => {
		page.render(<Page panel />);
		await found("[data-ticket-due]");
		change({ due: "2027-02-03" });
		await page.user.click(await found("[data-ticket-due-clear]"));
		assert.deepEqual(edits.splice(0), [{ kind: "due", was: "2027-02-03", now: null }]);
		await page.user.click(await found("[data-ticket-due]:enabled"));
		const input = await found<HTMLInputElement>('[data-ticket-due-input][value="2027-02-03"]');
		// The value of a date input with a part missing, and of one with the first digit of a year.
		for (const value of ["", "0002-02-03"]) {
			fireEvent.change(input, { target: { value } });
			fireEvent.keyDown(input, { key: "Enter" });
			await waitFor(() => assert(edits.length > 0 || document.querySelector("[data-ticket-error]") !== null));
			assert.deepEqual(edits, []);
			await page.user.click(await found("[data-ticket-save]"));
			assert(document.querySelector("[data-ticket-due-input]") === input);
		}
		change({ due: "2027-02-04" });
		await page.user.click(await found("[data-ticket-save-anyway]"));
		assert.deepEqual(edits, []);
	});
});

describe("a new ticket in two tabs of one browser", () => {
	it("is not sent again while the other tab sends it, and after that tab is gone", async () => {
		const other = new BroadcastChannel(`tenant.jira-board.drafts:${ids.person("anna")}`);
		const tell = (change: Change) => other.postMessage({ part: "1:new", change });
		page.render(<Page panel={false} />);
		await page.user.click(await found("[data-jb-new-ticket]"));
		const input = await found<HTMLInputElement>("[data-jb-new-summary]");
		await page.user.type(input, "One time");
		const until = (Date.now() + 60_000) as EpochMs;
		const send = () => fireEvent.submit(input.closest("form") ?? input);
		tell({ text: "One time", sent: "One time", why: "", sender: { press: "theirs", until } });
		await waitFor(() => assert.equal(input.disabled, true));
		send();
		tell({ sender: undefined });
		await waitFor(() => assert.equal(input.disabled, false));
		send();
		await found('[data-jb-new-error][data-locked="true"]');
		assert.equal(input.value, "One time");
		assert.deepEqual(creates, []);
		other.close();
	});
});
