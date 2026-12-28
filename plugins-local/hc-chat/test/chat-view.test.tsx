// A message or a typed answer that the owner did not send is not lost when Commandr gets a new terminal.
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, type EpochMs, ordered } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import {
	type PageStandIns,
	pageStandIns,
	type StandIn,
	standInRows,
	standInValue,
} from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { useState } from "react";
import { chatStore } from "../chat-store.ts";
import { ChatView } from "../chat-view.tsx";
import { UNREAD } from "../follow.ts";
import { messages } from "../messages.ts";
import {
	HcList,
	HcTerminals,
	HcThread,
	type Head,
	type InboxQuestion,
	type ListedAgent,
	ListedAgentOrder,
	type ListMeta,
	type Outcome,
	type Request,
	Row,
} from "../own.ts";
import type { ChatRoute } from "../route.ts";
import { ASKED } from "./waiting-request.tsx";

/** Commandr in the terminal `address`. */
const commandr = (address: string): ListedAgent => ({
	address,
	name: "commandr-coordinator-1",
	title: "",
	role: "coordinator",
	space: "commandr",
	machine: "",
	program: "pi",
	state: "idle",
	waitsFor: "",
	order: 0,
	updatedAt: null,
	waitingSince: null,
	coordinator: "",
	question: null,
});

/** A worker terminal, optionally waiting on an inline question. */
const worker = (address: string, question: InboxQuestion | null = null): ListedAgent => ({
	...commandr(address),
	name: address,
	role: "worker",
	space: "garden",
	state: question === null ? "idle" : "blocked",
	waitsFor: question === null ? "" : "question",
	question,
});

const metaOf = (at: number): ListMeta => ({ kind: "list", at: at as EpochMs, problem: null });

let page: PageStandIns;
afterEach(() => page.close(context));

/** The page at its start address; `show` gives it the next list and `head` updates `t1`. */
async function opened({
	agents: initial = [commandr("t1")],
	requests = [],
	answer,
}: {
	readonly agents?: readonly ListedAgent[];
	readonly requests?: Request[];
	readonly answer?: () => Promise<Outcome>;
} = {}) {
	const meta = standInValue<ListMeta>(metaOf(1));
	const agents = standInRows("agents", ListedAgentOrder, initial);
	const rows = standInRows("rows", ordered(Row, { key: ["key"], order: ["n"], direction: "desc" }), []);
	const live: Head = { ...UNREAD, link: "live", session: "s1", write: "yes", state: "idle" };
	const t1 = standInValue<Head>(
		requests.length > 0 ? { ...live, state: "blocked", waitsFor: "question", requests } : live,
	);
	const idle = standInValue<Head>(live);
	const never = async () => assert.fail("nobody sends here");
	const onAnswer = answer ?? never;
	const served: StandIn = {
		serve: (host) => {
			const admit = () => constant(allow({}));
			host.serve(
				HcList,
				(_params, _principal, _admitted, self) => ({
					meta: meta.watch(self),
					agents: agents.list(self, "agents").value,
					again: async () => null,
					answer: onAnswer,
				}),
				{ admit },
			);
			host.serve(HcTerminals, () => ({ read: async () => [] }), { admit });
			host.serve(
				HcThread,
				({ address }, _principal, _admitted, self) => ({
					head: (address === "t1" ? t1 : idle).watch(self),
					list: rows.list(self, "list", { first: 1 }).value,
					more: never,
					body: never,
					again: never,
					send: never,
					stop: never,
					answer: onAnswer,
				}),
				{ admit },
			);
		},
	};
	page = await pageStandIns(
		{ as: { person: ids.person("anna"), name: "Anna", owner: true }, serve: [agents, rows, served] },
		context,
	);
	const stay = () => assert.fail("the page redirects nothing");
	const route = { value: { kind: "home" }, inner: [], go: stay, replace: stay } as const;
	page.render(
		<>
			<textarea aria-label="Outside field" data-outside="" />
			<ChatView focus={null} path={[]} root={null} route={route} />
		</>,
	);
	return {
		show: (at: number, next: ListedAgent[]) => {
			agents.set(next);
			meta.set(metaOf(at));
		},
		head: t1,
		live,
	};
}

const box = () => page.screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Message" });
const shows = (address: string) =>
	waitFor(() => assert.equal(document.querySelector<HTMLElement>("[data-hc-thread]")?.dataset.hcThread, address));

