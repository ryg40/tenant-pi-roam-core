// A request that comes with other words under the same `id` is a new one for the owner: it takes no pick and no press that
// was meant for the words before.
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
import { slotOf } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { UNREAD } from "../follow.ts";
import { BoxesSlot, targetOf } from "../open-box.ts";
import {
	HcList,
	HcTerminals,
	HcThread,
	type Head,
	type ListedAgent,
	ListedAgentOrder,
	type ListMeta,
	type Request,
	Row,
} from "../own.ts";
import { ThreadView } from "../thread-view.tsx";
import { ASKED, waiting } from "./waiting-request.tsx";

const question = (rev: number, labels: readonly string[], freeText = false): Request => ({
	...ASKED,
	rev,
	kind: "question",
	decisions: ["accept"],
	freeText,
	questions: [
		{
			header: "",
			text: "What now?",
			multi: false,
			options: labels.map((label) => ({ label, description: "" })),
			answer: "",
		},
	],
});

let page: PageStandIns;
afterEach(() => page.close(context));

describe("a request with other words under the same id", () => {
	it("drops the picks of a question", async () => {
		const shown = await waiting(question(1, ["Keep the data", "Delete the data"]));
		const { button, sent, replace, takesPress } = shown;
		page = shown.page;
		await page.user.click(await page.screen.findByRole("radio", { name: "Keep the data" }));
		await takesPress("Send answer");
		replace(question(2, ["Delete everything", "Keep the data"]));
		await page.screen.findByText("Delete everything");
		assert.equal(page.screen.queryAllByRole("radio", { checked: true }).length, 0);
		assert.equal((await button("Send answer")).disabled, true);
		await page.user.click(await page.screen.findByRole("radio", { name: "Keep the data" }));
		await takesPress("Send answer");
		await page.user.click(await button("Send answer"));
		assert.deepEqual(
			sent.map(({ rev, answers }) => [rev, answers[0]?.selected]),
			[[2, ["Keep the data"]]],
		);
		assert.deepEqual(page.errors, []);
	});
});

describe("the always-open Other field of a single-select question", () => {
	it("replaces a picked radio option and sends only the typed answer", async () => {
		const shown = await waiting(question(1, ["Keep the data", "Delete the data"], true));
		const { button, sent, takesPress } = shown;
		page = shown.page;
		await page.user.click(await page.screen.findByRole("radio", { name: "Keep the data" }));
		await page.user.type(await page.screen.findByRole("textbox", { name: "Other answer" }), "Wait first");
		assert.equal(page.screen.queryAllByRole("radio", { checked: true }).length, 0);
		await takesPress("Send answer");
		await page.user.click(await button("Send answer"));
		assert.deepEqual(
			sent.map(({ answers }) => [answers[0]?.selected, answers[0]?.text]),
			[[[], "Wait first"]],
		);
		assert.deepEqual(page.errors, []);
	});

	it("keeps typed text in the field when a radio option is picked over it", async () => {
		const shown = await waiting(question(1, ["Keep the data", "Delete the data"], true));
		const { button, sent, takesPress } = shown;
		page = shown.page;
		const other = await page.screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Other answer" });
		await page.user.type(other, "Draft words");
		await page.user.click(await page.screen.findByRole("radio", { name: "Keep the data" }));
		assert.equal(other.value, "Draft words");
		await takesPress("Send answer");
		await page.user.click(await button("Send answer"));
		assert.deepEqual(
			sent.map(({ answers }) => [answers[0]?.selected, answers[0]?.text]),
			[[["Keep the data"], null]],
		);
		assert.deepEqual(page.errors, []);
	});

	it("keeps typed words visible when the question stops taking answers", async () => {
		const shown = await waiting(question(1, ["Keep the data", "Delete the data"], true));
		page = shown.page;
		const other = await waitFor(() => {
			const el = document.querySelector<HTMLTextAreaElement>("[data-hc-typed]");
			assert.ok(el !== null);
			return el;
		});
		await page.user.type(other, "Keep when read-only");
		shown.replace({ ...question(1, ["Keep the data", "Delete the data"], false), decisions: [] });
		await waitFor(() => assert.ok(document.querySelector("[data-hc-typed]") === null));
		const block = await waitFor(() => {
			const el = document.querySelector<HTMLElement>('[data-hc-unsent="unsent"]');
			assert.ok(el !== null);
			return el;
		});
		assert.match(block.textContent ?? "", /Keep when read-only/);
		assert.match(block.textContent ?? "", /What now\?/);
		assert.ok(block.querySelector("[data-hc-copy]") !== null);
		assert.ok(block.querySelector("[data-hc-unsent-drop]") !== null);
		assert.deepEqual(page.errors, []);
	});
});

