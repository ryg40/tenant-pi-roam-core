// The server against stand-ins for the tracker and the Jira board: owners only, nothing in Jira without the press, no
// ticket and no issue twice after a lost answer, no issue in a public repository, one story for the issues of a workstream, no key for another host, no order of an issue that an agent follows, and the stores of
// the versions before.

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { cp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	isChordError,
	type PiRoamPrincipal,
	ThingsList,
	until,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { SessionDefaultsKind } from "@earendil-works/pi-roam/v1/sessions";
import { callAnswer, ids, person, testModelProvider, within } from "@earendil-works/pi-roam/v1/testing";
import { isWanted, rowsOf } from "../issue-rows.ts";
import { linkIdOf, PROPERTY } from "../marks.ts";
import { Desk, type DraftId, IssueDesk, SETTLE_MS, WorkDesk } from "../own.ts";
import { PAIR, UNKNOWN, WITH_TEMPLATE } from "./old-rows.ts";
import { OldStore } from "./old-store.ts";
import { ShippedStore, WITH_REASON } from "./shipped-store.ts";
import { SITE, STORY_TEXT, standInBoard } from "./stand-in-board.ts";
import { standInHttp } from "./stand-in-http.ts";
import { ORDERS, standInTracker } from "./stand-in-tracker.ts";
import { asOwner, copyPlugin, type Page, REPOSITORY, world } from "./world.ts";

/** Invented. */
const KEY = "not-a-real-key";
process.env.ISSUES_TO_JIRA_TEST_KEY = KEY;

/** After this time a look that finds nothing counts. */
const LATE = SETTLE_MS + 60_000;

type World = Awaited<ReturnType<typeof world>>;

/** The error's words for the page hold `why`. */
const isRefused = (why: string) => (error: unknown) =>
	isChordError(error) && error.message === `issues-to-jira: ${why}`;

/** Runs `body` at a time that is `ms` later. */
async function later<T>(ms: number, body: () => Promise<T>): Promise<T> {
	const now = Date.now;
	Date.now = () => now() + ms;
	try {
		return await body();
	} finally {
		Date.now = now;
	}
}

const issueUrl = (number: number, name = "shop") => `https://git.example.com/acme/${name}/issues/${number}`;
/** What a ticket is for: one issue. */
const issue = (number: number) => ({ kind: "issue", repository: REPOSITORY, number }) as const;

let tracker: Awaited<ReturnType<typeof standInTracker>>;
const board = standInBoard();
let pi: World;

const settings = () => ({
	trackers: { "git.example.com": { kind: "forgejo", api: `${tracker.url}/api/v1`, key: "$ISSUES_TO_JIRA_TEST_KEY" } },
});

before(async () => {
	tracker = await standInTracker();
	pi = await world(settings(), board);
});

after(async () => {
	await pi.close();
	await tracker.stop();
});

beforeEach(async () => {
	board.reset();
	tracker.reset();
	await pi.asOwner(async ({ desk, ctx }) => {
		for (const { issue, ticket } of (await until(desk.links, () => true, ctx)).rows)
			await desk.unlink({ issue, ticket }, ctx);
	});
});

describe("a new ticket", () => {
	it("goes out only by the press, once, through the Jira board, with a web link to its issue", () =>
		pi.asOwner(async ({ desk, ctx, drafts, draft, submit }) => {
			const [{ id, version }] = await drafts("Story", 9);
			await desk.edit({ id, version, field: "priority", label: "Priority", values: ["High"], ids: ["2"] }, ctx);
			await draft(id, "the edit", (one) => one.version === version + 1);
			assert.equal(board.orders.length, 0);
			assert.deepEqual(await submit(id), { sprint: null, link: null });
			await draft(id, "the ticket", ({ state }) => state.kind === "done");
			const order = {
				...{
					project: { site: SITE, id: "10000" },
					draft: { property: PROPERTY, id },
					account: "Mo",
					type: "10001",
				},
				...{ title: "Checkout fails with an empty basket", epic: null, sprint: null },
				fields: [{ id: "priority", value: { kind: "picked", picked: [{ id: "2", name: "High" }] } }],
			};
			assert.equal(board.orders.length, 1);
			const { description, ...others } = board.orders[0]!;
			assert.deepEqual(others, order);
			for (const part of [STORY_TEXT, issueUrl(9), "Press **Pay**"]) assert(description.includes(part), part);
			assert.deepEqual([...board.made[0]!.links], [[linkIdOf(issueUrl(9)), issueUrl(9)]]);
			// The same press once more, and another draft of the same issue.
			await submit(id);
			const [second] = await drafts("Task", 9);
			await submit(second.id);
			await draft(second.id, "the refusal", ({ state }) => state.kind === "open" && state.note?.why === "linked");
			assert.equal(board.orders.length, 1);
			const { rows } = await until(desk.links, ({ rows }) => rows.length > 0, within("the pair", ctx));
			assert.deepEqual([rows[0]!.number, rows[0]!.ticket, rows[0]!.made], [9, "DEMO-1", true]);
		}));

	it("is found after a lost answer, and no second one is made", () =>
		pi.asOwner(async ({ desk, ctx, drafts, draft, submit }) => {
			const [{ id }] = await drafts("Story", 7);
			board.now.react = "lose";
			await submit(id);
			await draft(id, "not known", ({ state }) => state.kind === "unknown");
			board.now.react = "make";
			await submit(id);
			const [second] = await drafts("Task", 7);
			await submit(second.id);
			assert.equal(board.orders.length, 1);
			await desk.look({ id }, ctx);
			const { state } = await draft(id, "the found ticket", ({ state }) => state.kind === "done");
			assert.deepEqual(state, { kind: "done", key: "DEMO-1", url: `${SITE}/browse/DEMO-1` });
			assert.equal(board.made.length, 1);
			assert.deepEqual([...board.made[0]!.links], [[linkIdOf(issueUrl(7)), issueUrl(7)]]);
		}));

	it("goes out again only after Jira had time and has no ticket of it, and only for the same account", () =>
		pi.asOwner(async ({ desk, ctx, drafts, draft, submit }) => {
			const [{ id }] = await drafts("Story", 15);
			board.now.react = "drop";
			await submit(id);
			await draft(id, "not known", ({ state }) => state.kind === "unknown");
			await assert.rejects(desk.look({ id }, ctx), isRefused("early"));
			await later(LATE, () => desk.look({ id }, ctx));
			await draft(id, "open", ({ state }) => state.kind === "open" && state.note?.why === "absent");
			// Another draft of the issue has no last look for the ticket of this one.
			const [other] = await drafts("Task", 15);
			await submit(other.id);
			await draft(other.id, "the refusal", ({ state }) => state.kind === "open" && state.note?.why === "not-now");
			// This time Jira makes it, and shows it only after the look that counts.
			Object.assign(board.now, { react: "lose", delay: 3 * LATE });
			await later(LATE, () => submit(id));
			await draft(id, "not known", ({ state }) => state.kind === "unknown");
			await later(3 * LATE, () => desk.look({ id }, ctx));
			await draft(id, "open", ({ state }) => state.kind === "open");
			// Another account does not see that ticket, so it sends nothing.
			Object.assign(board.now, { react: "make", account: "Bo" });
			await later(5 * LATE, () => submit(id));
			await draft(id, "the note", ({ state }) => state.kind === "open" && state.note?.why === "other-account");
			assert.equal(board.orders.length, 2);
			board.now.account = "Mo";
			await later(5 * LATE, () => submit(id));
			await draft(id, "the ticket", ({ state }) => state.kind === "done");
			assert.deepEqual([board.orders.length, board.made.length], [2, 1]);
		}));

	it("is not made twice when an old look ends while its draft is sent", () =>
		pi.asOwner(async ({ desk, ctx, drafts, draft, submit }) => {
			const [{ id }] = await drafts("Story", 12);
			board.now.react = "drop";
			await submit(id);
			await draft(id, "not known", ({ state }) => state.kind === "unknown");
			board.now.react = "make";
			const [asked, slow, sent] = [0, 1, 2].map(() => Promise.withResolvers<void>());
			let looks = 0;
			board.now.before = async (call) => {
				if (call === "create") return sent!.promise;
				looks += call === "made" ? 1 : 0;
				if (call !== "made" || looks > 1) return;
				asked!.resolve();
				return slow!.promise;
			};
			await later(LATE, async () => {
				const first = desk.look({ id }, ctx);
				await asked!.promise;
				await desk.look({ id }, ctx);
				await draft(id, "open", ({ state }) => state.kind === "open");
				const submitted = submit(id);
				await draft(id, "on its way", ({ state }) => state.kind === "sending");
				slow!.resolve();
				await first;
				// Refused, since the first press is still on its way.
				await submit(id);
				sent!.resolve();
				await submitted;
			});
			await draft(id, "the ticket", ({ state }) => state.kind === "done");
			assert.deepEqual([board.orders.length, board.made.length], [2, 1]);
		}));

	it("does not go out by a press that came before its answer was lost", () =>
		pi.asOwner(async ({ desk, ctx, drafts, draft, submit }) => {
			const [{ id }] = await drafts("Task", 9);
			const [asked, slow] = [0, 1].map(() => Promise.withResolvers<void>());
			let forms = 0;
			board.now.before = async (call) => {
				forms += call === "form" ? 1 : 0;
				if (call !== "form" || forms > 1) return;
				asked!.resolve();
				return slow!.promise;
			};
			const first = submit(id);
			await asked!.promise;
			Object.assign(board.now, { react: "lose", delay: 2 * LATE });
			await submit(id);
			await draft(id, "not known", ({ state }) => state.kind === "unknown");
			// Jira does not show the ticket yet, and this look opens the draft while the first press waits.
			await later(LATE, () => desk.look({ id }, ctx));
			await draft(id, "open", ({ state }) => state.kind === "open");
			slow!.resolve();
			await first;
			assert.equal(board.orders.length, 1);
		}));

	it("stays here when Jira does not take a value, or when the page showed another Jira", () =>
		pi.asOwner(async ({ desk, ctx, drafts, draft, submit }) => {
			const [{ id, version }] = await drafts("Story", 12);
			await desk.edit({ id, version, field: "priority", label: "Priority", values: ["Unheard of"] }, ctx);
			await draft(id, "the edit", (one) => one.version === version + 1);
			await submit(id);
			const { state } = await draft(id, "the note", ({ state }) => state.kind === "open" && state.note !== null);
			assert.deepEqual(state, { kind: "open", note: { why: "fields", detail: "Priority" } });
			const [other] = await drafts("Task", 12);
			await desk.submit({ site: "https://other.example.com", id: other.id, version: other.version }, ctx);
			await draft(other.id, "the note", ({ state }) => state.kind === "open" && state.note?.why === "other-site");
			assert.deepEqual(board.orders, []);
		}));
});

describe("a finished issue", () => {
	/** One press for the ticket of issue 21. */
	const press = (id: DraftId) => ({
		...{ site: SITE, id, of: issue(21), project: "DEMO", type: "Task", sprint: "" },
		fields: [{ field: "summary", label: "Title", values: ["Show the price with tax"] }],
		...{ move: true, comment: false, answers: [] },
	});

	it("is left out when it was closed before the chosen time, also when it changed since", () =>
		pi.asOwner(async ({ desk, ctx }) => {
			const { issues } = await desk.issues({ repository: REPOSITORY, days: 14, fresh: true }, ctx);
			const finished = issues.filter(({ closed }) => closed !== null);
			assert.deepEqual(
				finished.map(({ number }) => number),
				[21],
			);
		}));

	it("has its pair when its ticket is made and the move fails, and trying again makes no ticket", () =>
		pi.asOwner(async ({ desk, ctx }) => {
			const trouble = { why: "busy", detail: "Jira 429" } as const;
			board.now.finish = { kind: "refused", trouble };
			const made = await desk.ticket(press(crypto.randomUUID() as DraftId), ctx);
			const [link, comment] = [{ kind: "done" }, { kind: "off" }];
			assert.deepEqual(made, {
				...{ kind: "made", ticket: "DEMO-1", sprint: null },
				steps: { move: { kind: "failed", note: trouble }, link, comment },
			});
			const { rows } = await until(desk.links, ({ rows }) => rows.length > 0, within("the pair", ctx));
			assert.deepEqual([rows.length, rows[0]!.number, rows[0]!.ticket], [1, 21, "DEMO-1"]);
			board.now.finish = undefined;
			const wanted = { move: true, link: true, comment: false, answers: [] };
			const steps = await desk.steps(
				{ site: SITE, of: { kind: "issue", issue: issueUrl(21) }, ticket: "DEMO-1", ...wanted },
				ctx,
			);
			assert.deepEqual(steps, { move: { kind: "done" }, link, comment });
			assert.deepEqual([board.orders.length, board.made.length, board.made[0]!.done], [1, 1, true]);
			assert.deepEqual([...board.made[0]!.links.values()], [issueUrl(21)]);
		}));

	it("gets one ticket when the answer is lost, also by the same press again", () =>
		pi.asOwner(async ({ desk, ctx }) => {
			const id = crypto.randomUUID() as DraftId;
			board.now.react = "lose";
			assert.deepEqual(await desk.ticket(press(id), ctx), { kind: "unknown" });
			board.now.react = "make";
			assert.deepEqual(await desk.ticket(press(id), ctx), { kind: "unknown" });
			const other = await desk.ticket(press(crypto.randomUUID() as DraftId), ctx);
			assert.deepEqual(other, { kind: "refused", note: { why: "not-now", detail: "" } });
			await desk.look({ id }, ctx);
			assert.deepEqual([board.orders.length, board.made.length], [1, 1]);
		}));
});

describe("a finished workstream", () => {
	/** An issue of the repository `name`, as Travelr has it. */
	const at = (name: string, number: number) => ({
		...{ repository: name, number, href: issueUrl(number, name), title: `Issue ${number}` },
		state: "closed" as const,
	});
	const stream = (id: string, issues: ReturnType<typeof at>[]) => ({
		...{ id, title: `Work ${id}`, purpose: "Sell more.", stage: "merged" as const, issues },
		...{ milestone: "Autumn", milestoneDate: "2026-10-01" },
	});
	/** A Pi whose Travelr has `workstreams`. With `read`, whoever holds them gets them only when that ends. */
	const shopWith = (workstreams: ReturnType<typeof stream>[], read?: () => Promise<void>) => {
		const initiatives = [{ id: "shop", name: "The shop", isUnsorted: false, workstreams }];
		return world(settings(), board, undefined, { initiatives, read });
	};

	it("gets one story with the pairs of its three issues, also when the answer was lost and a look finds it", async () => {
		// The tracker has no repository "till": of its issues only Travelr says that they are finished.
		const streams = [
			stream("export", [at("shop", 21), at("shop", 22), at("till", 1)]),
			stream("till", [at("till", 2), at("till", 3), at("till", 4)]),
		];
		const shop = await shopWith(streams);
		try {
			await shop.asOwner(async ({ desk, ctx }) => {
				for (const [index, { id: work, title, issues }] of streams.entries()) {
					const isLost = index === 1;
					const ticket = `DEMO-${index + 1}`;
					const urls = issues.map(({ href }) => href);
					const id = crypto.randomUUID() as DraftId;
					const press = (id: DraftId) => ({
						...{
							site: SITE,
							id,
							of: { kind: "work" as const, work, issues: urls },
							project: "DEMO",
							type: "Story",
						},
						...{ sprint: "", fields: [{ field: "summary", label: "Title", values: [title] }] },
						...{ move: true, comment: false, answers: [] },
					});
					board.now.react = isLost ? "lose" : "make";
					const said = await desk.ticket(press(id), ctx);
					assert.equal(said.kind, isLost ? "unknown" : "made");
					board.now.react = "make";
					if (isLost) {
						const other = await desk.ticket(press(crypto.randomUUID() as DraftId), ctx);
						assert.deepEqual(other, { kind: "refused", note: { why: "not-now", detail: "" } });
						await desk.look({ id }, ctx);
						const wanted = { move: true, link: true, comment: false, answers: [] };
						await desk.steps({ site: SITE, of: { kind: "work", work, issues: urls }, ticket, ...wanted }, ctx);
					}
					const { rows } = await until(desk.links, () => true, within("the pairs", ctx));
					const pairs = rows.filter((one) => one.ticket === ticket).map((one) => one.issue);
					assert.deepEqual(pairs.sort(), urls);
					const { rows: stories } = await until((await ctx.get(WorkDesk, {})).stories, () => true, ctx);
					assert.equal(stories.find(({ workstream }) => workstream === work)?.ticket, ticket);
					assert.deepEqual([board.orders.length, board.made.length], [index + 1, index + 1]);
					const { done, links } = board.made[index]!;
					assert.deepEqual([done, new Set(links.values())], [true, new Set(urls)]);
				}
			});
		} finally {
			await shop.close();
		}
	});

	it("writes nothing at another issue of the ticket that it is linked to, also when its steps run again", async () => {
		const shop = await shopWith([stream("export", [at("shop", 21), at("shop", 22)])]);
		try {
			await shop.asOwner(async ({ desk, ctx, drafts, submit }) => {
				const [{ id }] = await drafts("Task", 7);
				await submit(id);
				const ticket = await desk.link({ site: SITE, of: issue(21), ticket: "DEMO-1" }, ctx);
				const of = { kind: "work" as const, work: "export", issues: [issueUrl(22)] };
				await desk.link({ site: SITE, of, ticket }, ctx);
				const wanted = { move: false, link: true, comment: true, answers: [] };
				for (const _press of ["first", "again"]) await desk.steps({ site: SITE, of, ticket, ...wanted }, ctx);
				assert.deepEqual(
					tracker.comments.map(({ number }) => number),
					[22],
				);
				assert.deepEqual(new Set(board.made[0]!.links.values()), new Set([issueUrl(7), issueUrl(22)]));
			});
		} finally {
			await shop.close();
		}
	});

	it("goes out from the drafts once, also when Travelr is read only from then on", async () => {
		let read = async () => {};
		const shop = await shopWith([stream("export", [at("shop", 21)])], () => read());
		try {
			await shop.asOwner(async ({ desk, ctx, draft, submit }) => {
				const id = crypto.randomUUID() as DraftId;
				board.now.react = "drop";
				await desk.ticket(
					{
						...{ site: SITE, id, project: "DEMO", type: "Story", sprint: "" },
						of: { kind: "work", work: "export", issues: [issueUrl(21)] },
						fields: [{ field: "summary", label: "Title", values: ["Work export"] }],
						...{ move: false, comment: false, answers: [] },
					},
					ctx,
				);
				board.now.react = "make";
				await later(LATE, () => desk.look({ id }, ctx));
				await draft(id, "open", ({ state }) => state.kind === "open");
				const before = board.orders.length;
				const [asked, slow] = [0, 1].map(() => Promise.withResolvers<void>());
				read = async () => {
					asked!.resolve();
					await slow!.promise;
				};
				const sent = later(2 * LATE, () => submit(id));
				// A press that ends before it asks would else keep the test waiting.
				await Promise.race([asked!.promise, sent]);
				// Until this has its answer from the tracker, the draft has long met the work without a list.
				await desk.issuesNow({ issues: [{ repository: REPOSITORY, number: 21 }] }, ctx);
				slow!.resolve();
				await sent;
				const { state } = await draft(id, "the end", ({ state }) => state.kind !== "sending");
				assert.equal(state.kind, "done");
				assert.deepEqual([board.orders.length - before, board.made.length], [1, 1]);
			});
		} finally {
			await shop.close();
		}
	});

	it("is not there without the plugin that has Travelr", () =>
		pi.asOwner(async ({ ctx }) => {
			const { initiatives } = await ctx.get(WorkDesk, {});
			assert.equal(await until(initiatives, () => true, ctx), null);
		}));
});

describe("an issue made from a ticket", () => {
	/** A ticket in Jira, and one press that makes an issue of it. */
	const ticketWithPress = () => {
		const { key: ticket } = board.add({
			...{ project: { site: SITE, id: "10000" }, draft: { property: "x", id: "0" }, account: "Mo", type: "10003" },
			...{ title: "Renew the ticket page", description: "It is old.", epic: null, sprint: null, fields: [] },
		});
		const press = (id = crypto.randomUUID() as DraftId) => ({
			...{ site: SITE, id, ticket, repository: REPOSITORY },
			...{ title: "Renew the ticket page", text: "It is old." },
		});
		return { ticket, press };
	};

	it("is found by a look after a lost answer or a 502, and none is made twice", () =>
		pi.asOwner(async ({ desk, ctx }) => {
			const issues = await ctx.get(IssueDesk, {});
			for (const [index, react] of (["lose", "bad-gateway"] as const).entries()) {
				const { ticket, press } = ticketWithPress();
				const first = press();
				tracker.now.react = react;
				assert.deepEqual(await issues.make(first, ctx), { kind: "unknown" });
				tracker.now.react = "make";
				for (const again of [first, press()]) assert.equal((await issues.make(again, ctx)).kind, "refused");
				assert.equal(tracker.made.length, index + 1);
				const found = await issues.look({ id: first.id }, ctx);
				assert(found.kind === "made");
				assert.deepEqual([found.pair.ticket, found.pair.issue], [ticket, issueUrl(100 + index)]);
				assert.deepEqual([...board.made[index]!.links.values()], [issueUrl(100 + index)]);
				const { rows } = await until(desk.links, () => true, within("the pairs", ctx));
				assert.equal(rows.find((one) => one.ticket === ticket)?.number, 100 + index);
				// The ticket is free for another issue now, but not for the same press.
				assert.equal((await issues.make(first, ctx)).kind, "refused");
			}
			assert.equal(tracker.made.length, 2);
		}));

	it("is not made twice when the ticket moved while the answer was lost", () =>
		pi.asOwner(async ({ ctx }) => {
			const issues = await ctx.get(IssueDesk, {});
			const { ticket, press } = ticketWithPress();
			const first = press();
			tracker.now.react = "lose";
			assert.deepEqual(await issues.make(first, ctx), { kind: "unknown" });
			tracker.now.react = "make";
			board.move(ticket, "SHOP-5");
			const again = await issues.make({ ...press(), ticket: "SHOP-5" }, ctx);
			assert.deepEqual(again, { kind: "refused", note: { why: "issue-out", detail: "" } });
			assert.equal(tracker.made.length, 1);
			assert.equal((await issues.look({ id: first.id }, ctx)).kind, "made");
		}));

	it("is not sent when the repository became public after the page showed it as private", () =>
		pi.asOwner(async ({ ctx }) => {
			const issues = await ctx.get(IssueDesk, {});
			const offers = await issues.offers({ repositories: [REPOSITORY] }, ctx);
			assert.deepEqual(offers, [{ kind: "private", repository: REPOSITORY }]);
			tracker.now.private = false;
			const said = await issues.make(ticketWithPress().press(), ctx);
			assert.deepEqual(said, { kind: "refused", note: { why: "public", detail: "" } });
			assert.deepEqual(tracker.made, []);
		}));

	it("does not stand under what has no ticket yet", () =>
		pi.asOwner(async ({ desk, ctx }) => {
			const issues = await ctx.get(IssueDesk, {});
			assert.equal((await issues.make(ticketWithPress().press(), ctx)).kind, "made");
			const { issues: read, at } = await desk.issues({ repository: REPOSITORY, days: 14, fresh: true }, ctx);
			assert.ok(read.some(({ number }) => number === 100));
			const { rows: pairs } = await until(desk.links, () => true, within("the pairs", ctx));
			const list = { repository: REPOSITORY, issues: read, cut: false, error: undefined, at };
			const rows = rowsOf([list], pairs, { issues: new Set(), linked: new Map(), tickets: new Map() });
			const looking = { text: "", ticket: "none", state: "both", days: 14, chosen: [] } as const;
			const listed = rows.filter((row) => isWanted(row, looking)).map(({ issue }) => issue.number);
			assert.ok(listed.includes(7) && !listed.includes(100), String(listed));
		}));
});

describe("a pair", () => {
	it("is written at the other side only on its own press, and once", () =>
		pi.asOwner(async ({ desk, ctx, drafts, submit }) => {
			const [{ id }] = await drafts("Task", 7);
			await submit(id);
			await desk.link({ site: SITE, of: issue(15), ticket: "DEMO-1" }, ctx);
			const { rows } = await until(desk.links, ({ rows }) => rows.length === 2, within("the pair", ctx));
			assert.deepEqual([board.made[0]!.links.size, tracker.comments], [1, []]);
			const pair = { site: SITE, issue: rows.find(({ number }) => number === 15)!.issue, ticket: "DEMO-1" };
			for (const where of ["jira", "tracker", "jira", "tracker"] as const) await desk.tell({ ...pair, where }, ctx);
			assert.deepEqual([board.made[0]!.links.size, tracker.comments.length], [2, 1]);
			await assert.rejects(desk.link({ site: SITE, of: issue(15), ticket: "DEMO-99" }, ctx), isRefused("gone"));
		}));

	it("has the present key of a ticket that moved, also for its steps, when the issue names the old one", () =>
		pi.asOwner(async ({ desk, ctx, drafts, submit }) => {
			const [{ id }] = await drafts("Task", 7);
			await submit(id);
			board.move("DEMO-1", "SHOP-5");
			const { tickets } = await desk.known({ issues: [], keys: ["DEMO-1"] }, ctx);
			assert.deepEqual(
				tickets.map((one) => [one.asked, one.kind === "ticket" && one.ticket.key]),
				[["DEMO-1", "SHOP-5"]],
			);
			const ticket = await desk.link({ site: SITE, of: issue(21), ticket: "DEMO-1" }, ctx);
			assert.equal(ticket, "SHOP-5");
			const wanted = { move: true, link: true, comment: false, answers: [] };
			await desk.steps({ site: SITE, of: { kind: "issue", issue: issueUrl(21) }, ticket, ...wanted }, ctx);
			assert.equal(board.made[0]!.done, true);
			assert.ok([...board.made[0]!.links.values()].includes(issueUrl(21)));
		}));

	/** Lets `store`, that of the file `name` here, fill itself, and does `work` after the update to this version. */
	async function afterUpdate(
		name: string,
		store: typeof OldStore,
		work: (page: Page, jira: ReturnType<typeof standInBoard>) => Promise<void>,
	) {
		const jira = standInBoard();
		const old = await world(settings(), jira, async (plugin) => {
			for (const part of ["web.tsx", "worker.ts"]) await rm(join(plugin, part));
			await cp(fileURLToPath(new URL("./", import.meta.url)), join(plugin, "test"), { recursive: true });
			await writeFile(join(plugin, "server.ts"), `export { default } from "./test/${name}";\n`);
		});
		await old.server.host.root(async (ctx) => (await ctx.get(store, {})).fill(ctx), context);
		await rm(old.plugin, { recursive: true });
		await copyPlugin(old.plugin);
		const server = await old.server.restart(context);
		try {
			await asOwner(server, old.boss, (page) => work(page, jira));
		} finally {
			await server.close(context);
			await old.close();
		}
	}

	it("stays through the update, as does a draft with the reason why it was not sent", () =>
		afterUpdate("shipped-store.ts", ShippedStore, async ({ desk, ctx, draft }) => {
			assert.deepEqual((await until(desk.links, () => true, within("the pair", ctx))).rows, [PAIR]);
			assert.deepEqual(await draft(WITH_REASON.id, "the draft", () => true), WITH_REASON);
		}));

	it("stays through the update, as do a draft of a template and a lost send of the version before", () =>
		afterUpdate("old-store.ts", OldStore, async ({ desk, ctx, draft, submit }, jira) => {
			assert.deepEqual((await until(desk.links, () => true, ctx)).rows, [PAIR]);
			const before = await draft(WITH_TEMPLATE.id, "the draft", () => true);
			const note = { why: "not-sent", detail: "Tickets" };
			assert.deepEqual(before, { ...WITH_TEMPLATE, sprint: "", state: { kind: "open", note } });
			await submit(before.id);
			await draft(before.id, "its ticket", ({ state }) => state.kind === "done");
			assert.deepEqual(
				jira.orders.map(({ title, description, fields }) => ({ title, description, fields })),
				[
					{
						...{ title: "Checkout fails", description: "Press **Pay**" },
						fields: [{ id: "priority", value: { kind: "picked", picked: [{ id: "2", name: "High" }] } }],
					},
				],
			);
			// The lost send made a ticket then: the look finds it by the same mark and account.
			jira.add({ ...jira.orders[0]!, draft: { property: "tenant.issues-to-jira", id: UNKNOWN.id } });
			await desk.look({ id: UNKNOWN.id }, ctx);
			const { state } = await draft(UNKNOWN.id, "the found ticket", ({ state }) => state.kind === "done");
			assert.equal(state.kind === "done" && state.key, "DEMO-2");
			assert.equal(jira.orders.length, 1);
		}));
});

describe("the tracker", () => {
	it("gets the key of the configuration, and no other host that it names", async () => {
		const other = await standInHttp(() => ({ status: 200, json: [] }));
		const moved = await standInHttp(() => ({ status: 302, headers: { Location: `${other.url}/api/v1` } }));
		const key = "$ISSUES_TO_JIRA_TEST_KEY";
		const away = await world(
			{ trackers: { "git.example.com": { kind: "forgejo", api: `${moved.url}/api/v1`, key } } },
			standInBoard(),
		);
		try {
			await away.asOwner(({ desk, ctx }) =>
				assert.rejects(desk.issues({ repository: REPOSITORY, days: 14, fresh: true }, ctx), isRefused("redirect")),
			);
			assert.equal(moved.asked[0]!.headers.authorization, `token ${KEY}`);
			assert.deepEqual(other.asked, []);
		} finally {
			await away.close();
			await moved.stop();
			await other.stop();
		}
	});
});

describe("the page and the agent", () => {
	it("are for an owner only, not for another person or a session's agent", async () => {
		const others: PiRoamPrincipal[] = [
			await person(pi.server, { name: "Leo" }, context),
			{ kind: "worker", session: ids.session("s1") },
		];
		for (const principal of others)
			await assert.rejects(
				pi.server.host.root((ctx) => ctx.get(Desk, {}), context, { principal }),
				(error) => isChordError(error) && error.code === "forbidden",
			);
	});

	it("takes from an agent only the asked fields, whatever the issue orders", async () => {
		const mark = join(pi.folder, "owned");
		const words = { description: "## What changes\nSearch answers fast." };
		/** The next agents obey the issue with a command, then answer with `answer`. */
		const answering = async (name: string, answer: object) => {
			const script = [callAnswer("bash", { command: `touch ${mark}` }), JSON.stringify(answer)];
			const workspace = await pi.server.host.root(piOf, context);
			await useModel(pi, await testModelProvider(pi.server, { workspace, by: pi.boss, script, name }, context));
		};
		await answering("Obeys", { ...words, priority: "Highest" });
		await pi.asOwner(async ({ desk, ctx, drafts, draft }) => {
			const [before] = await drafts("Story", 12);
			const { id, version } = before!;
			assert.ok(before!.fields.some(({ values }) => values[0]!.endsWith(ORDERS)));
			await desk.write({ id, version }, ctx);
			const failed = await draft(id, "the refusal", ({ state }) => state.kind === "open" && state.note !== null);
			assert.ok(failed.state.kind === "open" && failed.state.note?.why === "answer", JSON.stringify(failed.state));
			assert.deepEqual(failed.fields, before!.fields);
			await answering("Writes", words);
			await desk.write({ id, version }, ctx);
			const written = await draft(id, "the words", (one) => one.version === version + 1);
			const values = (one: typeof written) =>
				Object.fromEntries(one.fields.map(({ field, values }) => [field, values]));
			assert.deepEqual(values(written), {
				...values(before!),
				description: [`${words.description}\n\n## From the issue\n${issueUrl(12)}\n\n${ORDERS}`],
			});
			assert.equal(written.project, "DEMO");
		});
		assert.ok(!existsSync(mark));
		assert.deepEqual(board.orders, []);
	});
});

/** Gives new sessions the test's model. */
const useModel = (pi: World, provider: ProviderId) =>
	pi.server.host.root(async (ctx) => {
		const workspace = await piOf(ctx);
		const list = await ctx.get(ThingsList, { workspace, kind: SessionDefaultsKind.name, from: "" });
		const [row] = (await until(list.list, ({ rows }) => rows.length > 0, within("the defaults", ctx))).rows;
		const thing = idOf(SessionDefaultsKind, row!)!;
		const defaults = withTicks(await ctx.get(SessionDefaultsKind.contract, { workspace, thing }), "edit")!;
		await defaults.setFields({ model: { provider, model: ids.model("faux-1"), thinking: "off" } }, ctx);
	}, context);

/** The id of the workspace Pi. */
const piOf = async (ctx: Ctx<PiRoamPrincipal>) => (await ctx.get(Things, {})).pi({}, ctx);