/** The first matching element of the notice that Commandr left. */
const inLeft = (selector: "[data-hc-unsent-words]" | "[data-hc-next]" | "[data-hc-drop]" | "[data-hc-left-pictures]") =>
	waitFor(() => {
		const found = document.querySelector<HTMLElement>(`[data-hc-start="left"] ${selector}`);
		assert.ok(found !== null);
		return found;
	});

/** A question with a place for a typed answer. */
const QUESTION: Request = {
	...ASKED,
	kind: "question",
	decisions: ["accept"],
	freeText: true,
	questions: [{ header: "", text: "Which?", multi: false, options: [{ label: "This", description: "" }], answer: "" }],
};

describe("the start address when Commandr gets a new terminal", () => {
	it("stays at the old one while its box has a text, offers the new one, and moves no text", async () => {
		const { show } = await opened();
		await shows("t1");
		await page.user.type(await box(), "Plant the beds");
		show(2, [commandr("t2")]);
		const next = await inLeft("[data-hc-next]");
		await shows("t1");
		assert.equal((await box()).value, "Plant the beds");
		// The old terminal is gone from the list: its text shows to copy.
		assert.equal((await inLeft("[data-hc-unsent-words]")).textContent, "Plant the beds");

		await page.user.click(next);
		await shows("t2");
		assert.equal((await box()).value, "");
		show(3, [commandr("t1")]);
		await shows("t1");
		assert.equal((await box()).value, "Plant the beds");
	});

	it("stays at the old one with a typed answer, shows it, and goes on when the owner drops it", async () => {
		const { show, head, live } = await opened({ requests: [QUESTION] });
		await shows("t1");
		await page.user.type(await page.screen.findByRole("textbox", { name: "Other answer" }), "The third one");
		show(2, [commandr("t2")]);
		head.set({ ...live, link: "ended" });
		assert.equal((await inLeft("[data-hc-unsent-words]")).textContent, "The third one");
		await shows("t1");

		await page.user.click(await inLeft("[data-hc-drop]"));
		await shows("t2");
	});

	it("names all that a press drops: the text, a message that is not settled, and its picture", async () => {
		const { show } = await opened();
		await shows("t1");
		// The box has another text than the message of which nobody knows if it went in.
		const image = "/pi/images/img-1-abcdef.png";
		const at = Date.now() as EpochMs;
		const store = chatStore(page.host, ids.person("anna"), "t1");
		store.setDraft({ text: "Plant the beds" });
		store.put({ id: "1", text: "Water them", image, session: "s1", turn: 1, at, outcome: null });
		await waitFor(() =>
			assert.ok(document.querySelector("[data-hc-unsettled]")?.textContent?.includes("Water them")),
		);
		show(2, [commandr("t2")]);
		assert.equal((await inLeft("[data-hc-unsent-words]")).textContent, "Plant the beds\n\nWater them");
		assert.equal((await inLeft("[data-hc-left-pictures]")).dataset.hcLeftPictures, "1");

		await page.user.click(await inLeft("[data-hc-drop]"));
		await shows("t2");
	});

	it("goes to the new Commandr from the inbox when focus is in a field outside this page", async () => {
		const { show } = await opened({ agents: [] });
		await waitFor(() => assert.ok(document.querySelector("[data-hc-inbox-stage]") !== null));
		const outside = document.querySelector<HTMLTextAreaElement>("[data-outside]")!;
		outside.focus();
		assert.equal(document.activeElement, outside);
		show(2, [commandr("t2")]);
		await shows("t2");
		assert.deepEqual(page.errors, []);
	});

	it("stays on the inbox and offers the new Commandr when focus is in a field inside this page", async () => {
		const { show } = await opened({ agents: [] });
		const field = await waitFor(() => {
			const el = document.querySelector<HTMLInputElement>('[data-hc-chat] input[type="search"]');
			assert.ok(el !== null);
			return el;
		});
		field.focus();
		assert.equal(document.activeElement, field);
		show(2, [commandr("t2")]);
		const next = await waitFor(() => {
			const el = document.querySelector<HTMLButtonElement>("[data-hc-start] [data-hc-next]");
			assert.ok(el !== null);
			return el;
		});
		assert.ok(document.querySelector("[data-hc-inbox-stage]") !== null);
		assert.equal(document.querySelector("[data-hc-thread]"), null);
		assert.equal(document.activeElement, field);
		await page.user.click(next);
		await shows("t2");
		assert.deepEqual(page.errors, []);
	});

	it("shows the question and not-known mark when an answer with an unknown outcome stays after Commandr leaves", async () => {
		const pending = Promise.withResolvers<Outcome>();
		const { show, head, live } = await opened({ requests: [QUESTION], answer: () => pending.promise });
		try {
			await shows("t1");
			const other = await waitFor(() => {
				const el = document.querySelector<HTMLTextAreaElement>("[data-hc-typed]");
				assert.ok(el !== null);
				return el;
			});
			await page.user.type(other, "The third one");
			const send = document.querySelector<HTMLButtonElement>('[data-hc-decision="accept"]')!;
			await waitFor(() => assert.equal(send.disabled, false), { timeout: 2000 });
			await page.user.click(send);

			show(2, [commandr("t2")]);
			head.set({ ...live, link: "ended" });
			await inLeft("[data-hc-next]");
			await shows("t1");
			assert.equal(document.querySelector('[data-hc-start="left"] [data-hc-unsent]'), null);

			pending.resolve({ result: "unconfirmed", why: "lost", reason: "" });
			const notKnown = messages.in(undefined)("answerNotKnown");
			const notice = document.querySelector<HTMLElement>('[data-hc-start="left"]')!;
			await waitFor(() => {
				assert.equal(page.screen.getAllByText(notKnown).length, 1);
				assert.equal(page.screen.getAllByText("The third one").length, 1);
			});
			assert.ok(notice.textContent?.includes(notKnown));
			assert.ok(notice.textContent?.includes("Which?"));
			assert.ok(notice.textContent?.includes("The third one"));
			assert.ok(notice.querySelector("[data-hc-unsent-drop]") !== null);

			const close = await waitFor(() => {
				const el = document.querySelector<HTMLButtonElement>('[data-hc-answer="unconfirmed"] button');
				assert.ok(el !== null);
				return el;
			});
			await page.user.click(close);
			await waitFor(() => assert.equal(document.querySelector('[data-hc-answer="unconfirmed"]'), null));
			assert.equal(page.screen.getAllByText(notKnown).length, 1);
			assert.equal(page.screen.getAllByText("The third one").length, 1);
			assert.ok(notice.textContent?.includes("Which?"));
			assert.deepEqual(page.errors, []);
		} finally {
			pending.resolve({ result: "refused", why: "gone", reason: "" });
		}
	});

	it("stays on the inbox with a failed answer notice when a new Commandr comes, and moves after Close", async () => {
		const inboxQ: InboxQuestion = {
			id: QUESTION.id,
			session: "s1",
			digest: QUESTION.digest,
			summary: QUESTION.summary,
			questions: QUESTION.questions,
			freeText: true,
		};
		const { show } = await opened({
			agents: [worker("t7", inboxQ)],
			answer: async () => ({ result: "refused", why: "gone", reason: "" }),
		});
		const other = await waitFor(() => {
			const el = document.querySelector<HTMLTextAreaElement>("[data-hc-typed]");
			assert.ok(el !== null);
			return el;
		});
		await page.user.type(other, "Water the roses");
		const send = document.querySelector<HTMLButtonElement>('[data-hc-decision="accept"]')!;
		await waitFor(() => assert.equal(send.disabled, false), { timeout: 2000 });
		await page.user.click(send);
		await waitFor(() => assert.ok(document.querySelector('[data-hc-inbox-question="t7"] output[data-tone="bad"]')));

		show(2, [worker("t7")]);
		const close = await waitFor(() => {
			const el = document.querySelector<HTMLButtonElement>('[data-hc-answer="refused"] button');
			assert.ok(el !== null);
			return el;
		});

		show(3, [worker("t7"), commandr("t2")]);
		await waitFor(() => assert.ok(document.querySelector('[data-hc-start="next"] [data-hc-next]') !== null));
		assert.ok(document.querySelector("[data-hc-inbox-stage]") !== null);
		assert.equal(document.querySelector("[data-hc-thread]"), null);
		assert.ok(document.querySelector('[data-hc-answer="refused"]') !== null);

		await page.user.click(close);
		await waitFor(() => assert.equal(document.querySelector('[data-hc-answer="refused"]'), null));
		show(4, [worker("t7"), commandr("t2")]);
		await shows("t2");
		assert.deepEqual(page.errors, []);
	});

	it("shows a failed answer with Close after its terminal leaves the list, and moves to Commandr after Close", async () => {
		const inboxQ: InboxQuestion = {
			id: QUESTION.id,
			session: "s1",
			digest: QUESTION.digest,
			summary: QUESTION.summary,
			questions: QUESTION.questions,
			freeText: true,
		};
		const { show } = await opened({
			agents: [worker("t7", inboxQ)],
			answer: async () => ({ result: "refused", why: "gone", reason: "" }),
		});
		const radio = await waitFor(() => {
			const el = document.querySelector<HTMLInputElement>('[data-hc-request] input[type="radio"]');
			assert.ok(el !== null);
			return el;
		});
		await page.user.click(radio);
		const send = document.querySelector<HTMLButtonElement>('[data-hc-decision="accept"]')!;
		await waitFor(() => assert.equal(send.disabled, false), { timeout: 2000 });
		await page.user.click(send);
		await waitFor(() => assert.ok(document.querySelector('[data-hc-inbox-question="t7"] output[data-tone="bad"]')));

		show(2, []);
		show(3, [commandr("t2")]);
		await waitFor(() => assert.ok(document.querySelector('[data-hc-start="next"] [data-hc-next]') !== null));
		const line = await waitFor(() => {
			const el = document.querySelector<HTMLElement>('[data-hc-missing-answers] [data-hc-answer="refused"]');
			assert.ok(el !== null);
			return el;
		});
		assert.ok(line.textContent?.includes("t7"));
		assert.ok(document.querySelector("[data-hc-inbox-stage]") !== null);
		assert.equal(document.querySelector("[data-hc-thread]"), null);

		const close = line.querySelector<HTMLButtonElement>("button");
		assert.ok(close !== null);
		await page.user.click(close);
		await waitFor(() => assert.equal(document.querySelector("[data-hc-missing-answers]"), null));
		show(4, [commandr("t2")]);
		await shows("t2");
		assert.deepEqual(page.errors, []);
	});

	it("keeps the thread arrived from when its field has focus and the first list fails or names another terminal", async () => {
		const meta = standInValue<ListMeta>({ kind: "reading" });
		const agents = standInRows("agents", ListedAgentOrder, []);
		const rows = standInRows("rows", ordered(Row, { key: ["key"], order: ["n"], direction: "desc" }), []);
		const live = standInValue<Head>({ ...UNREAD, link: "live", session: "s1", write: "yes", state: "idle" });
		const never = async () => assert.fail("nobody sends here");
		const served: StandIn = {
			serve: (host) => {
				const admit = () => constant(allow({}));
				host.serve(
					HcList,
					(_params, _principal, _admitted, self) => ({
						meta: meta.watch(self),
						agents: agents.list(self, "agents").value,
						again: async () => null,
						answer: never,
					}),
					{ admit },
				);
				host.serve(
					HcThread,
					(_params, _principal, _admitted, self) => ({
						head: live.watch(self),
						list: rows.list(self, "list", { first: 1 }).value,
						more: never,
						body: never,
						again: never,
						send: never,
						stop: never,
						answer: never,
					}),
					{ admit },
				);
			},
		};
		page = await pageStandIns(
			{ as: { person: ids.person("anna"), name: "Anna", owner: true }, serve: [agents, rows, served] },
			context,
		);
		let go: (next: ChatRoute) => void = () => {};
		function Harness() {
			const [value, setValue] = useState<ChatRoute>({ kind: "thread", address: "t5" });
			go = setValue;
			const stay = () => assert.fail("the page redirects nothing");
			return (
				<div data-test-route={value.kind}>
					<ChatView
						focus={null}
						path={[]}
						root={null}
						route={{ value, inner: [], go: stay, replace: stay } as never}
					/>
				</div>
			);
		}
		page.render(<Harness />);
		const beforeEl = await waitFor(() => {
			const el = document.querySelector<HTMLElement>('[data-hc-thread="t5"]');
			assert.ok(el !== null);
			return el;
		});
		go({ kind: "home" });
		await waitFor(() =>
			assert.equal(document.querySelector("[data-test-route]")?.getAttribute("data-test-route"), "home"),
		);
		const field = await box();
		field.focus();
		assert.equal(document.activeElement, field);

		meta.set({ kind: "failed", problem: { code: "no_core", text: "" } });
		await waitFor(() =>
			assert.equal(
				document.querySelector('[data-hc-start="noList"]')?.textContent,
				messages.in(undefined)("noList"),
			),
		);
		assert.ok(document.querySelector<HTMLElement>('[data-hc-thread="t5"]') === beforeEl);
		assert.equal(document.activeElement, field);

		agents.set([commandr("t1"), worker("t5")]);
		meta.set(metaOf(1));
		const next = await inLeft("[data-hc-next]");
		assert.ok(document.querySelector<HTMLElement>('[data-hc-thread="t5"]') === beforeEl);
		assert.equal(document.activeElement, field);

		await page.user.click(next);
		await shows("t1");
		assert.deepEqual(page.errors, []);
	});

	it("keeps the same thread element when moving from a thread to the start address of the same chat", async () => {
		const meta = standInValue<ListMeta>({ kind: "reading" });
		const agents = standInRows("agents", ListedAgentOrder, [commandr("t1")]);
		const rows = standInRows("rows", ordered(Row, { key: ["key"], order: ["n"], direction: "desc" }), []);
		const live = standInValue<Head>({ ...UNREAD, link: "live", session: "s1", write: "yes", state: "idle" });
		let againCount = 0;
		const never = async () => assert.fail("nobody sends here");
		const served: StandIn = {
			serve: (host) => {
				const admit = () => constant(allow({}));
				host.serve(
					HcList,
					(_params, _principal, _admitted, self) => ({
						meta: meta.watch(self),
						agents: agents.list(self, "agents").value,
						again: async () => {
							againCount += 1;
							return null;
						},
						answer: never,
					}),
					{ admit },
				);
				host.serve(
					HcThread,
					(_params, _principal, _admitted, self) => ({
						head: live.watch(self),
						list: rows.list(self, "list", { first: 1 }).value,
						more: never,
						body: never,
						again: never,
						send: never,
						stop: never,
						answer: never,
					}),
					{ admit },
				);
			},
		};
		page = await pageStandIns(
			{ as: { person: ids.person("anna"), name: "Anna", owner: true }, serve: [agents, rows, served] },
			context,
		);
		let go: (next: ChatRoute) => void = () => {};
		function Harness() {
			const [value, setValue] = useState<ChatRoute>({ kind: "thread", address: "t1" });
			go = setValue;
			const stay = () => assert.fail("the page redirects nothing");
			return (
				<div data-test-route={value.kind}>
					<button data-test-nav="" type="button">
						Nav
					</button>
					<ChatView
						focus={null}
						path={[]}
						root={null}
						route={{ value, inner: [], go: stay, replace: stay } as never}
					/>
				</div>
			);
		}
		page.render(<Harness />);
		const beforeEl = await waitFor(() => {
			const el = document.querySelector<HTMLElement>('[data-hc-thread="t1"]');
			assert.ok(el !== null);
			return el;
		});
		await waitFor(() => assert.ok(document.querySelector("[data-hc-inbox]") !== null));
		const nav = document.querySelector<HTMLElement>("[data-test-nav]")!;
		nav.focus();
		// Move to the start address before the first list has been read: the open thread must stay mounted.
		go({ kind: "home" });
		await waitFor(() =>
			assert.equal(document.querySelector("[data-test-route]")?.getAttribute("data-test-route"), "home"),
		);
		assert.ok(document.querySelector<HTMLElement>('[data-hc-thread="t1"]') === beforeEl);
		assert.equal(againCount, 0);
		assert.ok(document.activeElement === nav);

		// First good list confirms t1 is Commandr: still the same element, no extra read, focus untouched.
		meta.set(metaOf(1));
		await waitFor(() => assert.ok(document.querySelector('[data-hc-inbox] [data-hc-agent="t1"]') !== null));
		assert.ok(document.querySelector<HTMLElement>('[data-hc-thread="t1"]') === beforeEl);
		assert.equal(againCount, 0);
		assert.ok(document.activeElement === nav);

		// Confirm the page truly follows the start address now (empty t1 moves to the new Commandr).
		agents.set([commandr("t2")]);
		meta.set(metaOf(2));
		await shows("t2");
		assert.deepEqual(page.errors, []);
	});
});
