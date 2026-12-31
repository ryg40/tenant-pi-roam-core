// The list and the sheet that brings issues to Jira one after the other: a ticket goes out only with what belongs to the
// issue, the project and the type that show, and only when the page knows what Jira has. The server gets one ticket for
// each press, so only the page can hold one back.

import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, type EpochMs, ordered } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandIn, standInRows } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import type { FieldEntry, FormField, FoundTicket, TicketForm } from "../jira-board.ts";
import {
	Desk,
	Draft,
	type DraftId,
	type Issue,
	Link,
	type Made,
	type Step,
	Story,
	type Subject,
	WorkDesk,
} from "../own.ts";
import type { Initiative } from "../travelr.ts";
import { Issues } from "../view.tsx";
import { WithDesk } from "../with-desk.tsx";

const SITE = "https://jira.example.com";
const REPOSITORY = "git.example.com/acme/shop";
const NOW = Date.now() as EpochMs;
const TASK = { id: "10003", name: "Task", mark: "task" } as const;
const BUG = { id: "10002", name: "Bug", mark: "bug" } as const;
/** The key of the ticket that Jira has for the first issue. */
const THERE = "DEMO-9";
const PROJECT = { site: SITE, id: "10000", key: "DEMO", name: "Demo", types: [TASK, BUG] };

/** Three finished issues without a ticket, the newest first, and one with a ticket that is not done. */
const ISSUES = [1, 2, 3, 4].map(
	(number): Issue => ({
		...{ number, title: `Issue ${number}`, url: `https://${REPOSITORY}/issues/${number}` },
		...{ labels: [], at: NOW, closed: (NOW - number) as EpochMs, keys: [] },
	}),
);
const PAIR: Link = {
	...{ issue: ISSUES[3]!.url, repository: REPOSITORY, number: 4, title: "Issue 4" },
	...{ ticket: "DEMO-40", url: `${SITE}/browse/DEMO-40`, summary: "Issue 4", by: "Anna", at: NOW, made: false },
};
const ticketAt = (key: string): FoundTicket => ({
	...{ key, href: `${SITE}/browse/${key}`, title: "There already", type: TASK, priority: "" },
	status: { id: "1", name: "To Do", stage: "new" },
});

/** The one field of the form of a task. A bug has none. */
const TEAM: FormField = {
	...{ id: "team", name: "Team", kind: "line", required: false, choices: null, shown: true, value: null },
};
/** What a move of `DEMO-1` asks for. */
const REASON = { id: "reason", name: "Reason", kind: "line", required: true, choices: null } as const;

const DONE = { move: { kind: "done" }, link: { kind: "done" }, comment: { kind: "off" } } as const;

let page: PageStandIns;
/** The new tickets that the server was asked for. */
let asked: { readonly number: number; readonly type: string; readonly fields: readonly unknown[] }[];
/** The tickets that issues were linked to. */
let linked: string[];
/** The moves that the server was asked for, each with its answers. */
let moves: { readonly ticket: string; readonly answers: readonly FieldEntry[] }[];
/** What the store has of the drafts. */
let drafts: ReturnType<typeof draftRows>;
/** How often the page went to the drafts. */
let toDrafts: number;
/** Gives the page the work of Travelr; `undefined` until the page has asked for it. */
let travelr: ((initiatives: Initiative[]) => void) | undefined;
/** What the server waits for, and what it says. A test sets it before the page asks. */
let says: {
	issues: readonly Issue[];
	known: (keys: readonly string[]) => Promise<{ issue: string; ticket: FoundTicket }[]>;
	/** The tickets that Jira has besides the one of the pair, without a web link. */
	unlinked: readonly string[];
	bug: Promise<void>;
	move: (ticket: string, answers: readonly FieldEntry[]) => Step;
};

const numberOf = (of: Subject) => (of.kind === "issue" ? of.number : 0);

const draftRows = () => standInRows("drafts", ordered(Draft, { key: ["id"], order: ["id"] }), []);

const attempt = { id: "a", since: NOW, site: SITE, account: "Mo" };
const LOST: Draft["state"] = { kind: "unknown", attempt, lost: NOW, note: { why: "lost", detail: "" } };
/** A look found its ticket, in another project than the one that the sheet shows. */
const FOUND: Draft["state"] = { kind: "done", key: "SHOP-2", url: `${SITE}/browse/SHOP-2` };

