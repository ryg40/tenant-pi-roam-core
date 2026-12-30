// A text of another plugin that waits for the box does not go to the agent a second time, and a late answer writes no words
// over words, whatever the other tabs of the browser did meanwhile.
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import {
	allow,
	constant,
	BACKGROUND_CONTEXT as context,
	defineFacet,
	type EpochMs,
	ordered,
} from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import {
	type PageStandIns,
	pageStandIns,
	type StandIn,
	standInRows,
	standInValue,
} from "@earendil-works/pi-roam/v1/testing/page";
import { command, plugin, useHeld, useHost, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { chatStore } from "../chat-store.ts";
import { Send } from "../composer.tsx";
import { dropChat } from "../draft.ts";
import { UNREAD } from "../follow.ts";
import { Foot } from "../foot.tsx";
import { HcThread, type Head, type Outcome, Row } from "../own.ts";

/** As another plugin declares it (docs/for-plugins.md). */
const Offer = plugin("tenant.hc-chat").pageSlot<readonly string[]>("offer", { initial: [] });
const ANNA = ids.person("anna");
const OFFERED = ["Fix test", "Write notes"];

function Page() {
	const thread = useHeld(HcThread, { address: "t1" }, ["head", "list"]);
	const [, setOffer] = usePageSlot(Offer, "t1");
	const host = useHost();
	return thread.kind === "ready" ? (
		<>
			<button onClick={() => setOffer(OFFERED)} type="button">
				Offer
			</button>
			<button onClick={() => dropChat(host, ANNA, "t1")} type="button">
				Drop
			</button>
			<Foot address="t1" held={thread.held} />
		</>
	) : null;
}

let page: PageStandIns;
afterEach(async () => {
	mock.restoreAll();
	await page.close(context);
});

const DONE: Outcome = { result: "accepted", why: "bridge", reason: "" };

/** The chat, with `send` for its sends. `sent` gets their texts. `before` runs before the page shows. */
async function chat(send: (nth: number) => Outcome | Promise<Outcome>, before = () => {}) {
	const head = standInValue<Head>({ ...UNREAD, link: "live", session: "s1", write: "yes", state: "idle" });
	const rows = standInRows("rows", ordered(Row, { key: ["key"], order: ["n"], direction: "desc" }), []);
	const sent: string[] = [];
	const thread: StandIn = {
		serve: (host) =>
			host.serve(
				HcThread,
				(_params, _principal, _admitted, self) => ({
					head: head.watch(self),
					list: rows.list(self, "list", { first: 1 }).value,
					more: async () => null,
					body: async () => null,
					again: async () => null,
					send: async ({ text }) => send(sent.push(text)),
					stop: async () => DONE,
					answer: async () => DONE,
				}),
				{ admit: () => constant(allow({})) },
			),
	};
	const keys = { name: "hc-chat", facet: defineFacet((_host, self) => command(self, Send)) };
	page = await pageStandIns(
		{ as: { person: ANNA, name: "Anna", owner: true }, serve: [rows, thread], facets: [keys] },
		context,
	);
	before();
	page.render(<Page />);
	const box = await page.screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Message" });
	const press = async (name: string) => page.user.click(await page.screen.findByRole("button", { name }));
	const shows = (text: string) => waitFor(() => assert.equal(box.value, text));
	return { head, rows, sent, box, press, shows };
}

/** jsdom has no Web Locks. Run each claim on its own turn, including both views' claims. */
function withLocks() {
	Object.defineProperty(navigator, "locks", {
		value: { request: (_key: string, take: () => void) => Promise.resolve().then(take) },
	});
}

describe("send after this turn", () => {
	it("keeps the next draft writable throughout a release", async () => {
		const receipt = Promise.withResolvers<Outcome>();
		const { head, sent, box, press, shows } = await chat(() => receipt.promise, withLocks);
		head.set({ ...head.value, terminal: "100", confirmed: true, state: "working" });
		await page.user.type(box, "Water them");
		await press("Send after this turn");
		await shows("");
		await page.user.type(box, "Plant");
		head.set({ ...head.value, state: "done" });
		await waitFor(() => assert.deepEqual(sent, ["Water them"]));
		await page.screen.findByText("Sending…");
		await page.user.type(box, " the beds");
		await shows("Plant the beds");
		receipt.resolve(DONE);
		await waitFor(() => assert.deepEqual(otherTab().reads().sends, []));
		await shows("Plant the beds");
		assert.deepEqual(page.errors, []);
	});

	it("holds again only when a new turn refused the send, never after a lost answer", async () => {
		const { head, sent, box, press, shows } = await chat(
			(nth) =>
				nth === 1
					? { result: "refused", why: "other_turn", reason: "" }
					: { result: "unconfirmed", why: "lost", reason: "" },
			withLocks,
		);
		head.set({ ...head.value, terminal: "100", confirmed: true, state: "working" });
		await page.user.type(box, "Water them");
		await press("Send after this turn");
		await shows("");
		head.set({ ...head.value, state: "done" });
		await waitFor(() => assert.deepEqual(sent, ["Water them"]));
		await page.screen.findByRole("button", { name: "Edit" });
		head.set({ ...head.value, state: "working" });
		await page.screen.findByRole("button", { name: "Stop" });
		assert.deepEqual(sent, ["Water them"]);
		head.set({ ...head.value, state: "done" });
		await page.screen.findByRole("button", { name: "Send again" });
		head.set({ ...head.value, state: "working" });
		await page.screen.findByRole("button", { name: "Stop" });
		head.set({ ...head.value, state: "idle" });
		await waitFor(() => assert.ok(page.screen.queryByRole("button", { name: "Stop" }) === null));
		assert.deepEqual(sent, ["Water them", "Water them"]);
		assert.deepEqual(page.errors, []);
	});

	it("keeps the message across a reload, then two views send it once after the turn", async () => {
		const first = await chat(() => DONE, withLocks);
		first.head.set({ ...first.head.value, terminal: "100", confirmed: true, state: "working" });
		await page.user.type(first.box, "Water them");
		await first.press("Send after this turn");
		await first.shows("");
		await page.user.type(first.box, "Now{Enter}");
		await first.shows("");
		assert.deepEqual(first.sent, ["Now"]);
		const saved = Object.entries(window.localStorage);
		await page.close(context);

		const receipt = Promise.withResolvers<Outcome>();
		const { head, sent } = await chat(
			() => receipt.promise,
			() => {
				withLocks();
				for (const [key, value] of saved) window.localStorage.setItem(key, value);
			},
		);
		head.set({ ...head.value, terminal: "100", confirmed: true, state: "working" });
		page.render(
			<>
				<Page />
				<Page />
			</>,
		);
		await waitFor(() => assert.equal(page.screen.queryAllByRole("button", { name: "Edit" }).length, 2));
		assert.deepEqual(sent, []);
		head.set({ ...head.value, state: "done" });
		await waitFor(() => assert.deepEqual(sent, ["Water them"]));
		receipt.resolve(DONE);
		await waitFor(() => assert.deepEqual(otherTab().reads().sends, []));
		assert.deepEqual(sent, ["Water them"]);
		assert.deepEqual(page.errors, []);
	});

	it("never sends to the next session, and returns the message for editing or drops it", async () => {
		const { head, sent, box, press, shows } = await chat(() => DONE, withLocks);
		head.set({ ...head.value, terminal: "100", confirmed: true, state: "working" });
		await page.user.type(box, "First");
		await press("Send after this turn");
		await shows("");
		await press("Edit");
		await shows("First");
		await page.user.type(box, " only");
		await press("Send after this turn");
		await shows("");
		head.set({ ...head.value, state: "idle", session: "s2" });
		await waitFor(() => assert.ok(page.screen.queryByRole("button", { name: "Stop" }) === null));
		assert.deepEqual(
			otherTab()
				.reads()
				.sends.map(({ text, session }) => [text, session]),
			[["First only", "s1"]],
		);
		await press("Drop it");
		await waitFor(() => assert.deepEqual(otherTab().reads().sends, []));
		assert.deepEqual(sent, []);
		assert.deepEqual(page.errors, []);
	});
});

describe("a text that waits while the same one is on its way", () => {
	it("is dropped when the message is proven or accepted; another one and typed words stay", async () => {
		const accepted = Promise.withResolvers<Outcome>();
		const { rows, sent, box, press, shows } = await chat((nth) =>
			nth === 1 ? { result: "unconfirmed", why: "lost", reason: "" } : accepted.promise,
		);
		await page.user.type(box, "Fix test");
		await press("Send");
		await page.screen.findByRole("button", { name: "Drop it" });
		await press("Offer");
		await page.user.clear(box);
		await page.user.type(box, "By hand");
		const item = { kind: "prompt", text: "Fix test", from: "owner" } as const;
		rows.set([{ key: "9|p", n: 1, at: Date.now() as EpochMs, cut: false, item }]);
		await shows("By hand\n\nWrite notes");

		await press("Send");
		await waitFor(() => assert.equal(sent.length, 2));
		await press("Offer");
		accepted.resolve(DONE);
		// The message had "Write notes" as its last paragraph.
		await shows("Fix test");
		assert.deepEqual(sent, ["Fix test", "By hand\n\nWrite notes"]);
		assert.deepEqual(page.errors, []);
	});
});

describe("a text that waits while another tab sends the same one", () => {
	it("does not come into the box when only that tab hears that it went in", async () => {
		const { press, shows } = await chat(() => DONE);
		const tab = otherTab();
		tab.sends("Fix test");
		await page.screen.findByText("That message was: Fix test");
		await press("Offer");
		await page.screen.findByText(/^A text from another/);
		tab.ends();
		await shows("Write notes");
		assert.deepEqual(page.errors, []);
	});
});

describe("a message that the owner drops while it is on its way", () => {
	it("takes no newer text away when it is accepted late", async () => {
		const answers = [Promise.withResolvers<Outcome>(), Promise.withResolvers<Outcome>()];
		const { head, sent, box, press } = await chat((nth) => answers[nth - 1]!.promise);
		await page.user.type(box, "Old");
		await press("Send");
		await waitFor(() => assert.equal(sent.length, 1));
		// As "Drop it" of the notice that Commandr left (`chat-view.tsx`).
		await press("Drop");
		await page.user.type(box, "New");
		await press("Send");
		answers[0]!.resolve(DONE);
		// A later call: the page has taken the late answer when this one shows.
		head.set({ ...head.value, state: "working" });
		await press("Stop");
		await page.screen.findByText(/^The stop key went out/);
		assert.equal(box.value, "New");
		// The newer message still has its record: nobody knows of it, so the box asks.
		answers[1]!.resolve({ result: "unconfirmed", why: "lost", reason: "" });
		await page.screen.findByRole("button", { name: "Send again" });
		assert.deepEqual(sent, ["Old", "New"]);
		assert.deepEqual(page.errors, []);
	});
});

/**
 * Another tab of the browser: it has the same storage, and page state of its own. The browser tells this page of each
 * change there. `types` and `sends` are the owner's hand in it, `ends` an acceptance that only this tab got.
 */
function otherTab() {
	const other = chatStore({ ...page.host }, ANNA, "t1");
	const tell = () => window.dispatchEvent(new StorageEvent("storage"));
	const mine = { id: "other", session: "s1", turn: -1, at: Date.now() as EpochMs, outcome: null };
	return {
		types: (text: string) => {
			other.setDraft({ text });
			tell();
		},
		sends: (text: string) => {
			other.put({ ...mine, text });
			other.setDraft({ text: "" });
			tell();
		},
		ends: () => {
			for (const one of other.read().sends) other.remove(one);
			tell();
		},
		reads: other.read,
	};
}

const REFUSED: Outcome = { result: "refused", why: "bridge", reason: "a draft" };

describe("a message on its way while another tab shows the same chat", () => {
	it("is refused: a note that the other tab wrote stays, and the message can be taken back beside it", async () => {
		const answer = Promise.withResolvers<Outcome>();
		const { sent, box, press, shows } = await chat(() => answer.promise);
		await page.user.type(box, "Plant the beds");
		await press("Send");
		await waitFor(() => assert.equal(sent.length, 1));
		const tab = otherTab();
		tab.types("A note");
		answer.resolve(REFUSED);
		await shows("A note");
		await page.screen.findByText("That message was: Plant the beds");
		// Both are stored: a page that is loaded now finds them.
		assert.deepEqual(
			[tab.reads().draft.text, tab.reads().sends.map(({ text }) => text)],
			["A note", ["Plant the beds"]],
		);
		await press("Put it in the box");
		await shows("A note\n\nPlant the beds");
		assert.deepEqual(tab.reads().sends, []);
		assert.deepEqual(page.errors, []);
	});

	it("is accepted: the message that the other tab sent stays, and Enter here does not send it again", async () => {
		const answer = Promise.withResolvers<Outcome>();
		const { sent, box, shows } = await chat(() => answer.promise);
		await page.user.type(box, "X{Enter}");
		await waitFor(() => assert.equal(sent.length, 1));
		const tab = otherTab();
		tab.sends("Y");
		answer.resolve(DONE);
		await shows("");
		await page.user.type(box, "{Enter}");
		// The same words typed by hand while they wait do not go either.
		await page.user.type(box, "Y{Enter}");
		assert.deepEqual(sent, ["X"]);
		assert.deepEqual(
			tab.reads().sends.map(({ text }) => text),
			["Y"],
		);
		assert.deepEqual(page.errors, []);
	});

	it("is accepted: a text of the other tab that differs only in a space stays", async () => {
		const answer = Promise.withResolvers<Outcome>();
		const { sent, box, shows } = await chat(() => answer.promise);
		await page.user.type(box, "Look{Enter}");
		await waitFor(() => assert.equal(sent.length, 1));
		const tab = otherTab();
		tab.types("Look ");
		answer.resolve(DONE);
		await waitFor(() => assert.deepEqual(tab.reads().sends, []));
		await shows("Look ");
		assert.equal(tab.reads().draft.text, "Look ");
		assert.deepEqual(page.errors, []);
	});
});

/** Fills the storage to its last character with the records that `recordOf` makes: a key, and a text of about `size`. */
function fillStorage(recordOf: (nth: number, size: number) => readonly [key: string, text: string]) {
	for (let nth = 0, size = 4_000_000; size >= 1; nth++) {
		try {
			window.localStorage.setItem(...recordOf(nth, size));
		} catch {
			size = Math.floor(size / 4);
		}
	}
}

/** A record of another page slot of Anna: the base can remove it. */
const slotRecord = (nth: number, size: number) =>
	[
		`pi.page-slot:${ANNA}:tenant.other.view:${nth}`,
		JSON.stringify({ version: 1, lastUse: nth, value: "x".repeat(size) }),
	] as const;

describe("a message that another tab just sent", () => {
	it("goes again only once it is some seconds old, also when the page drew the button before", async () => {
		const { sent, press } = await chat(() => DONE);
		const tab = otherTab();
		tab.sends("X");
		const again = () => page.screen.findByRole<HTMLButtonElement>("button", { name: "Send again" });
		assert.equal((await again()).disabled, true);
		const now = Date.now();
		const clock = mock.method(Date, "now", () => now + 10_000);
		tab.types("A note");
		await waitFor(async () => assert.equal((await again()).disabled, false));
		clock.mock.restore();
		await press("Send again");
		assert.deepEqual(sent, []);
		mock.method(Date, "now", () => now + 10_000);
		await press("Send again");
		await waitFor(() => assert.deepEqual(sent, ["X"]));
		assert.deepEqual(page.errors, []);
	});
});

describe("a storage that is full of other page slots", () => {
	it("makes room: the text and the message are there for a page that opens later", async () => {
		const answer = Promise.withResolvers<Outcome>();
		const { sent, box, press } = await chat(
			() => answer.promise,
			() => fillStorage(slotRecord),
		);
		await page.user.type(box, "Plant the beds");
		assert.equal(otherTab().reads().draft.text, "Plant the beds");
		await press("Send");
		await waitFor(() => assert.equal(sent.length, 1));
		const { draft, sends } = otherTab().reads();
		assert.deepEqual([draft.text, sends.map(({ text }) => text)], ["", ["Plant the beds"]]);
		answer.resolve(DONE);
		await waitFor(() => assert.deepEqual(otherTab().reads().sends, []));
		assert.deepEqual(page.errors, []);
	});
});

describe("a text of another chat that found no room", () => {
	it("is stored by the next write of the page, once there are page slots that can go", async () => {
		const { box } = await chat(() => DONE);
		const long = "Plant the beds ".repeat(40).trim();
		window.localStorage.setItem("spare", "x".repeat(4000));
		fillStorage((nth, size) => [`other${nth}`, "x".repeat(size)]);
		chatStore(page.host, ANNA, "t2").writeDraft({ text: long });
		const later = () => chatStore({ ...page.host }, ANNA, "t2").read().draft.text;
		assert.equal(later(), "");
		window.localStorage.removeItem("spare");
		// Small ones: the room that the write makes for itself is too little for the other text.
		fillStorage((nth) => slotRecord(nth, 1));
		await page.user.type(box, "A");
		assert.deepEqual([otherTab().reads().draft.text, later()], ["A", long]);
		assert.deepEqual(page.errors, []);
	});
});

describe("a damaged record", () => {
	it("shows as no message: one with the id of another one, and one that a line break cuts into a whole one", async () => {
		const start = `1:${ANNA}:t1`;
		const one = { id: "a", text: "Ghost", session: "s1", turn: 1, at: 1, outcome: null };
		await chat(
			() => DONE,
			() => {
				window.localStorage.setItem(`tenant.hc-chat.sent:${start}:b`, JSON.stringify(one));
				window.localStorage.setItem(`tenant.hc-chat.sent:${start}:c`, `x\n${JSON.stringify(one)}`);
				window.localStorage.setItem(
					`tenant.hc-chat.sent:${start}:d`,
					JSON.stringify({ ...one, id: "d", text: "Whole" }),
				);
			},
		);
		await page.screen.findByRole("button", { name: "Drop it" });
		assert.deepEqual(
			otherTab()
				.reads()
				.sends.map(({ text }) => text),
			["Whole"],
		);
		assert.deepEqual(page.errors, []);
	});
});

describe("a storage that is full, with nothing that can go", () => {
	it("keeps a message in place of its draft, and sends none that it cannot keep", async () => {
		const answer = Promise.withResolvers<Outcome>();
		const { sent, box, press, shows } = await chat(() => answer.promise);
		const long = "Plant the beds ".repeat(40).trim();
		const tab = otherTab();
		tab.types(long);
		await shows(long);
		window.localStorage.setItem("spare", "x".repeat(300));
		fillStorage((nth, size) => [`other${nth}`, "x".repeat(size)]);
		await press("Send");
		await page.screen.findByText("Not sent. The browser has no room to keep this message.");
		assert.deepEqual([sent, box.value, tab.reads().draft.text], [[], long, long]);
		// The line is about that text: it goes when another tab emptied the box.
		tab.types("");
		await shows("");
		await waitFor(() => assert.equal(page.screen.queryAllByText(/^Not sent/).length, 0));
		tab.types(long);
		await shows(long);
		window.localStorage.removeItem("spare");
		await press("Send");
		await waitFor(() => assert.deepEqual(sent, [long]));
		// A page that is loaded now has it as a message that can have gone in, and no text to send.
		const { draft, sends } = tab.reads();
		assert.deepEqual([draft.text, sends.map(({ text }) => text)], ["", [long]]);
		answer.resolve(DONE);
		await shows("");
		assert.deepEqual(tab.reads(), { draft: { text: "" }, sends: [] });
		assert.deepEqual(page.errors, []);
	});
});

describe("a text that only this page holds, while another tab stored one since", () => {
	it("goes alone when the chat proves that it went in: the text of the other tab stays and shows", async () => {
		const { rows, box, press, shows } = await chat(() => ({ result: "unconfirmed", why: "lost", reason: "" }));
		const long = "Plant the beds ".repeat(40).trim();
		await page.user.click(box);
		await page.user.paste(long);
		await press("Send");
		await page.screen.findByRole("button", { name: "Send again" });
		await page.user.clear(box);
		window.localStorage.setItem("spare", "x".repeat(300));
		fillStorage((nth, size) => [`other${nth}`, "x".repeat(size)]);
		window.localStorage.removeItem("spare");
		await page.user.paste(long);
		const tab = otherTab();
		assert.deepEqual([box.value, tab.reads().draft.text], [long, ""]);
		tab.types("A note");
		assert.deepEqual([box.value, tab.reads().draft.text], [long, "A note"]);
		const item = { kind: "prompt", text: long, from: "owner" } as const;
		rows.set([{ key: "9|p", n: 1, at: Date.now() as EpochMs, cut: false, item }]);
		await shows("A note");
		assert.deepEqual(tab.reads(), { draft: { text: "A note" }, sends: [] });
		assert.deepEqual(page.errors, []);
	});
});

/** As version 0.2.2 wrote it: after a send that nobody knows of, the owner typed a note and chose another picture. */
const OLD_KEY = "pi.page-slot:anna:tenant.hc-chat.draft:t1";
const OLD_RECORD =
	'{"version":2,"lastUse":1798097977237,"value":{"text":"A note","image":"/pi/images/img-2-abcdef.png","sent":{"text":"Look\\n\\n[image: /pi/images/img-1-abcdef.png]","session":"s1","turn":-1,"at":1798097977183}},"evict":"last"}';
const OLD_DRAFT = { text: "A note", image: "/pi/images/img-2-abcdef.png" };

describe("what version 0.2.2 left in the chat", () => {
	it("is taken over one time, the draft and the open message each to its place", async () => {
		const { box, press, shows } = await chat(
			() => DONE,
			() => window.localStorage.setItem(OLD_KEY, OLD_RECORD),
		);
		assert.equal(box.value, "A note");
		await page.screen.findByText("That message was: Look");
		const { draft, sends } = otherTab().reads();
		assert.deepEqual(draft, OLD_DRAFT);
		assert.deepEqual(
			sends.map(({ text, image, outcome }) => [text, image, outcome]),
			[["Look", "/pi/images/img-1-abcdef.png", null]],
		);
		assert.equal(window.localStorage.getItem(OLD_KEY), null);
		// Settled here, nothing of it comes again in a tab that opens the chat later.
		await press("Drop it");
		await page.user.clear(box);
		await shows("");
		assert.deepEqual(otherTab().reads(), { draft: { text: "", image: OLD_DRAFT.image }, sends: [] });
		assert.deepEqual(page.errors, []);
	});

	it("stays beside a newer draft, as a message that did not go out", async () => {
		const { box } = await chat(
			() => DONE,
			() => {
				otherTab().types("Newer");
				window.localStorage.setItem(OLD_KEY, OLD_RECORD);
			},
		);
		assert.equal(box.value, "Newer");
		await page.screen.findByText("That message was: Look");
		await page.screen.findByText("That message was: A note");
		const { sends } = otherTab().reads();
		assert.deepEqual([sends[1]?.text, sends[1]?.image], [OLD_DRAFT.text, OLD_DRAFT.image]);
		assert.equal(window.localStorage.getItem(OLD_KEY), null);
		assert.deepEqual(page.errors, []);
	});
});
