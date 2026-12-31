// A text that another plugin sends to a coordinator: one press is one message or none, a refusal leaves nothing behind, and
// a message that nobody knows of is not sent again. The chat is not on the page, except where a case says so.
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
	allow,
	constant,
	BACKGROUND_CONTEXT as context,
	type EpochMs,
	ordered,
	sleep,
} from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import {
	type PageStandIns,
	pageStandIns,
	type StandIn,
	standInRows,
	standInValue,
} from "@earendil-works/pi-roam/v1/testing/page";
import { useMe } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { chatStore } from "../chat-store.ts";
import type { SentSaid, ToCoordinators } from "../coordinator-contract.ts";
import { UNREAD } from "../follow.ts";
import {
	HcList,
	HcThread,
	type Head,
	type ListedAgent,
	ListedAgentOrder,
	type ListMeta,
	type Outcome,
	Row,
	type Sent,
	TEXT_MAX,
} from "../own.ts";
import { ThreadView } from "../thread-view.tsx";
import { CoordinatorSends, ToCoordinatorView } from "../to-coordinator.tsx";

const ANNA = ids.person("anna");
const TEXT = "\nBuild the page.  \n\nUse this prompt for it.\n";
const LIVE: Head = { ...UNREAD, link: "live", session: "s1", write: "yes", state: "idle", terminal: "1" };
/** The status of a list with these rows. */
const metaOf = (at: number, { length: count }: readonly ListedAgent[]): ListMeta => ({
	kind: "list",
	at: at as EpochMs,
	count,
	problem: null,
});
const ACCEPTED: Outcome = { result: "accepted", why: "bridge", reason: "" };
const LOST: Outcome = { result: "unconfirmed", why: "lost", reason: "" };
const agent = (address: string, space: string, change: Partial<ListedAgent> = {}): ListedAgent => ({
	address,
	name: `${space}-coordinator`,
	title: "",
	role: "coordinator",
	space,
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
	...change,
});

/** Shows once the page knows its person. */
const Known = () => (useMe()?.kind === "person" ? <p>The page knows who it is</p> : null);

let page: PageStandIns;
afterEach(() => page.close(context));

/** A page with a button that sends to `t1`. `answer`: what comes of each message. */
async function opened({ owner = true } = {}) {
	const head = standInValue<Head>(LIVE);
	const first = [agent("t1", "garden")];
	const agents = standInRows("agents", ListedAgentOrder, first);
	const meta = standInValue(metaOf(1, first));
	const show = (at: number, next: readonly ListedAgent[]) => {
		agents.set(next);
		meta.set(metaOf(at, next));
	};
	const rows = standInRows("rows", ordered(Row, { key: ["key"], order: ["n"], direction: "desc" }), []);
	const hc: { answer: Outcome | Promise<Outcome> } = { answer: ACCEPTED };
	const sent: Sent[] = [];
	const said: SentSaid[] = [];
	const other = async () => null;
	const served: StandIn = {
		serve: (host) => {
			const admit = () => constant(allow({}));
			host.serve(
				HcList,
				(_params, _principal, _admitted, self) => ({
					meta: meta.watch(self),
					agents: agents.list(self, "agents").value,
					again: other,
					answer: async () => assert.fail("nobody answers here"),
				}),
				{ admit },
			);
			host.serve(
				HcThread,
				(_params, _principal, _admitted, self) => ({
					head: head.watch(self),
					list: rows.list(self, "list", { first: 1 }).value,
					more: other,
					body: other,
					again: other,
					send: async (one) => {
						sent.push(one);
						return hc.answer;
					},
					stop: async () => assert.fail("nobody stops here"),
					answer: async () => assert.fail("nobody answers here"),
				}),
				{ admit },
			);
		},
	};
	page = await pageStandIns({ as: { person: ANNA, name: "Anna", owner }, serve: [agents, rows, served] }, context);
	const now: { to: ToCoordinators | undefined } = { to: undefined };
	const button = (
		<>
			<CoordinatorSends />
			<ToCoordinatorView>
				{(to) => {
					now.to = to;
					return to?.all.map(({ address, space, shut }) => (
						<span key={address}>{`${space}: ${shut ?? "takes one"}`}</span>
					));
				}}
			</ToCoordinatorView>
		</>
	);
	page.render(button);
	const press = (text = TEXT) => now.to?.send("t1", text, (one) => said.push(one));
	/** Presses the button, and gives what it says. */
	const send = async (text?: string) => {
		const before = said.length;
		press(text);
		await waitFor(() => assert.equal(said.length, before + 1));
		return said.at(-1)!;
	};
	if (owner) await page.screen.findByText("garden: takes one");
	return { hc, head, show, sent, said, now, press, send, button };
}

