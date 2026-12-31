// A text that another plugin puts into the box of a chat: the words that stand there stay, nothing is sent, and a refusal
// changes nothing.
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
import { plugin, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import type { PutSaid } from "../box-contract.ts";
import { chatStore } from "../chat-store.ts";
import { UNREAD } from "../follow.ts";
import {
	HcList,
	HcTerminals,
	HcThread,
	type Head,
	type ListedAgent,
	ListedAgentOrder,
	type ListMeta,
	Row,
	type Terminal,
} from "../own.ts";
import { ThreadView } from "../thread-view.tsx";
import { ToBoxView } from "../to-box.tsx";

const ANNA = ids.person("anna");
const PROMPT = "\nSay the goal.\n\nThen the check.\n";
const LIVE: Head = {
	...UNREAD,
	link: "live",
	confirmed: true,
	session: "s1",
	write: "yes",
	state: "idle",
	terminal: "1",
};
const agent = (state: ListedAgent["state"]): ListedAgent => ({
	address: "t1",
	name: "worker-1",
	title: "",
	role: "worker",
	space: "demo",
	machine: "",
	program: "pi",
	takesText: true,
	state,
	waitsFor: "",
	order: 0,
	updatedAt: null,
	waitingSince: null,
	coordinator: "",
	question: null,
});
const META: ListMeta = { kind: "list", at: 1 as EpochMs, count: 1, problem: null };

/** Whether the chat is on the page. */
const Shows = plugin("tenant.test").pageSlot<boolean>("shows", { initial: true });

let page: PageStandIns;
afterEach(() => page.close(context));

/** The chat of `t1` beside a button that puts `PROMPT` into its box. */
async function opened() {
	const head = standInValue<Head>(LIVE);
	const meta = standInValue<ListMeta>(META);
	const agents = standInRows("agents", ListedAgentOrder, [agent("idle")]);
	const rows = standInRows("rows", ordered(Row, { key: ["key"], order: ["n"], direction: "desc" }), []);
	const hc: { known: Terminal[] } = { known: [{ address: "t1", terminal: "1", ended: false }] };
	const sent: string[] = [];
	const said: PutSaid[] = [];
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
			host.serve(HcTerminals, () => ({ read: async () => hc.known }), { admit });
			host.serve(
				HcThread,
				(_params, _principal, _admitted, self) => ({
					head: head.watch(self),
					list: rows.list(self, "list", { first: 1 }).value,
					more: other,
					body: other,
					again: other,
					send: async ({ text }) => {
						sent.push(text);
						return { result: "unconfirmed", why: "lost", reason: "" };
					},
					stop: async () => assert.fail("nobody stops here"),
					answer: async () => assert.fail("nobody answers here"),
				}),
				{ admit },
			);
		},
	};
	page = await pageStandIns(
		{ as: { person: ANNA, name: "Anna", owner: true }, serve: [agents, rows, served] },
		context,
	);
	function Page() {
		const [shows, setShows] = usePageSlot(Shows);
		return (
			<>
				{shows ? <ThreadView address="t1" /> : null}
				<button onClick={() => setShows(false)} type="button">
					Leave
				</button>
				<ToBoxView>
					{(box) => (
						<button onClick={() => box?.put(PROMPT, (one) => said.push(one))} type="button">
							{`Put in ${box?.chat}`}
						</button>
					)}
				</ToBoxView>
			</>
		);
	}
	page.render(<Page />);
	const box = await page.screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Message" });
	const press = async (name: string) => page.user.click(await page.screen.findByRole("button", { name }));
	/** Presses the button, and gives what it says. */
	const put = async () => {
		const before = said.length;
		await press("Put in worker-1");
		await waitFor(() => assert.equal(said.length, before + 1));
		return said.at(-1)!;
	};
	return { hc, head, meta, agents, sent, said, box, press, put };
}

/** What a page that opens later has of the chat. */
const stored = () => chatStore({ ...page.host }, ANNA, "t1").read();

describe("a text for the box of the chat that shows", () => {
	it("stands below the words that are there, one time, in every tab, and is not sent", async () => {
		const { sent, box, put } = await opened();
		await page.user.type(box, "By hand");
		assert.equal((await put()).isIn, true);
		const both = "By hand\n\nSay the goal.\n\nThen the check.";
		await waitFor(() => assert.equal(box.value, both));
		assert.equal(stored().draft.text, both);
		assert.equal((await put()).isIn, true);
		assert.deepEqual([stored(), sent], [{ draft: { text: both }, sends: [] }, []]);
		assert.deepEqual(page.errors, []);
	});

	it("is refused, and nothing changes: an agent that waits, a full storage, a message that is not settled", async () => {
		const { head, sent, box, press, put } = await opened();
		await page.user.type(box, "By hand");
		const before = stored();
		head.set({ ...LIVE, state: "blocked", waitsFor: "question" });
		await page.screen.findByText("Waits for an answer", { selector: "[data-hc-waits] *" });
		assert.match((await put()).words, /“worker-1”.* waited for an answer/);
		assert.deepEqual([box.value, stored()], ["By hand", before]);
		head.set(LIVE);
		await waitFor(() => assert.ok(document.querySelector("[data-hc-waits]") === null));

		for (let nth = 0, size = 4_000_000; size >= 1; nth++) {
			try {
				window.localStorage.setItem(`other${nth}`, "x".repeat(size));
			} catch {
				size = Math.floor(size / 4);
			}
		}
		assert.match((await put()).words, /no room/);
		assert.deepEqual([box.value, stored()], ["By hand", before]);
		for (const key of Object.keys(window.localStorage))
			if (key.startsWith("other")) window.localStorage.removeItem(key);

		await press("Send");
		await page.screen.findByRole("button", { name: "Send again" });
		const open = stored();
		assert.match((await put()).words, /not known/);
		assert.deepEqual([stored(), sent], [open, ["By hand"]]);
		assert.deepEqual(page.errors, []);
	});
});