describe("a question whose agent is not in front any more", () => {
	const GUESS: Partial<Head> = { confirmed: false, guessed: true, session: "", write: "guessed" };
	/** The chat before, and what its head says then. */
	const gone: readonly [string, Partial<Head>, Partial<Head>][] = [
		// A chat found by a guess stays one: only the word on the agent tells that a shell is in front.
		["no agent runs there", GUESS, { write: "unsupported_agent", state: "unknown" }],
		["the agent there names no session", {}, { confirmed: false, write: "no_record", state: "idle" }],
	];
	for (const [when, before, head] of gone)
		it(`asks for nothing when ${when}, and keeps the typed words in sight`, async () => {
			const asked = question(1, ["Keep the data", "Delete the data"], true);
			const shown = await waiting(asked);
			page = shown.page;
			await page.user.type(await page.screen.findByRole("textbox", { name: "Other answer" }), "Wait first");
			// The file of the session still has the call.
			const requests = [{ ...asked, rev: 2, decisions: [], freeText: false }];
			shown.change({ ...before, requests });
			await waitFor(() => assert.ok(document.querySelector("[data-hc-typed]") === null));
			assert.ok(document.querySelector("[data-hc-waits]") !== null);
			shown.change({ ...head, waitsFor: "" });
			await waitFor(() => assert.ok(document.querySelector("[data-hc-waits]") === null));
			assert.ok(page.screen.queryByText("Delete the data") === null);
			assert.ok(page.screen.queryByText("Wait first") !== null);
			assert.deepEqual(page.errors, []);
		});

	it("leads only to the terminal while an agent waits there without a name, and says after it why the box is away", async () => {
		const shown = await waiting(question(1, ["Keep the data", "Delete the data"]));
		page = shown.page;
		await page.screen.findByText("Delete the data");
		const waits = () => document.querySelector("[data-hc-waits]");
		const box = () => document.querySelector("[data-hc-read-only]");
		const leadsToTerminal = () =>
			page.screen
				.queryAllByRole("link")
				.some((link) => link.getAttribute("href") === "/-/t1?app=tenant.hc-terminal.terminal");
		// The question is of the agent before, and the wait of the one that is there now.
		shown.change({ confirmed: false, write: "no_record", waitsFor: "permission", note: "Which bed?" });
		await waitFor(() => assert.ok(page.screen.queryByText("Delete the data") === null));
		assert.ok(waits() !== null);
		assert.ok(page.screen.queryByText("Which bed?") === null);
		assert.ok(box() === null, "no other step beside it");
		assert.ok(leadsToTerminal());
		shown.change({ state: "idle", waitsFor: "", note: "" });
		await waitFor(() => assert.ok(box() !== null));
		assert.ok(waits() === null);
		assert.ok(leadsToTerminal());
		assert.deepEqual(page.errors, []);
	});
});

describe("focus after answering with two open chats on one page", () => {
	it("leaves focus and open-box target on the second chat after answering in the second chat", async () => {
		const makeAgent = (address: string): ListedAgent => ({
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
		});
		const meta = standInValue<ListMeta>({ kind: "list", at: 1000 as EpochMs, count: 2, problem: null });
		const agents = standInRows("agents", ListedAgentOrder, [makeAgent("t1"), makeAgent("t2")]);
		const rows = standInRows("rows", ordered(Row, { key: ["key"], order: ["n"], direction: "desc" }), []);
		const head1 = standInValue<Head>({
			...UNREAD,
			link: "live",
			confirmed: true,
			session: "s1",
			write: "yes",
			state: "idle",
			terminal: "1",
		});
		const head2 = standInValue<Head>({
			...UNREAD,
			link: "live",
			confirmed: true,
			session: "s2",
			write: "yes",
			state: "blocked",
			waitsFor: "question",
			terminal: "2",
			requests: [question(1, ["Keep the data", "Delete the data"], true)],
		});
		const ok = async () => ({ result: "accepted", why: "bridge", reason: "" }) as const;
		const served: StandIn = {
			serve: (host) => {
				const admit = () => constant(allow({}));
				host.serve(
					HcList,
					(_a, _b, _c, self) => ({
						meta: meta.watch(self),
						agents: agents.list(self, "agents").value,
						again: async () => null,
						answer: ok,
					}),
					{ admit },
				);
				host.serve(HcTerminals, () => ({ read: async () => [] }), { admit });
				host.serve(
					HcThread,
					({ address }, _b, _c, self) => ({
						head: (address === "t1" ? head1 : head2).watch(self),
						list: rows.list(self, "list", { first: 1 }).value,
						more: async () => null,
						body: async () => null,
						again: async () => null,
						send: ok,
						stop: ok,
						answer: ok,
					}),
					{ admit },
				);
			},
		};
		page = await pageStandIns(
			{ as: { person: ids.person("anna"), name: "Anna", owner: true }, serve: [agents, rows, served] },
			context,
		);
		page.render(
			<>
				<ThreadView address="t1" />
				<ThreadView address="t2" />
			</>,
		);
		const choice = await waitFor(() => {
			const el = document.querySelector<HTMLInputElement>('[data-hc-thread="t2"] input[data-hc-choice="0"]');
			assert.ok(el !== null);
			return el;
		});
		await page.user.click(choice);
		const send = document.querySelector<HTMLButtonElement>('[data-hc-thread="t2"] [data-hc-decision="accept"]')!;
		await waitFor(() => assert.equal(send.disabled, false), { timeout: 2000 });
		send.focus();
		await page.user.click(send);
		await waitFor(() =>
			assert.equal(
				document.querySelector('[data-hc-thread="t2"] [data-hc-request] output')?.getAttribute("data-tone"),
				"ok",
			),
		);
		head2.set({
			...UNREAD,
			link: "live",
			confirmed: true,
			session: "s2",
			write: "yes",
			state: "working",
			terminal: "2",
			requests: [],
		});
		await waitFor(() => assert.ok(document.querySelector('[data-hc-thread="t2"] [data-hc-request]') === null));
		await waitFor(() => assert.equal((document.activeElement as HTMLElement | null)?.dataset.hcThread, "t2"));
		assert.equal(targetOf(slotOf(page.host, BoxesSlot).read())?.address, "t2");
		assert.deepEqual(page.errors, []);
	});
});
