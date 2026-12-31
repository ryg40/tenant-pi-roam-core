// A handoff in Coding or Commandr keeps the chat, unsent messages and typed answers with the right agent.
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
import { ProjectChatView } from "../project-chat.tsx";
import type { ChatRoute } from "../route.ts";
import { terminalPage } from "./terminal-page.ts";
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
	takesText: true,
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

const metaOf = (at: number, count: number): ListMeta => ({ kind: "list", at: at as EpochMs, count, problem: null });

let page: PageStandIns;
afterEach(() => page.close(context));

/** The page at its start address, or with a project in Coding. */
async function opened({
	agents: initial = [commandr("t1")],
	requests = [],
	answer,
	again,
	project,
	storage,
}: {
	readonly project?: Parameters<typeof ProjectChatView>[0];
	readonly storage?: Record<string, string>;
	readonly agents?: readonly ListedAgent[];
	readonly requests?: Request[];
	readonly answer?: () => Promise<Outcome>;
	readonly again?: () => Promise<null>;
} = {}) {
	const meta = standInValue<ListMeta>(metaOf(1, initial.length));
	const agents = standInRows("agents", ListedAgentOrder, initial);
	const rows = standInRows("rows", ordered(Row, { key: ["key"], order: ["n"], direction: "desc" }), []);
	const live: Head = {
		...UNREAD,
		link: "live",
		confirmed: true,
		terminal: "1",
		session: "s1",
		write: "yes",
		state: "idle",
	};
	const t1 = standInValue<Head>(
		requests.length > 0 ? { ...live, state: "blocked", waitsFor: "question", requests } : live,
	);
	const idle = standInValue<Head>({ ...live, terminal: "2", session: "s2" });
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
					again: again ?? never,
					send: never,
					stop: never,
					answer: onAnswer,
				}),
				{ admit },
			);
		},
	};
	page = await pageStandIns(
		{
			as: { person: ids.person("anna"), name: "Anna", owner: true },
			serve: [agents, rows, served],
			storage,
			...(project && terminalPage),
		},
		context,
	);
	const stay = () => assert.fail("the page redirects nothing");
	const route = { value: { kind: "home" }, inner: [], go: stay, replace: stay } as const;
	if (project !== undefined) page.render(<ProjectChatView {...project} key={project.space} />);
	else
		page.render(
			<>
				<textarea aria-label="Outside field" data-outside="" />
				<ChatView focus={null} path={[]} root={null} route={route} />
			</>,
		);
	return {
		show: (at: number, next: ListedAgent[]) => {
			agents.set(next);
			meta.set(metaOf(at, next.length));
		},
		head: t1,
		idle,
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

describe("a handoff in the same project in Coding", () => {
	const first = { ...commandr("t1"), terminal: "1", space: "garden", current: true };
	const next = { ...first, name: "New", address: "t2", terminal: "2", before: first };
	const oldBox = () => chatStore(page.host, ids.person("anna"), first.address);
	const take = () => page.screen.findByRole<HTMLButtonElement>("button", { name: "Take it along" });

	it("keeps the open chat during a handoff, but a click on another project always opens it", async () => {
		const { show } = await opened({ project: first });
		const field = await box();
		show(2, [first, next]);
		await page.user.type(field, "Water them");
		field.blur();
		page.render(<ProjectChatView {...next} key={first.space} />);
		await page.screen.findByRole("button", { name: "Open the new chat" });
		assert.ok((await box()) === field, "the same field");
		page.render(<ProjectChatView {...next} key="house" space="house" before={undefined} />);
		await shows("t2");
		assert.equal((await box()).value, "");
		assert.equal(oldBox().read().draft.text, "Water them");
	});

	it("stays when a computer loses its link, then follows the new agent when the list is current", async () => {
		await opened({ project: first });
		const field = await box();
		page.render(<ProjectChatView {...next} current={false} key={first.space} />);
		await page.user.click(document.body);
		assert.ok((await box()) === field, "the same field");
		page.render(<ProjectChatView {...next} key={first.space} />);
		await shows("t2");
		assert.ok(document.querySelector("[data-hc-back]") === null, "no way back");
	});

	it("never offers a chat that hc gave to another project at the same address", async () => {
		const { head, idle, live } = await opened({ project: first });
		const lost = { link: "lost", state: "unknown", problem: { code: "no_core", text: "" } } as const;
		const field = await box();
		await page.user.type(field, "Water them");
		head.set({ ...live, ...lost });
		await page.screen.findByText("Disconnected");
		const current = { ...next, before: undefined };
		page.render(<ProjectChatView {...current} key={first.space} />);
		await page.screen.findByRole("button", { name: "Open the new chat" });
		assert.ok(document.activeElement === field);
		head.set({ ...live, terminal: "3", session: "s3" });
		await page.screen.findByText("Live");
		assert.ok(!field.isConnected);
		await shows("t2");
		assert.equal((await box()).value, "");
		assert.equal(oldBox().read().draft.text, "Water them");

		// This time the project has no coordinator, and nothing holds the box open.
		page.render(<ProjectChatView {...current} current={false} key={first.space} />);
		idle.set({ ...idle.value, ...lost });
		await page.screen.findByText("Disconnected");
		idle.set({ ...live, terminal: "4", session: "s4" });
		await waitFor(() => assert.ok(page.screen.queryByText("Disconnected") === null));
		assert.ok(document.querySelector("[data-hc-thread]") === null);
	});

	it("opens the terminal on a first refusal, not when a readable chat is refused during a handoff", async () => {
		const remote = { ...first, address: "laptop/t2", machine: "laptop", terminal: "2", space: "orchard" };
		const problem = { code: "other_machine", text: "" } as const;
		const read: Head = {
			...UNREAD,
			link: "live",
			terminal: "2",
			session: "s2",
			write: "other_machine",
			state: "idle",
			screen: { kind: "failed", problem },
		};
		const { head, idle } = await opened({
			project: remote,
			agents: [remote],
			again: async () => {
				idle.set(read);
				return null;
			},
		});
		idle.set(read);
		const readable = () => waitFor(() => assert.ok(document.querySelector("[data-hc-read-only]")));
		await readable();
		const original = page.history.url;
		// A refusal in midstream keeps the start; one on a new link clears it.
		for (const terminal of [read.terminal, ""]) {
			idle.set({ ...read, link: "refused", state: "unknown", terminal, problem });
			await page.screen.findByText("Disconnected");
			assert.equal(page.history.url, original);
			await page.user.click(page.screen.getByRole("button", { name: "Read again" }));
			await readable();
		}

		head.set({ ...UNREAD, link: "refused", problem: { code: "unsupported_agent", text: "" } });
		page.render(<ProjectChatView {...first} key={first.space} program="other" />);
		await page.screen.findByText("Disconnected");
		assert.equal(page.history.url, "/-/t1?app=tenant.hc-terminal.terminal");
	});

	it("disables Take it along for an old row, a read-only chat or a different terminal", async () => {
		const { idle } = await opened({ project: next });
		oldBox().keepDraft({ text: "Water them" }, { name: "Old", space: "garden", terminal: "1" });
		const button = await take();
		const enabled = () => waitFor(() => assert.equal(button.disabled, false));
		await enabled();
		for (const change of [{ current: false }, { terminal: "3" }]) {
			page.render(<ProjectChatView {...next} {...change} key={first.space} />);
			await page.user.click(button);
			assert.equal(button.disabled, true);
			page.render(<ProjectChatView {...next} key={first.space} />);
			await enabled();
		}
		idle.set({ ...idle.value, write: "no_record" });
		await waitFor(() => assert.ok(document.querySelector("[data-hc-read-only]")));
		assert.equal(button.disabled, true);
		assert.equal(oldBox().read().draft.text, "Water them");
	});

	it("offers a held message when the old terminal ends during a handoff", async () => {
		const { head, live } = await opened({ project: first });
		head.set({ ...live, confirmed: true, state: "working" });
		const old = oldBox();
		old.put({ id: "1", text: "Plant", session: "s1", turn: 1, at: Date.now() as EpochMs, outcome: null, held: "1" });
		await page.screen.findByText("Plant");
		page.render(<ProjectChatView {...next} key={first.space} />);
		await page.screen.findByRole("button", { name: "Open the new chat" });
		head.set({ ...live, link: "ended" });
		await shows("t2");
		assert.equal((await box()).value, "");
		assert.ok(page.screen.queryByText("Plant"));
		await page.user.click(await take());
		assert.equal((await box()).value, "Plant");
		assert.deepEqual(old.read().sends, []);
	});

	it("offers the text of a leader without a role when the next one leads, though nothing says who led before", async () => {
		const leader = { ...first, role: "" };
		const { head, live } = await opened({ project: leader });
		await page.user.type(await box(), "Water them");
		head.set({ ...live, link: "ended" });
		page.render(<ProjectChatView {...leader} address="t2" key={first.space} name="New" terminal="2" />);
		await shows("t2");
		assert.equal((await box()).value, "");
		assert.ok(page.screen.queryByText("Water them"));
		await page.user.click(await take());
		assert.equal((await box()).value, "Water them");
		assert.equal(oldBox().read().draft.text, "");
	});

	it("opens the new chat with the text after Resume, when the terminal had ended before the page opened", async () => {
		const { head } = await opened({ project: { ...first, ended: true } });
		head.set({ ...UNREAD, link: "refused", problem: { code: "no_terminal", text: "" } });
		oldBox().keepDraft({ text: "Water them" }, { name: "Old", space: "garden", terminal: "1" });
		await page.screen.findByText("Water them");
		page.render(<ProjectChatView {...next} key={first.space} />);
		await shows("t2");
		await page.user.click(await take());
		assert.equal((await box()).value, "Water them");
	});

	it("offers the text after a reload and a rollback, takes it once on request and leaves the upload and the send", async () => {
		await opened({ project: first });
		await page.user.type(await box(), "Water them");
		page.render(<ProjectChatView {...next} key={first.space} />);
		await page.user.click(await page.screen.findByRole("button", { name: "Open the new chat" }));
		await shows("t2");
		assert.equal((await box()).value, "");
		const storage = { ...window.localStorage };
		await page.close(context);
		await opened({ project: next, storage });
		await take();
		const third = { ...next, name: "Third", address: "t3", before: next };
		page.render(<ProjectChatView {...third} key={first.space} />);
		await shows("t3");
		page.render(<ProjectChatView {...next} key={first.space} />);
		await shows("t2");
		const old = oldBox();
		old.setDraft({ text: "Water them", adding: "picture" });
		old.put({ id: "1", text: "Earlier", session: "s1", turn: 1, at: Date.now() as EpochMs, outcome: null });
		await page.user.type(await box(), "First");
		await page.user.click(await take());
		assert.equal((await box()).value, "First\n\nWater them");
		assert.deepEqual(old.read().draft, { text: "", adding: "picture" });
		assert.equal(old.read().sends[0]?.text, "Earlier");
		assert.ok(page.screen.queryByRole("button", { name: "Take it along" }) === null, "no offer to take it along");
	});

	it("checks the text and terminal at the press, before a change in another tab reaches the page", async () => {
		await opened({ project: next });
		const old = oldBox();
		old.keepDraft({ text: "Water them" }, { name: "Old", space: "garden", terminal: "1" });
		const button = await take();
		await waitFor(() => assert.equal(button.disabled, false));
		old.setHome({ name: "Later", space: "garden", terminal: "3" });
		button.click();
		await waitFor(() => assert.equal(button.isConnected, false));
		assert.equal((await box()).value, "");
		assert.equal(old.read().draft.text, "Water them");

		old.setHome({ name: "Old", space: "garden", terminal: "1" });
		const again = await take();
		const sent = { id: "1", text: "Water them", session: "s1", turn: 1, at: Date.now() as EpochMs, outcome: null };
		old.send(sent, { isDraft: true, sent: undefined });
		again.click();
		await waitFor(() => assert.equal(again.isConnected, false));
		assert.equal((await box()).value, "");
		assert.deepEqual(old.read().sends, [sent]);
	});
});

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
		assert.equal(
			(await inLeft("[data-hc-unsent-words]")).textContent,
			`Plant the beds\n\nWater them\n\n[image: ${image}]`,
		);
		assert.equal((await inLeft("[data-hc-left-pictures]")).dataset.hcLeftPictures, "1");

		await page.user.click(await inLeft("[data-hc-drop]"));
		await shows("t2");
	});

	it("goes to the new Commandr from the inbox when focus is in a field outside this page", async () => {
		const { show } = await opened({ agents: [] });
		await waitFor(() => assert.ok(document.querySelector("[data-hc-inbox-stage]") !== null));
		const outside = document.querySelector<HTMLTextAreaElement>("[data-outside]")!;
		outside.focus();
		assert.ok(document.activeElement === outside, "the focus is outside");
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
		assert.ok(document.activeElement === field, "the focus is in the field");
		show(2, [commandr("t2")]);
		const next = await waitFor(() => {
			const el = document.querySelector<HTMLButtonElement>("[data-hc-start] [data-hc-next]");
			assert.ok(el !== null);
			return el;
		});
		assert.ok(document.querySelector("[data-hc-inbox-stage]") !== null);
		assert.ok(document.querySelector("[data-hc-thread]") === null, "no chat yet");
		assert.ok(document.activeElement === field, "the focus stays in the field");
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
			assert.ok(
				document.querySelector('[data-hc-start="left"] [data-hc-unsent]') === null,
				"nothing unsent on the left",
			);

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
			await waitFor(() =>
				assert.ok(document.querySelector('[data-hc-answer="unconfirmed"]') === null, "the answer is closed"),
			);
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
		assert.ok(document.querySelector("[data-hc-thread]") === null, "no chat yet");
		assert.ok(document.querySelector('[data-hc-answer="refused"]') !== null);

		await page.user.click(close);
		await waitFor(() =>
			assert.ok(document.querySelector('[data-hc-answer="refused"]') === null, "the answer is closed"),
		);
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
		assert.ok(document.querySelector("[data-hc-thread]") === null, "no chat yet");

		const close = line.querySelector<HTMLButtonElement>("button");
		assert.ok(close !== null);
		await page.user.click(close);
		await waitFor(() =>
			assert.ok(document.querySelector("[data-hc-missing-answers]") === null, "the line is closed"),
		);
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
		assert.ok(document.activeElement === field, "the focus is in the field");

		meta.set({ kind: "failed", problem: { code: "no_core", text: "" } });
		await waitFor(() =>
			assert.equal(
				document.querySelector('[data-hc-start="noList"]')?.textContent,
				messages.in(undefined)("noList"),
			),
		);
		assert.ok(document.querySelector<HTMLElement>('[data-hc-thread="t5"]') === beforeEl);
		assert.ok(document.activeElement === field, "the focus stays in the field");

		agents.set([commandr("t1"), worker("t5")]);
		meta.set(metaOf(1, 2));
		const next = await inLeft("[data-hc-next]");
		assert.ok(document.querySelector<HTMLElement>('[data-hc-thread="t5"]') === beforeEl);
		assert.ok(document.activeElement === field, "the focus stays in the field");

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
		meta.set(metaOf(1, 1));
		await waitFor(() => assert.ok(document.querySelector('[data-hc-inbox] [data-hc-agent="t1"]') !== null));
		assert.ok(document.querySelector<HTMLElement>('[data-hc-thread="t1"]') === beforeEl);
		assert.equal(againCount, 0);
		assert.ok(document.activeElement === nav);

		// Confirm the page truly follows the start address now (empty t1 moves to the new Commandr).
		agents.set([commandr("t2")]);
		meta.set(metaOf(2, 1));
		await shows("t2");
		assert.deepEqual(page.errors, []);
	});
});