/** What each tab has of the chat. */
const store = () => chatStore(page.host, ANNA, "t1");
const EMPTY = { draft: { text: "" }, sends: [] };

describe("a press", () => {
	it("sends one message with exactly the text, and a second press meanwhile sends none", async () => {
		const { hc, sent, said, press, send } = await opened();
		const { promise, resolve } = Promise.withResolvers<Outcome>();
		hc.answer = promise;
		press();
		press();
		await waitFor(() =>
			assert.deepEqual(
				said.map(({ kind }) => kind),
				["refused"],
			),
		);
		await page.screen.findByText(/^garden: A message there is on its way/);
		assert.equal((await send()).kind, "refused");
		resolve(ACCEPTED);
		await waitFor(() => assert.equal(said.at(-1)?.kind, "sent"));
		assert.deepEqual(
			sent.map(({ session, text, when, to }) => ({ session, text, when, to })),
			[{ session: "s1", text: TEXT, when: undefined, to: "coordinator" }],
		);
		assert.deepEqual(store().read(), EMPTY);
		await page.screen.findByText("garden: takes one");
		assert.equal(said.length, 3);
		assert.match(said.at(-1)?.words ?? "", /garden/);
		assert.deepEqual(page.errors, []);
	});

	it("leaves the words that the person types meanwhile, also the same ones, in the box of the open chat", async () => {
		const { hc, sent, said, press, button } = await opened();
		page.render(
			<>
				<ThreadView address="t1" />
				{button}
			</>,
		);
		const box = await page.screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Message" });
		const { promise, resolve } = Promise.withResolvers<Outcome>();
		hc.answer = promise;
		press("By hand");
		await waitFor(() => assert.equal(sent.length, 1));
		await page.user.type(box, "By hand");
		resolve(ACCEPTED);
		await waitFor(() => assert.equal(said.at(-1)?.kind, "sent"));
		assert.deepEqual([box.value, store().read()], ["By hand", { draft: { text: "By hand" }, sends: [] }]);
		assert.deepEqual(page.errors, []);
	});
});

describe("a press whose button goes", () => {
	it("sends one message when it goes before the chat is read, and says so", async () => {
		const { head, sent, said, press } = await opened();
		head.set(UNREAD);
		press();
		page.render(<CoordinatorSends key="another page" />);
		assert.deepEqual([sent.length, said.length], [0, 0]);
		head.set(LIVE);
		await waitFor(() => assert.equal(said.length, 1));
		assert.deepEqual([said[0]?.kind, sent.map(({ text }) => text)], ["sent", [TEXT]]);
		assert.deepEqual(page.errors, []);
	});

	it("sends no second message when what sends it mounts again", async () => {
		const { hc, sent, said, press } = await opened();
		const { promise, resolve } = Promise.withResolvers<Outcome>();
		hc.answer = promise;
		press();
		await waitFor(() => assert.equal(sent.length, 1));
		page.render(<CoordinatorSends key="a new version" />);
		// Long enough for a second message.
		await sleep(200, context);
		resolve(ACCEPTED);
		await waitFor(() => assert.equal(said.length, 1));
		await sleep(200, context);
		assert.deepEqual([said.map(({ kind }) => kind), sent.length], [["sent"], 1]);
		assert.deepEqual(page.errors, []);
	});
});