/** The draft of issue 2 after its answer was lost. */
function draftOf(id: DraftId, state: Draft["state"]): Draft {
	const { number, title, url } = ISSUES[1]!;
	return {
		...{ id, repository: REPOSITORY, issue: { number, title, url }, template: "", project: "DEMO", type: "Task" },
		...{ sprint: "", version: 2, fields: [], tried: attempt, by: "Anna", at: NOW },
		state,
	};
}

beforeEach(async () => {
	[asked, linked, moves] = [[], [], []];
	toDrafts = 0;
	travelr = undefined;
	says = {
		...{ issues: ISSUES, known: async () => [], unlinked: [], bug: Promise.resolve() },
		move: () => ({ kind: "done" }),
	};
	const links = standInRows("links", ordered(Link, { key: ["issue"], order: ["issue"] }), [PAIR]);
	drafts = draftRows();
	const unused = async () => Promise.reject(new Error("not used here"));
	const formOf = (isBug: boolean): TicketForm => ({
		...{ type: isBug ? BUG : TASK, epic: null, fields: isBug ? [] : [TEAM] },
		template: { required: false, hint: "", text: "" },
	});
	const desk: StandIn = {
		serve: (host) =>
			host.serve(
				Desk,
				(_params, _principal, _admitted, self) => ({
					setup: constant({
						jira: { kind: "ready", way: "cloud", site: SITE },
						...{ broken: false, unused: [] },
					} as const),
					links: links.list(self, "links").value,
					drafts: drafts.list(self, "drafts").value,
					projects: async () => [PROJECT],
					seen: async () => null,
					plans: async () => ({ epics: [], sprints: [] }),
					likely: async () => [],
					issues: async () => ({ issues: [...says.issues], cut: false, at: NOW }),
					known: async ({ keys }) => ({
						linked: await says.known(keys),
						tickets: [PAIR.ticket, ...says.unlinked.filter((key) => keys.includes(key))].map((asked) => ({
							kind: "ticket" as const,
							asked,
							ticket: ticketAt(asked),
						})),
					}),
					plan: async ({ of, type }) => {
						const number = numberOf(of);
						if (type === "Bug") await says.bug;
						const aim = { kind: "form" as const, project: PROJECT, form: formOf(type === "Bug") };
						return { title: `Issue ${number}`, text: `The text of a ${type}`, aim };
					},
					ticket: async ({ id, of, type, fields, answers }): Promise<Made> => {
						const number = numberOf(of);
						asked.push({ number, type, fields: fields.map(({ field, values }) => [field, ...values]) });
						const ticket = `DEMO-${number}`;
						if (number !== 2)
							return {
								kind: "made",
								ticket,
								sprint: null,
								steps: { ...DONE, move: says.move(ticket, answers) },
							};
						drafts.set([draftOf(id, LOST)]);
						return { kind: "unknown" };
					},
					look: async ({ id }) => {
						drafts.set([draftOf(id, FOUND)]);
						return { sprint: null, link: null };
					},
					link: async ({ ticket }) => {
						linked.push(ticket);
						return ticket;
					},
					steps: async ({ ticket, move, answers }) => {
						if (!move) return { ...DONE, move: { kind: "off" } };
						moves.push({ ticket, answers });
						return { ...DONE, move: says.move(ticket, answers) };
					},
					drop: async () => {
						drafts.set([]);
						return null;
					},
					...{ placeOf: unused, aim: unused, people: unused, search: unused, unlink: unused, make: unused },
					// The Pi can read no tracker of an issue that only Travelr knows.
					issuesNow: async () => [],
					...{ retarget: unused, edit: unused, write: unused, submit: unused, tell: unused },
				}),
				{ admit: () => constant(allow({})) },
			),
	};
	const stories = standInRows("stories", ordered(Story, { key: ["workstream"], order: ["workstream"] }), []);
	const work: StandIn = {
		serve: (host) =>
			host.serve(
				WorkDesk,
				(_params, _principal, _admitted, self) => {
					const initiatives = self.writable<Initiative[] | null>(null);
					travelr = (its) => initiatives.set(its);
					return {
						...{ initiatives: self.derive([initiatives], ([now]) => now), oldSince: constant(null) },
						...{ stories: stories.list(self, "stories").value, unlink: unused },
					};
				},
				{ admit: () => constant(allow({})) },
			),
	};
	const as = { person: ids.person("anna"), name: "Anna", owner: true };
	page = await pageStandIns({ as, serve: [links, drafts, stories, desk, work] }, context);
	page.render(
		<WithDesk>
			{(held) => <Issues held={held} onDrafts={() => toDrafts++} onRepository={() => {}} repository={REPOSITORY} />}
		</WithDesk>,
	);
});

afterEach(() => page.close(context));

