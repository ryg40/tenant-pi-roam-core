// The inbox names a text as one of an ended chat only when hc proved the end, and a press drops that text alone.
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
import { chatStore } from "../chat-store.ts";
import { UNREAD } from "../follow.ts";
import { InboxView } from "../inbox-view.tsx";
import {
	HcList,
	HcTerminals,
	HcThread,
	type Head,
	ListedAgentOrder,
	type ListMeta,
	Row,
	type Terminal,
} from "../own.ts";
import { ThreadView } from "../thread-view.tsx";

const ANNA = ids.person("anna");

/** The inbox beside the chat of `t1`. */
function Page() {
	return (
		<>
			<InboxView open={null} person={ANNA} />
			<ThreadView address="t1" />
		</>
	);
}

let page: PageStandIns;
afterEach(() => page.close(context));

const metaOf = (at: number, count: number): ListMeta => ({ kind: "list", at: at as EpochMs, count, problem: null });
const alive = (address: string, terminal = "1"): Terminal => ({ address, terminal, ended: false });

/** The page; `write` stores texts before it shows, and `known` is what hc knows, or `null`. */
async function opened(write: () => void, known: Terminal[] | null) {
	const hc = { known, reads: 0 };
	const meta = standInValue<ListMeta>(metaOf(1, 0));
	const agents = standInRows("agents", ListedAgentOrder, []);
	const head = standInValue<Head>(UNREAD);
	const rows = standInRows("rows", ordered(Row, { key: ["key"], order: ["n"], direction: "desc" }), []);
	const never = async () => assert.fail("nobody sends here");
	const served: StandIn = {
		serve: (host) => {
			const open = { admit: () => constant(allow({})) };
			host.serve(
				HcList,
				(_a, _b, _c, self) => ({
					meta: meta.watch(self),
					agents: agents.list(self, "agents").value,
					again: async () => null,
					answer: never,
				}),
				open,
			);
			const read = async () => {
				hc.reads += 1;
				return hc.known;
			};
			host.serve(HcTerminals, () => ({ read }), open);
			host.serve(
				HcThread,
				(_a, _b, _c, self) => ({
					head: head.watch(self),
					list: rows.list(self, "list", { first: 1 }).value,
					more: never,
					body: never,
					again: never,
					send: never,
					stop: never,
					answer: never,
				}),
				open,
			);
		},
	};
	page = await pageStandIns(
		{ as: { person: ANNA, name: "Anna", owner: true }, serve: [agents, rows, served] },
		context,
	);
	write();
	page.render(<Page />);
	await waitFor(() => assert.equal(hc.reads, 1));
	/** The next list of the inbox, with what hc knows then. */
	const next = async (now: Terminal[] | null) => {
		hc.known = now;
		const { reads } = hc;
		meta.set(metaOf(reads + 1, 0));
		await waitFor(() => assert.equal(hc.reads, reads + 1));
	};
	return { head, next };
}

const store = (place: string) => chatStore(page.host, ANNA, place);
const ended = () =>
	[...document.querySelectorAll<HTMLTextAreaElement>("[data-hc-ended-text] textarea")].map(({ value }) => value);
const show = (...texts: string[]) => waitFor(() => assert.deepEqual(ended(), texts));

describe("the texts of ended chats", () => {
	it("leave out each chat that lives, is out of reach or is newer than the answer; a press drops one text", async () => {
		const { next } = await opened(() => {
			for (const place of ["t2", "t3", "laptop/t4"]) store(place).setDraft({ text: `For ${place}` });
			store("t2").setHome({ terminal: "1", name: "gardener", space: "demo" });
			const at = 1 as EpochMs;
			const sent = { text: "Water them", session: "s1", turn: 1, at, outcome: null };
			store("t2").put({ ...sent, id: "1" });
			store("t2").put({ ...sent, id: "2", text: "Rake", at: 2 as EpochMs });
		}, null);
		// hc could not be read.
		assert.deepEqual(ended(), []);
		// `t3` is a plain shell now: the list of the inbox does not have it.
		await next([alive("t2"), alive("t3")]);
		assert.deepEqual(ended(), []);
		await next([{ ...alive("t2"), ended: true }, alive("t3")]);
		await show("For t2", "Water them", "Rake");
		// A terminal that started after hc answered.
		store("t5").setDraft({ text: "For t5" });
		await show("For t2", "Water them", "Rake");

		await page.user.click(document.querySelectorAll<HTMLElement>("[data-hc-ended-drop]")[1]!);
		await show("For t2", "Rake");
		assert.equal(store("t2").read().draft.text, "For t2");
		assert.equal(store("t3").read().draft.text, "For t3");
		assert.equal(store("laptop/t4").read().draft.text, "For laptop/t4");
		assert.deepEqual(page.errors, []);
	});

	it("do not go into the box of a new chat with the same address", async () => {
		const { head } = await opened(() => {
			store("t1").setDraft({ text: "Plant the beds" });
			store("t1").setHome({ terminal: "1", name: "", space: "" });
		}, null);
		head.set({ ...UNREAD, link: "live", session: "s2", write: "yes", state: "idle", terminal: "2" });
		const box = await page.screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Message" });
		assert.equal(box.value, "");
		await show("Plant the beds");
		// The same terminal after a lost link: its text stays, also one from meanwhile.
		head.set({ ...head.value, link: "lost" });
		await page.user.type(box, "Rake");
		await waitFor(() => assert.equal(store("t1").home()?.terminal, "2"));
		head.set({ ...head.value, link: "live" });
		// A tab that slept still shows the terminal before it.
		head.set({ ...head.value, terminal: "1" });
		await show("Plant the beds");
		assert.equal(box.value, "Rake");
		assert.equal(store("t1").home()?.terminal, "2");
		assert.deepEqual(page.errors, []);
	});
});

describe("the chat of a terminal that runs on without its agent", () => {
	it("says so and sends nothing; the text stays, and goes to the next agent that names its session", async () => {
		const { head } = await opened(() => store("t2").setDraft({ text: "For t2" }), null);
		const base: Head = { ...UNREAD, link: "live", session: "s1", program: "pi", terminal: "1" };
		const live: Head = { ...base, confirmed: true, write: "yes", state: "idle" };
		const findBox = () => page.screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Message" });
		const canSend = () => page.screen.queryByRole<HTMLButtonElement>("button", { name: "Send" })?.disabled === false;
		const tag = () => document.querySelector("[data-hc-thread-identity] [data-state]")?.textContent ?? "";
		head.set(live);
		await page.user.type(await findBox(), "Rake");
		assert.ok(canSend());
		const idle = tag();
		head.set({ ...base, write: "unsupported_agent", state: "unknown" });
		await waitFor(() => assert.ok(![idle, "", "Unknown"].includes(tag())));
		await page.user.type(await findBox(), " the beds");
		assert.equal((await findBox()).value, "Rake the beds");
		assert.ok(!canSend());
		// An agent that does not name its session. The words blame no program: only the one before it is known.
		head.set({ ...base, write: "no_record", state: "idle" });
		const reason = await waitFor(() => {
			const line = document.querySelector('[data-hc-read-only="no_record"]');
			assert.ok(line !== null);
			return line.textContent ?? "";
		});
		assert.doesNotMatch(reason, /this Pi/);
		assert.ok(!canSend());
		head.set({ ...live, session: "s2" });
		assert.equal((await findBox()).value, "Rake the beds");
		assert.ok(canSend());
		assert.equal(tag(), idle);
		assert.deepEqual(page.errors, []);
	});
});