describe("a refusal sends nothing and keeps nothing", () => {
	const heads: readonly (readonly [string, Partial<Head>, RegExp])[] = [
		["while the agent waits for an answer", { state: "blocked", waitsFor: "question" }, /Answer that first/],
		["while a command is on its way", { commandWaits: true }, /still on its way/],
		["when its terminal ended", { link: "ended", state: "unknown" }, /terminal ended/],
		["when the chat takes no text", { write: "guessed", guessed: true }, /takes no text/],
		["when the link to the chat is lost", { link: "lost", state: "unknown" }, /cannot be read/],
		["when another terminal has the address since the list", { terminal: "2" }, /no coordinator with this address/],
	];
	for (const [when, change, words] of heads)
		it(when, async () => {
			const { head, sent, send } = await opened();
			head.set({ ...LIVE, ...change });
			const { kind, words: said } = await send();
			assert.equal(kind, "refused");
			assert.match(said, words);
			assert.deepEqual([sent, store().read()], [[], EMPTY]);
			assert.deepEqual(page.errors, []);
		});

	it("when the list is read again while the chat opens, and another space has the address", async () => {
		const { head, show, sent, said, press } = await opened();
		head.set(UNREAD);
		press();
		show(2, [agent("t1", "shop")]);
		await page.screen.findByText("shop: takes one");
		assert.equal(said.length, 0);
		head.set(LIVE);
		await waitFor(() => assert.equal(said.length, 1));
		assert.equal(said[0]?.kind, "refused");
		assert.match(said[0]?.words ?? "", /garden.*no coordinator with this address/);
		assert.deepEqual([sent, store().read()], [[], EMPTY]);
		assert.deepEqual(page.errors, []);
	});

	it("when the text is too long in bytes, or empty", async () => {
		const { sent, send } = await opened();
		assert.match((await send("é".repeat(TEXT_MAX / 2 + 1))).words, /too long/);
		assert.match((await send(" \n")).words, /empty/);
		assert.deepEqual([sent, store().read()], [[], EMPTY]);
		assert.equal((await send("é".repeat(TEXT_MAX / 2))).kind, "sent");
		assert.deepEqual(page.errors, []);
	});

	it("when words of the person stand in the box, which stay", async () => {
		const { sent, send } = await opened();
		store().writeDraft({ text: "By hand" });
		await page.screen.findByText(/^garden: A text of yours/);
		assert.match((await send()).words, /A text of yours/);
		assert.deepEqual([sent, store().read()], [[], { draft: { text: "By hand" }, sends: [] }]);
		assert.deepEqual(page.errors, []);
	});

	it("when the bridge refuses: the next press can go", async () => {
		const { hc, sent, send } = await opened();
		hc.answer = { result: "refused", why: "bridge", reason: "the agent's input holds a draft" };
		const { kind, words } = await send();
		assert.equal(kind, "refused");
		assert.match(words, /garden.*the agent's input holds a draft/);
		assert.deepEqual(store().read(), EMPTY);
		hc.answer = ACCEPTED;
		assert.equal((await send()).kind, "sent");
		assert.equal(sent.length, 2);
		assert.deepEqual(page.errors, []);
	});
});

describe("a lost answer", () => {
	it("is unknown, stays above the box of the chat, and no press sends a second message", async () => {
		const { hc, sent, send, button } = await opened();
		hc.answer = LOST;
		assert.equal((await send()).kind, "unknown");
		hc.answer = ACCEPTED;
		assert.equal((await send()).kind, "refused");
		assert.equal(sent.length, 1);
		// The terminal is noted with it: after its end the list of chats still says whose it was.
		assert.deepEqual(store().home(), { terminal: "1", name: "garden-coordinator", space: "garden" });
		page.render(
			<>
				<ThreadView address="t1" />
				{button}
			</>,
		);
		await page.screen.findByRole("button", { name: "Send again" });
		const box = page.screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Message" });
		assert.deepEqual([box.value, sent.length], ["", 1]);
		assert.deepEqual(page.errors, []);
	});
});

describe("the coordinators", () => {
	it("are those of the list, and the usual one is that of the chat on the page, else the only one", async () => {
		const { show, now, button } = await opened();
		assert.equal(now.to?.usual, "t1");
		show(2, [
			agent("t1", "garden", { order: 2, state: "blocked" }),
			agent("t2", "shop", { order: 1 }),
			agent("t3", "shop", { role: "worker" }),
		]);
		await page.screen.findByText("shop: takes one");
		assert.deepEqual(
			now.to?.all.map(({ shut, ...one }) => ({ ...one, isShut: shut !== undefined })),
			[
				{ address: "t2", name: "shop-coordinator", space: "shop", isShut: false },
				{ address: "t1", name: "garden-coordinator", space: "garden", isShut: true },
			],
		);
		assert.equal(now.to?.usual, undefined);
		page.render(
			<>
				<ThreadView address="t1" />
				{button}
			</>,
		);
		await waitFor(() => assert.equal(now.to?.usual, "t1"));
		assert.deepEqual(page.errors, []);
	});

	it("leave out one whose chat can take no text", async () => {
		const { show, now } = await opened();
		const far = agent("laptop/t2", "shop", { machine: "laptop", takesText: false });
		show(2, [far, agent("t3", "orchard")]);
		await page.screen.findByText("orchard: takes one");
		assert.deepEqual(
			now.to?.all.map(({ address }) => address),
			["t3"],
		);
		show(3, [far]);
		await waitFor(() => assert.deepEqual(now.to?.all, []));
		assert.deepEqual(page.errors, []);
	});

	it("are not there for a person who is not an owner", async () => {
		const { now, button } = await opened({ owner: false });
		page.render(
			<>
				<Known />
				{button}
			</>,
		);
		await page.screen.findByText("The page knows who it is");
		assert.equal(now.to, undefined);
	});
});
