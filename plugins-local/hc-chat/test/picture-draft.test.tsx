// A picture beside the text goes with it once, and is not lost when the send fails or nobody knows what came of it.
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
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
import { chatStore } from "../chat-store.ts";
import { UNREAD } from "../follow.ts";
import { Foot } from "../foot.tsx";
import { HcImages, HcThread, type Head, type Outcome, Row } from "../own.ts";

const PATH = "/pi/images/img-1-abcdef.png";
const LINE = `[image: ${PATH}]`;

/** Two chats of the page: the button leaves the one of the test and comes back. */
function Page() {
	const [here, setHere] = useState(true);
	return (
		<>
			<button onClick={() => setHere(!here)} type="button">
				Other chat
			</button>
			{here ? <Chat /> : null}
		</>
	);
}

function Chat() {
	const thread = useHeld(HcThread, { address: "t1" }, ["head", "list"]);
	return thread.kind === "ready" ? <Foot address="t1" held={thread.held} /> : null;
}

/** What jsdom does not have: everything is in view, and each picture can be decoded. */
function browser() {
	class Watch {
		readonly #tell: IntersectionObserverCallback;
		constructor(tell: IntersectionObserverCallback) {
			this.#tell = tell;
		}
		observe() {
			this.#tell([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
		}
		disconnect() {}
	}
	Object.defineProperty(globalThis, "IntersectionObserver", { value: Watch, configurable: true });
	Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => {} });
	Object.assign(HTMLImageElement.prototype, { decode: async () => {} });
}

let page: PageStandIns;
afterEach(async () => {
	mock.restoreAll();
	await page.close(context);
});

/** A chat with the text "Look" and a picture on its way until `put` is settled. Its sends end as `outcomes` say. */
async function chat(outcomes: readonly Outcome[]) {
	const head = standInValue<Head>({ ...UNREAD, link: "live", session: "s1", write: "yes", state: "idle" });
	const rows = standInRows("rows", ordered(Row, { key: ["key"], order: ["n"], direction: "desc" }), []);
	const done: Outcome = { result: "accepted", why: "bridge", reason: "" };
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
					send: async ({ text }) => outcomes[sent.push(text) - 1] ?? done,
					stop: async () => done,
					answer: async () => done,
				}),
				{ admit: () => constant(allow({})) },
			),
	};
	const images: StandIn = {
		serve: (host) =>
			host.serve(
				HcImages,
				() => ({
					read: async () => ({ type: "image/png", bytes: new Uint8Array([1]) }),
					add: async () => ({ url: "/put", path: PATH }),
				}),
				{ admit: () => constant(allow({})) },
			),
	};
	page = await pageStandIns(
		{ as: { person: ids.person("anna"), name: "Anna", owner: true }, serve: [rows, thread, images] },
		context,
	);
	browser();
	const put = Promise.withResolvers<Response>();
	mock.method(globalThis, "fetch", () => put.promise);
	page.render(<Page />);
	const box = await page.screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Message" });
	const press = async (name: string) => page.user.click(await page.screen.findByRole("button", { name }));
	const off = () => page.screen.getByRole<HTMLButtonElement>("button", { name: "Send" }).disabled;
	const trays = () => document.querySelectorAll("[data-hc-tray]").length;
	const shown = () => waitFor(() => assert.ok(document.querySelector("[data-hc-picture=shown]")));
	await page.user.type(box, "Look");
	const picker = document.querySelector<HTMLInputElement>("[data-hc-picker]");
	assert.ok(picker);
	await page.user.upload(picker, new File(["x"], "a.png", { type: "image/png" }));
	await page.screen.findByText(/on its way to Pi/);
	assert.equal(off(), true, "the text does not go without its picture");
	return { head, rows, sent, box, put, press, off, trays, shown };
}

describe("a picture beside the text", () => {
	it("stays after a refused and an unknown send, goes again only by a press, and leaves once it went in", async () => {
		const { rows, sent, box, put, press, off, trays, shown } = await chat([
			{ result: "refused", why: "bridge", reason: "a draft" },
			{ result: "unconfirmed", why: "lost", reason: "" },
			{ result: "unconfirmed", why: "lost", reason: "" },
		]);
		put.resolve(new Response("{}"));
		await shown();

		await press("Send");
		await page.screen.findByText(/^Not sent/);
		assert.deepEqual([box.value, trays()], ["Look", 1]);
		await press("Send");
		await page.screen.findByRole("button", { name: "Send again" });
		assert.deepEqual([box.value, trays(), sent.length, off()], ["Look", 1, 2, true]);
		await press("Send again");
		await waitFor(() => assert.equal(sent.length, 3));
		assert.deepEqual([...new Set(sent)], [`Look\n\n${LINE}`]);

		// The chat proves the last one: both leave the box.
		await page.screen.findByRole("button", { name: "Send again" });
		const item = { kind: "prompt", text: `Look\n\n${LINE}`, from: "" } as const;
		rows.set([{ key: "9|p", n: 1, at: (Date.now() + 1000) as EpochMs, cut: false, item }]);
		await waitFor(() => assert.deepEqual([box.value, trays()], ["", 0]));
		assert.equal(sent.length, 3);
		assert.deepEqual(page.errors, []);
	});

	it("can be taken away while the agent waits for an answer, also with no text beside it", async () => {
		const { head, box, press } = await chat([]);
		await page.user.clear(box);
		head.set({ ...head.value, state: "blocked" });
		await page.screen.findByText(/in the terminal/i);
		await press("Take the picture away");
		await waitFor(() => assert.equal(document.querySelectorAll("[data-hc-composer]").length, 0));
		assert.deepEqual(chatStore({ ...page.host }, ids.person("anna"), "t1").read().draft, { text: "" });
		assert.deepEqual(page.errors, []);
	});

	it("does not go to the next message when another tab sent the text without it", async () => {
		const { box, put } = await chat([]);
		const other = chatStore({ ...page.host }, ids.person("anna"), "t1");
		other.setDraft({ text: "Next" });
		window.dispatchEvent(new StorageEvent("storage"));
		await waitFor(() => assert.equal(box.value, "Next"));
		put.resolve(new Response("{}"));
		await page.screen.findByText(/did not reach Pi/);
		assert.deepEqual(other.read().draft, { text: "Next" });
		assert.deepEqual(page.errors, []);
	});

	it("is waited for also after the owner left the chat and came back", async () => {
		const { sent, put, press, off, shown } = await chat([]);
		await press("Other chat");
		await press("Other chat");
		await page.screen.findByText(/on its way to Pi/);
		assert.equal(off(), true);
		put.resolve(new Response("{}"));
		await shown();
		await press("Send");
		await waitFor(() => assert.deepEqual(sent, [`Look\n\n${LINE}`]));
		assert.deepEqual(page.errors, []);
	});
});