const there = <E extends HTMLElement = HTMLElement>(selector: string) =>
	waitFor(() => {
		const element = document.querySelector<E>(selector);
		assert(element !== null, selector);
		return element;
	});

const press = async (selector: string) => {
	const button = await there<HTMLButtonElement>(selector);
	await waitFor(() => assert(!button.disabled, `${selector} can be pressed`));
	await page.user.click(button);
};

/** Picks the option with `words` in the drop-down `data`. */
const choose = async (data: string, words: string) => {
	await press(`[data-jira-choice="${data}"]`);
	const option = await waitFor(() => {
		const all = [...document.querySelectorAll<HTMLElement>("[role=option]")];
		const one = all.find(({ textContent }) => textContent === words);
		assert(one !== undefined, words);
		// The list is in the page before it is open, and takes no press until then.
		for (let at: Element | null = one; at !== null; at = at.parentElement)
			assert.notEqual(getComputedStyle(at).pointerEvents, "none", `${words} can be pressed`);
		return one;
	});
	await page.user.click(option);
};

const isOff = () => document.querySelector<HTMLButtonElement>("[data-jira-make-one]")!.disabled;

/** What Jira gets for the field that a move asks for. */
const RELEASED = { id: REASON.id, value: { kind: "text", text: "Released" } } as const;
/** Jira asks for the reason at each move in `DEMO`. */
const askInDemo = (ticket: string, answers: readonly FieldEntry[]): Step =>
	ticket.startsWith("DEMO-") && answers.length === 0
		? { kind: "needs", status: "To Do", fields: [REASON] }
		: { kind: "done" };

it("lists the issues by their repository, and has nothing else to choose, while the Pi has no Travelr", async () => {
	await there('[data-jira-issue="3"]');
	const listed = [...document.querySelectorAll<HTMLElement>("[data-jira-issue]")];
	assert.deepEqual(
		listed.map(({ dataset }) => dataset.jiraIssue),
		["1", "2", "3"],
	);
	assert.equal(document.querySelectorAll("[data-jira-by], [data-jira-work]").length, 0);
});

it("sends the third of a row only after a look has found what became of the second, and no answer to its project", async () => {
	says.move = askInDemo;
	await press("[data-jira-choose-all]");
	await press("[data-jira-to-jira-open]");
	await there('[data-jira-to-jira="1"]');
	await press("[data-jira-make-one]");
	await page.user.type(await there("[data-jira-answers] input"), "Released");
	await press("[data-jira-finish]");
	await there('[data-jira-to-jira="2"]');
	await press("[data-jira-make-one]");
	await there("[data-jira-look]");
	const numbers = () => asked.map(({ number }) => number);
	assert.deepEqual(numbers(), [1, 2]);
	// Nothing leads on from here but the look.
	assert.ok(
		document.querySelector("[data-jira-make-one], [data-jira-skip], [data-jira-leave]") === null,
		"only the look leads on",
	);
	await press("[data-jira-look]");
	await press("[data-jira-finish]");
	await there('[data-jira-to-jira="3"]');
	assert.deepEqual(numbers(), [1, 2]);
	await press("[data-jira-make-one]");
	await there("[data-jira-end]");
	assert.deepEqual(numbers(), [1, 2, 3]);
	assert.deepEqual(moves, [
		{ ticket: "DEMO-1", answers: [RELEASED] },
		{ ticket: "SHOP-2", answers: [] },
	]);
});

it("makes no ticket beside a draft that lost its answer in a sheet that is closed, and leads to it", async () => {
	const lost = "0c" as DraftId;
	const open = { kind: "open", note: { why: "absent", detail: "" } } as const;
	await press('[data-jira-issue="2"] [data-jira-ticket]');
	for (const state of [open, LOST]) {
		await there("[data-jira-make-one]");
		drafts.set([draftOf(lost, state)]);
		await there("[data-jira-elsewhere]");
		assert.ok(
			document.querySelector("[data-jira-make-one], [data-jira-look]") === null,
			"no ticket to make and no look",
		);
		await press("[data-jira-to-drafts]");
		drafts.set([]);
	}
	assert.deepEqual([asked, toDrafts], [[], 2]);
	await press("[data-jira-make-one]");
	await there("[data-jira-look]");
	await page.user.keyboard("{Escape}");
	await waitFor(() => assert.ok(document.querySelector("[data-jira-frame]") === null, "the frame is closed"));
	await press('[data-jira-issue="2"] [data-jira-ticket]');
	await there("[data-jira-elsewhere]");
	assert.ok(
		document.querySelector("[data-jira-make-one], [data-jira-look]") === null,
		"no ticket to make and no look",
	);
	assert.equal(asked.length, 1);
});