describe("a text without the name of a chat", () => {
	it("goes to the chat that shows, not to the one used last when its page folds", async (test) => {
		await opened();
		// The page of this test draws nothing: `hidden` stands for what a browser does not draw, and `looks` for a new size.
		const looks: (() => void)[] = [];
		class Sized {
			constructor(onSize: ResizeObserverCallback) {
				looks.push(() => onSize([], this));
			}
			observe() {}
			unobserve() {}
			disconnect() {}
		}
		window.ResizeObserver = Sized;
		Element.prototype.checkVisibility = function () {
			return this.closest("[hidden]") === null;
		};
		test.after(() => Reflect.deleteProperty(Element.prototype, "checkVisibility"));
		const said: PutSaid[] = [];
		const both = (isFolded: boolean) => (
			<>
				<ThreadView address="t1" name="Left" />
				<aside hidden={isFolded}>
					<ThreadView address="t2" name="Beside" />
				</aside>
				<ToBoxView>
					{(box) => (
						<button onClick={() => box?.put(PROMPT, (one) => said.push(one))} type="button">
							{`Put in ${box?.chat}`}
						</button>
					)}
				</ToBoxView>
			</>
		);
		page.render(both(false));
		const beside = await waitFor(() => {
			const box = document.querySelector<HTMLTextAreaElement>("[data-hc-thread=t2] textarea");
			assert.ok(box);
			return box;
		});
		await page.user.type(beside, "By hand");
		await page.screen.findByRole("button", { name: "Put in Beside" });
		page.render(both(true));
		await waitFor(() => assert.ok(beside.closest("[hidden]") !== null));
		for (const look of looks) look();
		await page.user.click(await page.screen.findByRole("button", { name: "Put in worker-1" }));
		assert.match(said[0]?.words ?? "", /worker-1/);
		assert.deepEqual([stored().draft.text, beside.value], [PROMPT.trim(), "By hand"]);
		assert.deepEqual(page.errors, []);
	});
});

describe("a text for the chat of one agent", () => {
	it("goes to its box and to no other one that was used last, and is refused when that chat was not open", async () => {
		await opened();
		const said: PutSaid[] = [];
		const to = (address: string) => (
			<ToBoxView address={address}>
				{(box) => (
					<button onClick={() => box?.put(PROMPT, (one) => said.push(one))} type="button">
						{`Put in ${address}`}
					</button>
				)}
			</ToBoxView>
		);
		page.render(
			<>
				<ThreadView address="t1" />
				<ThreadView address="t2" />
				{to("t1")}
				{to("t3")}
			</>,
		);
		const boxes = await waitFor(() => {
			const found = page.screen.getAllByRole<HTMLTextAreaElement>("textbox", { name: "Message" });
			assert.equal(found.length, 2);
			return found;
		});
		await page.user.type(boxes[1]!, "By hand");
		await page.user.click(page.screen.getByRole("button", { name: "Put in t1" }));
		await page.user.click(page.screen.getByRole("button", { name: "Put in t3" }));
		assert.deepEqual(
			said.map(({ isIn }) => isIn),
			[true, false],
		);
		assert.deepEqual([stored().draft.text, boxes[1]!.value], [PROMPT.trim(), "By hand"]);
		assert.deepEqual(page.errors, []);
	});
});

describe("a text for a chat that the person left", () => {
	it("goes in when its agent is there, and not when it waits, is gone, or another terminal has the address", async () => {
		const { hc, meta, agents, sent, press, put } = await opened();
		await press("Leave");
		agents.set([agent("blocked")]);
		assert.equal((await put()).isIn, false);
		agents.set([]);
		meta.set({ ...META, count: 0 });
		assert.equal((await put()).isIn, false);
		meta.set(META);
		agents.set([agent("working")]);
		const { known } = hc;
		// A new core of hc counts from `t1` again: the list alone cannot tell.
		hc.known = [{ address: "t1", terminal: "2", ended: false }];
		assert.equal((await put()).isIn, false);
		assert.deepEqual(stored(), { draft: { text: "" }, sends: [] });
		hc.known = known;
		assert.equal((await put()).isIn, true);
		assert.deepEqual([stored().draft.text, sent], [PROMPT.trim(), []]);
		// No chat shows that could note it later.
		assert.equal(chatStore(page.host, ANNA, "t1").home()?.terminal, "1");
		assert.deepEqual(page.errors, []);
	});

	it("waits for the rows of the list, which come after its status", async () => {
		const { agents, said, press } = await opened();
		await press("Leave");
		agents.set([]);
		await press("Put in worker-1");
		// Long enough for a page that does not wait.
		await sleep(200, context);
		assert.equal(said.length, 0);
		agents.set([agent("idle")]);
		await waitFor(() => assert.equal(said.length, 1));
		assert.deepEqual([said[0]?.isIn, stored().draft.text], [true, PROMPT.trim()]);
		assert.deepEqual(page.errors, []);
	});
});
