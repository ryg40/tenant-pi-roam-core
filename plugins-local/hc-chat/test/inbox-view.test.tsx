// Workers stand indented below their coordinator in rail and inbox, remote workers stay off the page, and open inbox
// questions share picks with the thread foot while keeping typed answers visible when a question is replaced or gone.
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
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
import { useHeld } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { useState } from "react";
import { UNREAD } from "../follow.ts";
import { Foot } from "../foot.tsx";
import { InboxView } from "../inbox-view.tsx";
import {
	HcList,
	HcTerminals,
	HcThread,
	type Head,
	type InboxAnswer,
	type InboxQuestion,
	type ListedAgent,
	ListedAgentOrder,
	type ListMeta,
	type Outcome,
	type Request,
	Row,
} from "../own.ts";
import { terminalPage } from "./terminal-page.ts";

const ANNA = ids.person("anna");
/** Only the full edition still has the files for the core beside its own: a core release puts them in their place. */
const IS_FULL = readdirSync(new URL("../", import.meta.url)).some((name) => name.includes(".core."));
/** The status of a list with these rows. */
const metaOf = (at: number, { length: count }: readonly ListedAgent[]): ListMeta => ({
	kind: "list",
	at: at as EpochMs,
	count,
	problem: null,
});

const QUESTION: InboxQuestion = {
	id: `req_${"a".repeat(32)}`,
	session: "s1",
	digest: "d".repeat(64),
	summary: "Which bed next?",
	questions: [
		{
			header: "Next",
			text: "Which bed next?",
			multi: false,
			options: [
				{ label: "Roses", description: "South border" },
				{ label: "Herbs", description: "Near kitchen" },
			],
			answer: "",
		},
	],
	freeText: true,
};

const QUESTION_2: InboxQuestion = {
	id: `req_${"b".repeat(32)}`,
	session: "s1",
	digest: "e".repeat(64),
	summary: "Which soil next?",
	questions: [
		{
			header: "Soil",
			text: "Which soil next?",
			multi: false,
			options: [
				{ label: "Loam", description: "Light mix" },
				{ label: "Peat", description: "Acidic mix" },
			],
			answer: "",
		},
	],
	freeText: true,
};

const requestFrom = (q: InboxQuestion): Request => ({
	id: q.id,
	rev: 1,
	item: "",
	digest: q.digest,
	kind: "question",
	summary: q.summary,
	tool: "",
	arg: "",
	argCut: false,
	questions: q.questions,
	decisions: ["accept"],
	freeText: q.freeText,
});

const agent = (address: string, extra: Partial<ListedAgent> = {}): ListedAgent => ({
	address,
	name: address,
	title: "",
	role: "worker",
	space: "garden",
	machine: "",
	program: "pi",
	takesText: true,
	state: "idle",
	waitsFor: "",
	order: 0,
	updatedAt: 500 as EpochMs,
	waitingSince: null,
	coordinator: "",
	question: null,
	...extra,
});

let page: PageStandIns;
afterEach(() => page.close(context));

function ThreadFoot({ address }: { readonly address: string }) {
	const thread = useHeld(HcThread, { address }, ["head", "list"]);
	return thread.kind === "ready" ? <Foot address={address} held={thread.held} /> : null;
}

async function opened(
	initial: readonly ListedAgent[],
	{
		onAnswer,
		threadHead,
		hasTerminals = false,
		person = ANNA,
		storage,
	}: {
		readonly onAnswer?: (args: InboxAnswer) => Promise<Outcome>;
		readonly threadHead?: Head;
		readonly hasTerminals?: boolean;
		readonly person?: typeof ANNA;
		readonly storage?: Record<string, string>;
	} = {},
) {
	const meta = standInValue(metaOf(1000, initial));
	const agents = standInRows("agents", ListedAgentOrder, initial);
	const head = standInValue<Head>(
		threadHead ?? { ...UNREAD, link: "live", session: "s1", write: "yes", state: "idle" },
	);
	const rows = standInRows("rows", ordered(Row, { key: ["key"], order: ["n"], direction: "desc" }), []);
	const show = (at: number, next: readonly ListedAgent[]) => {
		agents.set(next);
		meta.set(metaOf(at, next));
	};
	const answered: InboxAnswer[] = [];
	const served: StandIn = {
		serve: (host) => {
			const open = { admit: () => constant(allow({})) };
			host.serve(
				HcList,
				(_a, _b, _c, self) => ({
					meta: meta.watch(self),
					agents: agents.list(self, "agents").value,
					again: async () => null,
					answer: async (args) => {
						answered.push(args);
						return (await onAnswer?.(args)) ?? { result: "accepted", why: "bridge", reason: "" };
					},
				}),
				open,
			);
			host.serve(HcTerminals, () => ({ read: async () => [] }), open);
			host.serve(
				HcThread,
				(_a, _b, _c, self) => ({
					head: head.watch(self),
					list: rows.list(self, "list", { first: 1 }).value,
					more: async () => null,
					body: async () => null,
					again: async () => null,
					send: async () => ({ result: "accepted", why: "bridge", reason: "" }),
					stop: async () => ({ result: "accepted", why: "bridge", reason: "" }),
					answer: async () => ({ result: "accepted", why: "bridge", reason: "" }),
				}),
				open,
			);
		},
	};
	page = await pageStandIns(
		{
			as: { person, name: "Anna", owner: true },
			serve: [agents, rows, served],
			storage,
			...(hasTerminals && terminalPage),
		},
		context,
	);
	function Harness() {
		const [showThread, setShowThread] = useState(false);
		return (
			<>
				<button onClick={() => setShowThread((v) => !v)} type="button">
					Switch view
				</button>
				{showThread ? <ThreadFoot address="t1" /> : <InboxView open={null} person={person} />}
			</>
		);
	}
	page.render(threadHead === undefined ? <InboxView open={null} person={person} /> : <Harness />);
	return { show, answered };
}

