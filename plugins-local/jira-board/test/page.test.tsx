// What the page sends to Jira when a ticket changes under the hand of a person, and the look of what it opens.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { afterEach, beforeEach, describe, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, type EpochMs } from "@earendil-works/pi-roam/v1";
import { ids, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandIn, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { fireEvent, waitFor } from "@testing-library/dom";
import { BoardView } from "../board-view.tsx";
import { DemoJira } from "../demo.ts";
import { type Change, useOtherTabs } from "../draft.ts";
import { useBoard } from "../hold.ts";
import look from "../look.module.css";
import { boardEn } from "../messages-board.ts";
import { ticketEn } from "../messages-ticket.ts";
import {
	type Audience,
	type Board,
	type BoardNow,
	type BoardRef,
	type Details,
	type Edit,
	type Fresh,
	type Move,
	OneBoard,
	OneTicket,
	type Outcome,
	type ShownValue,
	type Ticket,
	type TicketNow,
} from "../own.ts";
import { formatRelativeTime } from "../ticket-fields.tsx";
import { TicketPanel } from "../ticket-panel.tsx";
import type { JiraT } from "../use-write.ts";
import { demoForms } from "./demo-form.ts";

const KEY = "TIDE-13";
/** Another ticket of the board, with the same details. */
const OTHER_KEY = "TIDE-14";

/** More than one, so that the page offers the choice. */
let BOARDS: readonly BoardRef[];

function Page({ panel, ticket = KEY }: { readonly panel: boolean; readonly ticket?: string }) {
	useOtherTabs();
	const hold = useBoard("1");
	if (hold.kind !== "ready" || hold.held.data.now.kind !== "board") return null;
	const its = { held: hold.held, board: hold.held.data.now.board, onOpen: () => {} };
	const now = its.board.tickets.find(({ key }) => key === KEY);
	return (
		<main data-now={`${now?.status.id} ${now?.summary}`}>
			{panel ? (
				<TicketPanel {...its} onPrompt={() => {}} readAgain={async () => {}} ticketKey={ticket} />
			) : (
				<BoardView {...its} boards={BOARDS} open={null} readAgain={async () => {}} />
			)}
		</main>
	);
}

/** One field that Jira lets nobody change, one whose text only Jira can change, and one that a person changes here. */
const FIELDS: Details["others"] = [
	{ id: "fixed", name: "Contract", value: { kind: "text", text: "contract-12" }, change: { kind: "none" } },
	{ id: "table", name: "Context", value: { kind: "text", text: "Env" }, change: { kind: "in-jira" } },
	{
		...{ id: "open", name: "Effort", value: { kind: "text", text: "3" } },
		change: {
			kind: "here",
			field: {
				...{ id: "open", name: "Effort", kind: "number", required: false, choices: null },
				value: { kind: "text", text: "3" },
			},
		},
	},
];

let page: PageStandIns;
let change: (now: Partial<Ticket>, can?: Partial<Board["can"]>) => void;
/** Shows the ticket with `others`, read from Jira at `at`. */
let showOthers: (others: Details["others"], at: EpochMs) => void;

let moves: Move[];
let edits: Edit[];
let creates: Fresh[];
/** Each comment, and who it was for. */
let comments: (readonly [text: string, audience: Audience | undefined])[];
let outcome: Outcome;
/** Jira answers a comment after this. */
let answers: Promise<void>;

beforeEach(async () => {
	const { board } = await new DemoJira().board("1");
	// A ticket with a customer: only its box for a comment differs from the others.
	const details = { ...(await new DemoJira().details(board, KEY)), isServiceDesk: true };
	BOARDS = await new DemoJira().boards();
	let at = Date.now() as EpochMs;
	const read = { trouble: null, partial: false, hides: { card: [], ticket: [] } };
	const boardNow = standInValue<BoardNow>({ kind: "board", board, at, ...read });
	const ticketNow = standInValue<TicketNow>({ kind: "ticket", site: "", details, at, trouble: null });
	const other = { ...details, ticket: { ...details.ticket, key: OTHER_KEY } };
	const otherNow = standInValue<TicketNow>({ kind: "ticket", site: "", details: other, at, trouble: null });
	change = (now, can) => {
		at = (at + 1) as EpochMs;
		const ticket = { ...details.ticket, ...now };
		const tickets = board.tickets.map((one) => (one.key === KEY ? ticket : one));
		boardNow.set({ kind: "board", board: { ...board, tickets, can: { ...board.can, ...can } }, at, ...read });
		ticketNow.set({ kind: "ticket", site: "", details: { ...details, ticket }, at, trouble: null });
	};
	showOthers = (others, at) =>
		ticketNow.set({ kind: "ticket", site: "", details: { ...details, others }, at, trouble: null });
	moves = [];
	edits = [];
	creates = [];
	comments = [];
	answers = Promise.resolve();
	outcome = { kind: "done" };
	const seen = async () => null;
	const again = async () => true;
	const serveForms = await demoForms();
	const jira: StandIn = {
		serve: (host) => {
			const admit = { admit: () => constant(allow({})) };
			serveForms(host);
			host.serve(
				OneBoard,
				(_params, _principal, _admitted, self) => ({
					now: boardNow.watch(self),
					again,
					seen,
					move: async ({ move }) => {
						moves.push(move);
						return outcome;
					},
					edit: async ({ edit }) => {
						edits.push(edit);
						return outcome;
					},
					comment: async ({ text, audience }) => {
						comments.push([text, audience]);
						await answers;
						return outcome;
					},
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
				({ key }, _principal, _admitted, self) => ({
					now: (key === KEY ? ticketNow : otherNow).watch(self),
					again,
					seen,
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

describe("the box for a comment on a ticket with a customer", () => {
	const type = async (text: string) => page.user.type(await found("[data-ticket-comment-input]"), text);
	const press = async (button: "send" | "reply") =>
		page.user.click(await found(`[data-ticket-comment-${button}]:enabled`));

	it("sends an internal note with the keys and the first button, and a reply only with the second one", async () => {
		page.render(<Page panel />);
		await type("By keys{Control>}{Enter}{/Control}");
		await waitFor(() => assert.deepEqual(comments, [["By keys", "team"]]));
		await type("By button");
		await press("send");
		await waitFor(() => assert.deepEqual(comments.slice(1), [["By button", "team"]]));
		await type("For you");
		await press("reply");
		await waitFor(() => assert.deepEqual(comments.slice(2), [["For you", "customer"]]));
	});

	it("gives a refused reply back as text, which the keys send as an internal note", async () => {
		page.render(<Page panel />);
		outcome = { kind: "refused", trouble: { why: "rights", detail: "" } };
		await type("For you");
		await press("reply");
		await found("[data-ticket-error]");
		assert.equal((await found<HTMLTextAreaElement>("[data-ticket-comment-input]")).value, "For you");
		await type("{Control>}{Enter}{/Control}");
		await waitFor(() =>
			assert.deepEqual(comments, [
				["For you", "customer"],
				["For you", "team"],
			]),
		);
	});

	it("says that a reply did not go out as one, also when another ticket was open as Jira answered", async () => {
		const { promise, resolve } = Promise.withResolvers<void>();
		answers = promise;
		outcome = { kind: "done", isPublic: false };
		page.render(<Page panel />);
		await type("For you");
		await press("reply");
		await waitFor(() => assert.deepEqual(comments, [["For you", "customer"]]));
		page.render(<Page panel ticket={OTHER_KEY} />);
		await found(`[data-jira-ticket="${OTHER_KEY}"] [data-ticket-comment-input]`);
		resolve();
		page.render(<Page panel />);
		await found(`[data-jb-reply-not-seen="${KEY}"]`);
		page.render(<Page panel ticket={OTHER_KEY} />);
		await found(`[data-jira-ticket="${OTHER_KEY}"] [data-ticket-comment-input]`);
		assert.equal(document.querySelector("[data-jb-reply-not-seen]"), null);
		page.render(<Page panel />);
		await found(`[data-jb-reply-not-seen="${KEY}"]`);
	});

	it("warns when Jira shows the internal note to the customer", async () => {
		page.render(<Page panel />);
		outcome = { kind: "done", isPublic: true };
		await type("For us");
		await press("send");
		await found(`[data-jb-public-note="${KEY}"]`);
	});
});

describe("a field that the ticket only shows", () => {
	const limit = { kind: "limit", isOver: false, isPaused: false, seconds: 10_800, end: null } as const;
	const inFull = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

	it("says how a time limit stood and when, the state of each sprint, and when a planned time is", async () => {
		page.render(<Page panel />);
		await found("[data-ticket-comment-input]");
		const planned = Date.parse("2099-05-04T10:00:00Z") as EpochMs;
		// 41 hours, and two midnights back.
		const { label } = formatRelativeTime(
			new Date(2026, 0, 13, 17).getTime(),
			// The only text that this time may ask for.
			((name: string, days: number) => `${name} ${days}`) as JiraT,
			new Date(2026, 0, 15, 10).getTime(),
		);
		assert.equal(label, "ticketTimeDaysAgo 2");
		const sprints: Extract<ShownValue, { kind: "sprints" }>["sprints"] = [
			{ name: "Spring", state: "active" },
			{ name: "Winter", state: "closed" },
		];
		const now = Date.now() as EpochMs;
		const before = Date.parse("2026-01-05T10:20:00Z") as EpochMs;
		for (const [at, readAt] of [
			[now, new Intl.DateTimeFormat(undefined, { timeStyle: "short" }).format(now)],
			[before, inFull.format(before)],
		] as const) {
			const rows: readonly (readonly [name: string, value: ShownValue, words: readonly string[]])[] = [
				["Alder", limit, [ticketEn.ticketLimit("3h", false, readAt), readAt]],
				[
					"Birch",
					{ ...limit, isOver: true, seconds: 4_500 },
					[ticketEn.ticketLimit("1h 15m", true, readAt), readAt],
				],
				["Cedar", { ...limit, isPaused: true, seconds: 5_400 }, [ticketEn.ticketLimit("1h 30m", false, null)]],
				["Elder", { kind: "limit-done", isKept: true }, [ticketEn.ticketLimitDone(true)]],
				["Hazel", { kind: "limit-done", isKept: false }, [ticketEn.ticketLimitDone(false)]],
				["Larch", { kind: "time", at: planned }, [inFull.format(planned)]],
				[
					"Maple",
					{ kind: "sprints", sprints },
					sprints.map(({ name, state }) => ticketEn.ticketSprint(name, state)),
				],
			];
			showOthers(
				rows.map(([name, value]) => ({ id: name, name, value: structuredClone(value), change: { kind: "none" } })),
				at,
			);
			for (const [name, , words] of rows)
				await waitFor(() => {
					const text = document.querySelector(`[data-ticket-other="${name}"] dd`)?.textContent ?? "";
					for (const word of words) assert(text.includes(word), `${name}: ${text}`);
				});
		}
	});
});

describe("a field of Jira in an open ticket", () => {
	it("has a control only when Jira lets the person change it and Markdown can hold its text", async () => {
		page.render(<Page panel />);
		await found("[data-ticket-comment-input]");
		showOthers(structuredClone(FIELDS), Date.now() as EpochMs);
		await page.user.click(await found('[data-ticket-other-edit="open"]'));
		const input = await found<HTMLInputElement>("[data-ticket-other-input]");
		await page.user.clear(input);
		await page.user.type(input, "0.5{Enter}");
		const value = (text: string) => ({ kind: "text", text });
		await waitFor(() => assert.deepEqual(edits, [{ kind: "field", id: "open", was: value("3"), now: value("0.5") }]));
		await found('[data-ticket-other="fixed"]');
		const controls = (id: string) =>
			document.querySelectorAll(`[data-ticket-other="${id}"] :is(button, input, textarea)`).length;
		assert.deepEqual([controls("fixed"), controls("table")], [0, 0]);
		await found('[data-ticket-other="table"] [data-ticket-only-in-jira]');
	});

	it("keeps what the person typed or chose when somebody changed it in Jira", async () => {
		page.render(<Page panel />);
		await found("[data-ticket-comment-input]");
		const text = { kind: "text", text: "Env" } as const;
		const notes = { id: "notes", name: "Notes", value: text };
		const base = { required: false, choices: null };
		const [red, green, blue] = ["Red", "Green", "Blue"].map((name) => ({ id: name, name }));
		assert(red !== undefined && green !== undefined && blue !== undefined);
		const colour = (one: typeof red): Details["others"][number] => {
			const field = { id: "colour", name: "Colour", kind: "choice", required: false } as const;
			const value = { kind: "picked" as const, picked: [one] };
			return {
				...{ id: "colour", name: "Colour", value: { kind: "text", text: one.name } },
				change: { kind: "here", field: { ...field, choices: [red, green, blue], value: structuredClone(value) } },
			};
		};
		const at = Date.now();
		const open = { ...base, id: "notes", name: "Notes", kind: "text", value: text } as const;
		showOthers([{ ...notes, change: { kind: "here", field: open } }, colour(red)], at as EpochMs);
		await page.user.click(await found('[data-ticket-other-edit="notes"]'));
		await page.user.type(await found("[data-ticket-other-input]"), " of mine");
		await page.user.click(await found('[data-ticket-field="Colour"] button'));
		outcome = { kind: "changed" };
		const line = await waitFor(() => {
			const lines = [...document.querySelectorAll<HTMLElement>('[role="option"]')];
			const one = lines.find(({ textContent }) => textContent?.includes("Blue"));
			assert(one !== undefined);
			return one;
		});
		await page.user.click(line);
		await waitFor(() => assert.equal(edits.length, 1));
		showOthers([colour(green)], (at + 1) as EpochMs);
		const gone = await found<HTMLElement>('[data-ticket-gone="Notes"]');
		assert(gone.textContent?.includes("Env of mine"), "the typed text went away with its field");
		assert(gone.querySelector("[data-ticket-save], [data-ticket-save-anyway]") === null, "it can be saved");
		showOthers([{ ...notes, change: { kind: "in-jira" } }, colour(green)], (at + 2) as EpochMs);

		const row = await found<HTMLElement>('[data-ticket-other="notes"]');
		await waitFor(() => assert(row.textContent?.includes("Env of mine"), "the typed text is out of sight"));
		assert(row.querySelector("[data-ticket-save], [data-ticket-save-anyway]") === null, "it can be saved");
		await page.user.click(await found('[data-ticket-other="notes"] [data-ticket-discard]'));
		await waitFor(() => assert(!row.textContent?.includes("of mine")));

		const pick = await found<HTMLElement>('[data-ticket-field="Colour"]');
		await waitFor(() => {
			assert(pick.querySelector("button")?.textContent?.includes("Blue"), "the choice is dropped");
			assert(
				pick.querySelector("[data-ticket-now]")?.textContent?.includes("Green"),
				"the value of Jira is missing",
			);
		});
		outcome = { kind: "done" };
		await page.user.click(await found("[data-ticket-save-anyway]"));
		const picked = (one: typeof red) => ({ kind: "picked", picked: [one] });
		const edit = { kind: "field", id: "colour", now: picked(blue) };
		await waitFor(() =>
			assert.deepEqual(edits, [
				{ ...edit, was: picked(red) },
				{ ...edit, was: picked(green) },
			]),
		);
	});
});

describe("a card", () => {
	it("shows the priority of its ticket in a project whose form for a new ticket has none", async () => {
		page.render(<Page panel={false} />);
		const card = `[data-jb-card="${KEY}"]`;
		await found(card);
		// Two days of 24 hours, but fewer than two until the last midnight.
		const since = (Date.now() - 48 * 60 * 60_000 - 1000) as EpochMs;
		change({ since, priority: { id: "10000", name: "Blocker", level: null } }, { priority: false });
		await waitFor(() => assert.match(document.querySelector(card)?.textContent ?? "", /Blocker/));
		assert(document.querySelector(`${card} [aria-label="${boardEn.ageLabel(2)}"]`) !== null);
	});

	it("is due today until midnight where the person is, and late after it", () => {
		const logic = JSON.stringify(new URL("../board-logic.ts", import.meta.url).href);
		const program = `
			import { dayStart, dueBadgeOf } from ${logic};
			const at = (time) => dueBadgeOf("2026-12-30", "todo", dayStart(Date.parse(time)));
			console.log(JSON.stringify(["2026-12-30T22:25-05:00", "2026-12-31T00:01-05:00"].map(at)));`;
		const badges = execFileSync(process.execPath, ["--input-type=module", "-e", program], {
			env: { ...process.env, TZ: "America/New_York", NODE_OPTIONS: "" },
			encoding: "utf8",
		});
		assert.deepEqual(JSON.parse(badges), [{ kind: "today" }, { kind: "late", days: 1 }]);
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
		// Without the fields of the type no press sends anything.
		await found("[data-jb-new-submit]:enabled");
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

/** What a press can open: a menu, a dialog, or the place of a popover. */
const POPUP = '[role="menu"], [role="dialog"], [role="presentation"][data-side]';
const LOOK = `.${look.above}`;

/** Presses what `selector` names, and answers what opened outside of the page by it. */
async function opened(selector: string): Promise<Element> {
	const before = new Set(document.querySelectorAll("[data-open]"));
	await page.user.click(await found(selector));
	return waitFor(() => {
		const popup = [...document.querySelectorAll(POPUP)].find(
			(one) => one.matches("[data-open]") && !before.has(one) && one.closest("main") === null,
		);
		assert(popup !== undefined, `${selector} opened nothing`);
		return popup;
	});
}

describe("a menu or a dialog of the board, drawn outside of its page", () => {
	it("has the colours of the board", async () => {
		const without: string[] = [];
		const check = async (selectors: readonly string[]) => {
			for (const selector of selectors) {
				const popup = await opened(selector);
				if (!popup.matches(LOOK) && popup.querySelector(LOOK) === null) without.push(selector);
				// The next press is in it.
				if (selector === "[data-jb-new-ticket]" || selector === "[data-jb-card-menu-btn]") continue;
				await page.user.keyboard("{Escape}");
				await waitFor(() => assert(document.querySelector(`${selector}[data-popup-open]`) === null));
			}
		};
		page.render(<Page panel />);
		await check(["[data-ticket-status]", "[data-ticket-assignee]", "[data-ticket-priority]"]);
		page.render(<Page panel={false} />);
		await check(['[data-jb-filter="epic"]', '[data-jb-filter="type"]', "[data-jb-face-more]"]);
		await check(["[data-jb-board-trigger]"]);
		await check(["[data-jb-new-ticket]", "[data-jb-new-type]", "[data-jb-new-column]", "[data-jb-new-epic]"]);
		await page.user.keyboard("{Escape}{Escape}");
		const { transitions } = await new DemoJira().details((await new DemoJira().board("1")).board, KEY);
		outcome = { kind: "choose", ways: transitions };
		await check(["[data-jb-card-menu-btn]", '[data-jb-menu-move]:not([aria-disabled="true"])']);
		page.behavior.setViewport(PHONE);
		await check(["[data-jb-phone-filter-btn]"]);
		assert.deepEqual(without, []);
	});
});
