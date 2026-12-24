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
import { chatStore } from "../chat-store.ts";
import { ChatView } from "../chat-view.tsx";
import { UNREAD } from "../follow.ts";
import { type Agent, HcInbox, HcThread, type Head, type Inbox, type Request, Row } from "../own.ts";
import { ASKED } from "./waiting-request.tsx";

/** Commandr in the terminal `address`. */
const commandr = (address: string): Agent => ({
	address,
	name: "commandr-coordinator-1",
	title: "",
	role: "coordinator",
	space: "commandr",
	machine: "",
	program: "pi",
	state: "idle",
	waitsFor: "",
});

const listOf = (at: number, agents: Agent[]): Inbox => ({ kind: "list", at: at as EpochMs, agents, problem: null });

let page: PageStandIns;
afterEach(() => page.close(context));

/** The page at its start address, with Commandr in `t1`, where `requests` wait; `show` gives it the next list. */
async function opened(requests: Request[] = []) {
	const inbox = standInValue<Inbox>(listOf(1, [commandr("t1")]));
	const rows = standInRows("rows", ordered(Row, { key: ["key"], order: ["n"], direction: "desc" }), []);
	const never = async () => assert.fail("nobody sends here");
	const served: StandIn = {
		serve: (host) => {
			const admit = () => constant(allow({}));
			host.serve(
				HcInbox,
				(_params, _principal, _admitted, self) => ({ inbox: inbox.watch(self), again: async () => null }),
				{ admit },
			);
			const live: Head = { ...UNREAD, link: "live", session: "s1", write: "yes", state: "idle" };
			const asks = standInValue<Head>({ ...live, state: "blocked", waitsFor: "question", requests });
			const idle = standInValue<Head>(live);
			host.serve(
				HcThread,
				({ address }, _principal, _admitted, self) => ({
					head: (address === "t1" && requests.length > 0 ? asks : idle).watch(self),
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
		{ as: { person: ids.person("anna"), name: "Anna", owner: true }, serve: [rows, served] },
		context,
	);
	const stay = () => assert.fail("the page redirects nothing");
	const route = { value: { kind: "home" }, inner: [], go: stay, replace: stay } as const;
	page.render(<ChatView focus={null} path={[]} root={null} route={route} />);
	return (at: number, agents: Agent[]) => inbox.set(listOf(at, agents));
}

const box = () => page.screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Message" });
const shows = (address: string) =>
	waitFor(() => assert.equal(document.querySelector<HTMLElement>("[data-hc-thread]")?.dataset.hcThread, address));

/** The first `tag` of the notice that Commandr left. */
const inLeft = (tag: "pre" | "[data-hc-next]" | "[data-hc-drop]" | "[data-hc-left-pictures]") =>
	waitFor(() => {
		const found = document.querySelector<HTMLElement>(`[data-hc-start="left"] ${tag}`);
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
		const show = await opened();
		await shows("t1");
		await page.user.type(await box(), "Plant the beds");
		show(2, [commandr("t2")]);
		const next = await inLeft("[data-hc-next]");
		await shows("t1");
		assert.equal((await box()).value, "Plant the beds");
		// The old terminal is gone from the list: its text shows to copy.
		assert.equal((await inLeft("pre")).textContent, "Plant the beds");

		await page.user.click(next);
		await shows("t2");
		assert.equal((await box()).value, "");
		show(3, [commandr("t1")]);
		await shows("t1");
		assert.equal((await box()).value, "Plant the beds");
	});

	it("stays at the old one with a typed answer, shows it, and goes on when the owner drops it", async () => {
		const show = await opened([QUESTION]);
		await shows("t1");
		await page.user.click(await page.screen.findByRole("radio", { name: "Another answer" }));
		await page.user.type(await page.screen.findByRole("textbox", { name: "Another answer" }), "The third one");
		show(2, [commandr("t2")]);
		assert.equal((await inLeft("pre")).textContent, "The third one");
		await shows("t1");

		await page.user.click(await inLeft("[data-hc-drop]"));
		await shows("t2");
	});

	it("names all that a press drops: the text, a message that is not settled, and its picture", async () => {
		const show = await opened();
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
		assert.equal((await inLeft("pre")).textContent, "Plant the beds\n\nWater them");
		assert.equal((await inLeft("[data-hc-left-pictures]")).dataset.hcLeftPictures, "1");

		await page.user.click(await inLeft("[data-hc-drop]"));
		await shows("t2");
	});

	it("goes to the new one when the box is empty", async () => {
		const show = await opened();
		await shows("t1");
		show(2, [commandr("t2")]);
		await shows("t2");
	});
});