describe("coordinator-worker grouping in rail and inbox", () => {
	it("places a worker below its coordinator in the coordinator's space with indentation", async () => {
		await opened([
			agent("t1", { name: "garden-coord", role: "coordinator", space: "garden", order: 0 }),
			agent("t2", { name: "garden-worker", role: "worker", space: "", coordinator: "t1", order: 1 }),
			agent("t3", { name: "garden-solo", role: "worker", space: "garden", order: 2 }),
		]);
		await waitFor(() => assert.ok(document.querySelector('[data-hc-inbox-stage] [data-hc-agent="t2"]') !== null));

		const orderIn = (scope: string) =>
			[...document.querySelectorAll<HTMLElement>(`${scope} [data-hc-agent]`)].map((link) => ({
				address: link.dataset.hcAgent,
				linked: link.closest("[data-linked]") !== null,
			}));

		const expected = [
			{ address: "t1", linked: false },
			{ address: "t2", linked: true },
			{ address: "t3", linked: false },
		];
		assert.deepEqual(orderIn("[data-hc-inbox]"), expected);
		assert.deepEqual(orderIn("[data-hc-inbox-stage]"), expected);
		assert.deepEqual(page.errors, []);
	});

	it("keeps remote workers off the page and counts only remote coordinators", async () => {
		await opened([
			agent("t1", { name: "garden-coord", role: "coordinator", space: "garden", order: 0 }),
			agent("box-b/t9", { name: "remote-coord", role: "coordinator", space: "", machine: "box-b", order: 1 }),
			agent("box-b/t2", {
				name: "remote-worker",
				role: "worker",
				space: "",
				machine: "box-b",
				coordinator: "box-b/t9",
				order: 2,
			}),
			agent("box-c/t3", { name: "lone-remote-worker", role: "worker", space: "", machine: "box-c", order: 3 }),
		]);
		await waitFor(() =>
			assert.ok(document.querySelector('[data-hc-inbox-stage] [data-hc-agent="box-b/t9"]') !== null),
		);

		assert.equal(document.querySelector('[data-hc-agent="box-b/t2"]') === null, true);
		assert.equal(document.querySelector('[data-hc-agent="box-c/t3"]') === null, true);
		assert.equal(document.querySelector('[data-machine="box-c"]') === null, true);
		const boxBlock = document.querySelector<HTMLElement>('[data-hc-inbox-stage] [data-machine="box-b"]');
		assert.ok(boxBlock !== null);
		assert.equal(boxBlock.querySelectorAll("[data-hc-agent]").length, 1);
		assert.deepEqual(page.errors, []);
	});
});