it("makes no ticket before Jira said what it has, and proposes a ticket that is found after the sheet opened", async () => {
	// The same question asked again: its old answer says nothing of now.
	const again = Promise.withResolvers<never>();
	await there("[data-jira-ticket]");
	says.known = () => again.promise;
	await press("[data-jira-refresh]");
	await press("[data-jira-ticket]");
	await there("[data-jira-text]");
	await there("[data-jira-looking]");
	assert.equal(isOff(), true);
	again.reject(new Error("Jira is away"));
	await there("[data-jira-look-failed]");
	assert.equal(isOff(), true);
	says.known = async () => [];
	await page.user.keyboard("{Escape}");
	await waitFor(() => assert.ok(document.querySelector("[data-jira-frame]") === null, "the frame is closed"));
	const [first, second] = [0, 1].map(() => Promise.withResolvers<{ issue: string; ticket: FoundTicket }[]>());
	let looks = 0;
	says.known = async (keys) => (keys.includes(THERE) ? (looks++ === 0 ? first! : second!).promise : []);
	await there("[data-jira-ticket]");
	// Jira has said that there is none, and then the text of the issue names one.
	says.issues = ISSUES.with(0, { ...ISSUES[0]!, keys: [THERE] });
	await press("[data-jira-refresh]");
	await waitFor(() => assert.equal(looks, 1));
	await press("[data-jira-ticket]");
	await there("[data-jira-looking]");
	// All else is ready.
	await there("[data-jira-text]");
	assert.equal(isOff(), true);
	first!.reject(new Error("Jira is away"));
	const failed = await there("[data-jira-look-failed]");
	assert.equal(isOff(), true);
	await page.user.click(failed.querySelector("button")!);
	second!.resolve([{ issue: ISSUES[0]!.url, ticket: ticketAt(THERE) }]);
	await waitFor(() => assert.equal(isOff(), false));
	await press("[data-jira-make-one]");
	await there("[data-jira-end]");
	assert.deepEqual([asked, linked], [[], [THERE]]);
});

it("keeps the answer for a move in its sheet, and does not send it with the move of another pair", async () => {
	says.move = askInDemo;
	await press("[data-jira-ticket]");
	await press("[data-jira-make-one]");
	await page.user.type(await there("[data-jira-answers] input"), "Released");
	await press("[data-jira-finish]");
	await press("[data-jira-end]");
	assert.deepEqual(moves, [{ ticket: "DEMO-1", answers: [RELEASED] }]);
	await choose("ticket", "With and without ticket");
	await press(`[data-jira-move="${PAIR.ticket}"] button`);
	await waitFor(() => assert.equal(moves.length, 2));
	assert.deepEqual(moves[1], { ticket: PAIR.ticket, answers: [] });
});

it("sends nothing while the form of another type is on its way, and then only what belongs to that type", async () => {
	const slow = Promise.withResolvers<void>();
	says.bug = slow.promise;
	await press("[data-jira-ticket]");
	await page.user.type(await there("[aria-label=Team]"), "Blue");
	await waitFor(() => assert.equal(isOff(), false));
	await choose("type", "New: Bug");
	await waitFor(() => assert.match(document.querySelector("[data-jira-choice=type]")!.textContent, /Bug/));
	assert.equal(isOff(), true);
	slow.resolve();
	await press("[data-jira-make-one]");
	await there("[data-jira-end]");
	const fields = [
		["summary", "Issue 1"],
		["description", "The text of a Bug"],
	];
	assert.deepEqual(asked, [{ number: 1, type: "Bug", fields }]);
});

it("proposes the ticket that the title of an issue names, also when only Travelr knows the issue, and makes no second one", async () => {
	says.unlinked = [THERE];
	const issue = {
		...{ repository: "shop", number: 1, href: ISSUES[0]!.url, title: `${THERE}: a new name for the button` },
		state: "closed" as const,
	};
	const stream = {
		...{ id: "names", title: "Better names", purpose: "", stage: "merged" as const, issues: [issue] },
		...{ milestone: null, milestoneDate: null },
	};
	await waitFor(() => assert(travelr !== undefined));
	travelr!([{ id: "shop", name: "The shop", isUnsorted: false, workstreams: [stream] }]);
	await press('[data-jira-by="work"]');
	await press("[data-jira-story-open]");
	await press("[data-jira-make-one]");
	await there("[data-jira-end]");
	assert.deepEqual([asked, linked], [[], [THERE]]);
});