describe("the link of an agent", () => {
	it("goes to the chat, or to the terminal when this edition has no chat for its program", async () => {
		await opened(
			[
				agent("t1", { state: "blocked", waitsFor: "permission", waitingSince: 2 as EpochMs }),
				agent("t2", { program: "other", state: "blocked", waitsFor: "permission", waitingSince: 1 as EpochMs }),
			],
			{ hasTerminals: true },
		);
		const hrefs = (selector: string) =>
			[...document.querySelectorAll(selector)].map((link) => link.getAttribute("href") ?? "");
		await waitFor(() => assert.equal(hrefs("[data-hc-inbox-stage] [data-hc-agent]").length, 2));
		const chat = (address: string) => `/-/${address}?app=tenant.hc-chat.chat`;
		const other = IS_FULL ? chat("t2") : "/-/t2?app=tenant.hc-terminal.terminal";
		// The rail, then the inbox: the same page in both.
		for (const scope of ["[data-hc-inbox]", "[data-hc-inbox-stage]"])
			for (const [address, href] of [
				["t1", chat("t1")],
				["t2", other],
			] as const)
				assert.deepEqual(hrefs(`${scope} [data-hc-agent="${address}"]`), [href]);
		assert.deepEqual(hrefs("[data-hc-oldest-waiting]"), [other]);
		assert.deepEqual(hrefs("[data-hc-open-thread]").toSorted(), IS_FULL ? [chat("t1"), chat("t2")] : [chat("t1")]);
		assert.deepEqual(page.errors, []);
	});
});

describe("in-place inbox question card", () => {
	it("shares picks with the thread foot and sends the answer once with exact question metadata", async () => {
		const { answered } = await opened(
			[
				agent("t1", {
					name: "garden-coord",
					role: "coordinator",
					state: "blocked",
					waitsFor: "question",
					question: QUESTION,
				}),
			],
			{
				threadHead: {
					...UNREAD,
					link: "live",
					confirmed: true,
					session: "s1",
					write: "yes",
					state: "blocked",
					waitsFor: "question",
					requests: [requestFrom(QUESTION)],
				},
			},
		);
		const option = await page.screen.findByRole("radio", { name: /Roses/ });
		await page.user.click(option);

		// Open the thread foot and confirm the inbox pick carries over there.
		await page.user.click(page.screen.getByRole("button", { name: "Switch view" }));
		const threadOption = await page.screen.findByRole<HTMLInputElement>("radio", { name: /Roses/ });
		assert.equal(threadOption.checked, true);

		// Return to the inbox and send once.
		await page.user.click(page.screen.getByRole("button", { name: "Switch view" }));
		const send = await waitFor(() => {
			const el = document.querySelector<HTMLButtonElement>('[data-hc-decision="accept"]');
			assert.ok(el !== null);
			return el;
		});
		await waitFor(() => assert.equal(send.disabled, false), { timeout: 2000 });
		await page.user.click(send);
		await waitFor(() =>
			assert.equal(document.querySelector('[data-hc-inbox-question="t1"] output')?.getAttribute("data-tone"), "ok"),
		);
		assert.equal(answered.length, 1);
		assert.deepEqual(answered[0], {
			address: "t1",
			session: "s1",
			request: QUESTION.id,
			digest: QUESTION.digest,
			decision: "accept",
			answers: [{ question: 0, selected: ["Roses"], text: null }],
		});
		// Accepted answer closes the card so a second send cannot go out.
		assert.ok(document.querySelector('[data-hc-decision="accept"]') === null);
		assert.deepEqual(page.errors, []);
	});

	it("drops focus and keeps typed words visible when a question is replaced while focused", async () => {
		const { show } = await opened([
			agent("t1", {
				name: "garden-coord",
				role: "coordinator",
				state: "blocked",
				waitsFor: "question",
				question: QUESTION,
			}),
		]);
		const other = await waitFor(() => {
			const el = document.querySelector<HTMLTextAreaElement>("[data-hc-typed]");
			assert.ok(el !== null);
			return el;
		});
		await page.user.type(other, "Keep this draft");
		assert.ok(document.activeElement === other, "the focus is in the other field");

		show(2000, [
			agent("t1", {
				name: "garden-coord",
				role: "coordinator",
				state: "blocked",
				waitsFor: "question",
				question: QUESTION_2,
			}),
		]);

		await page.screen.findByText("Which soil next?");
		const nextOther = document.querySelector<HTMLTextAreaElement>("[data-hc-typed]")!;
		assert.equal(document.activeElement === nextOther, false);
		assert.equal(nextOther.value, "");
		await page.user.keyboard("extra");
		assert.equal(nextOther.value, "");

		const unsent = await waitFor(() => {
			const el = document.querySelector<HTMLElement>('[data-hc-unsent="unsent"]');
			assert.ok(el !== null);
			return el;
		});
		assert.match(unsent.textContent ?? "", /Keep this draft/);
		assert.match(unsent.textContent ?? "", /Which bed next\?/);
		assert.ok(unsent.querySelector("[data-hc-copy]") !== null);
		assert.ok(unsent.querySelector("[data-hc-unsent-drop]") !== null);
		assert.deepEqual(page.errors, []);
	});

	it("keeps a typed answer visible with Copy and Drop it after its question is gone or its terminal leaves", async () => {
		const { show } = await opened([
			agent("t1", {
				name: "garden-coord",
				role: "coordinator",
				state: "blocked",
				waitsFor: "question",
				question: QUESTION,
			}),
		]);
		const other = await waitFor(() => {
			const el = document.querySelector<HTMLTextAreaElement>("[data-hc-typed]");
			assert.ok(el !== null);
			return el;
		});
		await page.user.type(other, "Save for later");

		show(2000, [agent("t1", { name: "garden-coord", role: "coordinator", state: "idle", question: null })]);

		const onRow = await waitFor(() => {
			const el = document.querySelector<HTMLElement>('[data-hc-unsent="unsent"]');
			assert.ok(el !== null);
			return el;
		});
		assert.match(onRow.textContent ?? "", /Save for later/);
		assert.ok(onRow.querySelector("[data-hc-copy]") !== null);
		assert.ok(onRow.querySelector("[data-hc-unsent-drop]") !== null);

		// Terminal leaves the list: the kept answer stays visible in the missing-answers group with its terminal name.
		show(3000, []);

		const inMissing = await waitFor(() => {
			const el = document.querySelector<HTMLElement>("[data-hc-missing-answers]");
			assert.ok(el !== null);
			return el;
		});
		assert.match(inMissing.textContent ?? "", /Save for later/);
		assert.match(inMissing.textContent ?? "", /t1/);

		const drop = inMissing.querySelector<HTMLButtonElement>("[data-hc-unsent-drop]");
		assert.ok(drop !== null);
		await page.user.click(drop);
		await waitFor(() => assert.ok(document.querySelector("[data-hc-missing-answers]") === null));
		assert.deepEqual(page.errors, []);
	});

	it("shows no unsent block while an answer is on its way after its terminal leaves, and keeps not-known after an unknown receipt", async () => {
		const first = Promise.withResolvers<Outcome>();
		let calls = 0;
		const { show } = await opened(
			[
				agent("t1", {
					name: "garden-coord",
					role: "coordinator",
					state: "blocked",
					waitsFor: "question",
					question: QUESTION,
				}),
			],
			{
				onAnswer: async () => {
					calls += 1;
					return calls === 1 ? first.promise : { result: "accepted", why: "bridge", reason: "" };
				},
			},
		);
		const other = await waitFor(() => {
			const el = document.querySelector<HTMLTextAreaElement>("[data-hc-typed]");
			assert.ok(el !== null);
			return el;
		});
		await page.user.type(other, "Still sending");
		const send = document.querySelector<HTMLButtonElement>('[data-hc-decision="accept"]')!;
		await waitFor(() => assert.equal(send.disabled, false), { timeout: 2000 });
		await page.user.click(send);

		try {
			// Terminal leaves while the answer is on its way: no kept-answer block may appear.
			show(2000, []);
			await waitFor(() => assert.ok(document.querySelector('[data-hc-agent="t1"]') === null));
			assert.ok(document.querySelector("[data-hc-unsent]") === null);
			assert.ok(document.querySelector("[data-hc-missing-answers]") === null);

			// Unknown receipt arrives: block appears marked "unconfirmed" with Copy and Drop it.
			first.resolve({ result: "unconfirmed", why: "lost", reason: "" });
			const block = await waitFor(() => {
				const el = document.querySelector<HTMLElement>('[data-hc-missing-answers] [data-hc-unsent="unconfirmed"]');
				assert.ok(el !== null);
				return el;
			});
			assert.match(block.textContent ?? "", /Still sending/);
			assert.match(block.textContent ?? "", /Which bed next\?/);
			assert.match(block.textContent ?? "", /t1/);
			assert.ok(block.querySelector("[data-hc-copy]") !== null);
			assert.ok(block.querySelector("[data-hc-unsent-drop]") !== null);

			// Terminal returns with a new question: closing the notice and answering the next question keeps "unconfirmed".
			show(3000, [
				agent("t1", {
					name: "garden-coord",
					role: "coordinator",
					state: "blocked",
					waitsFor: "question",
					question: QUESTION_2,
				}),
			]);
			const closeBtn = await waitFor(() => {
				const el = document.querySelector<HTMLButtonElement>('[data-hc-answer="unconfirmed"] button');
				assert.ok(el !== null);
				return el;
			});
			await page.user.click(closeBtn);
			const choice = await waitFor(() => {
				const el = document.querySelector<HTMLInputElement>('input[data-hc-choice="0"]');
				assert.ok(el !== null);
				return el;
			});
			await page.user.click(choice);
			const send2 = document.querySelector<HTMLButtonElement>('[data-hc-decision="accept"]')!;
			await waitFor(() => assert.equal(send2.disabled, false), { timeout: 2000 });
			await page.user.click(send2);
			await waitFor(() =>
				assert.equal(
					document.querySelector('[data-hc-inbox-question="t1"] output')?.getAttribute("data-tone"),
					"ok",
				),
			);
			const kept = document.querySelector<HTMLElement>('[data-hc-unsent="unconfirmed"]');
			assert.ok(kept !== null);
			assert.match(kept.textContent ?? "", /Still sending/);
			assert.deepEqual(page.errors, []);
		} finally {
			first.resolve({ result: "refused", why: "gone", reason: "" });
		}
	});
});

describe("an answer that is not sent, after a reload", () => {
	const SEVERAL: InboxQuestion = { ...QUESTION, questions: [{ ...QUESTION.questions[0]!, multi: true }] };
	const asks = (question: InboxQuestion | null) => [
		agent("t1", { state: question === null ? "idle" : "blocked", waitsFor: "question", question }),
	];
	const field = () => page.screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Other answer" });
	const roses = () => page.screen.findByRole<HTMLInputElement>("checkbox", { name: /Roses/ });

	const stored = () => Object.fromEntries(Object.entries(window.localStorage));

	/** Closes a page after a pick and a typed text, and gives what the browser has stored. */
	async function written() {
		await opened(asks(SEVERAL));
		await page.user.click(await roses());
		await page.user.type(await field(), "And water them");
		const storage = stored();
		await page.close(context);
		return storage;
	}

	it("has its picks and its text again, and shows the text when the question is gone", async () => {
		const storage = await written();
		const { show, answered } = await opened(asks(SEVERAL), { storage });
		assert.equal((await roses()).checked, true);
		assert.equal((await field()).value, "And water them");
		show(2000, asks(null));
		const words = await waitFor(() => {
			const element = document.querySelector('[data-hc-unsent="unsent"] [data-hc-unsent-words]');
			assert.ok(element !== null);
			return element;
		});
		assert.equal(words.textContent, "And water them");
		assert.deepEqual(answered, []);
		assert.deepEqual(page.errors, []);
	});

	it("is not known when it was on its way, and does not go again", async () => {
		const receipt = Promise.withResolvers<Outcome>();
		const first = await opened(asks(SEVERAL), { onAnswer: () => receipt.promise });
		await page.user.click(await roses());
		await page.user.type(await field(), "And water them");
		const send = await page.screen.findByRole<HTMLButtonElement>("button", { name: "Send answer" });
		await waitFor(() => assert.equal(send.disabled, false), { timeout: 2000 });
		await page.user.click(send);
		await waitFor(() => assert.equal(first.answered.length, 1));
		const storage = stored();
		// The page waits for it at its close.
		receipt.resolve({ result: "unconfirmed", why: "lost", reason: "" });
		await page.close(context);

		const { answered } = await opened(asks(SEVERAL), { storage });
		assert.equal((await field()).value, "And water them");
		await page.screen.findByText(/It is not known if the answer went in/);
		assert.equal((await field()).matches(":disabled"), true);
		assert.equal(page.screen.queryByRole("button", { name: "Send answer" }) === null, true);
		assert.deepEqual(answered, []);
		assert.deepEqual(page.errors, []);
	});

	it("does not go when another tab changed it before the press, and goes as changed with the next press", async () => {
		const { answered } = await opened(asks(SEVERAL));
		const went = () => answered.map(({ answers }) => answers[0]?.text);
		await page.user.type(await field(), "Water them");
		const send = await page.screen.findByRole<HTMLButtonElement>("button", { name: "Send answer" });
		await waitFor(() => assert.equal(send.disabled, false), { timeout: 2000 });
		const [key, text] = Object.entries(stored()).find(([, value]) => value.includes("Water them"))!;
		window.localStorage.setItem(key, text.replace("Water them", "Cut them"));
		await page.user.click(send);
		assert.deepEqual(went(), []);

		// The browser tells of the other tab only now.
		window.dispatchEvent(new StorageEvent("storage", { key }));
		await waitFor(async () => assert.equal((await field()).value, "Cut them"));
		await page.user.click(send);
		await waitFor(() => assert.deepEqual(went(), ["Cut them"]));
		assert.deepEqual(page.errors, []);
	});

	it("does not show to another person of the same browser", async () => {
		const storage = await written();
		await opened(asks(SEVERAL), { storage, person: ids.person("ben") });
		assert.equal((await roses()).checked, false);
		assert.equal((await field()).value, "");
		assert.deepEqual(page.errors, []);
	});
});
