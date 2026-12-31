// A picture beside the text goes with it once, and is not lost when the send fails or nobody knows what came of it.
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
import { Components, componentOf, useHeld } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { useState } from "react";
import { chatStore } from "../chat-store.ts";
import { UNREAD } from "../follow.ts";
import { Foot } from "../foot.tsx";
import { HcImages, HcThread, type Head, IMAGE_MAX, type Outcome, Row } from "../own.ts";
import { PictureTool } from "../picture-tool.ts";
import { ProjectChatView } from "../project-chat.tsx";

const PATH = "/pi/images/img-1-abcdef.png";
const LINE = `[image: ${PATH}]`;
const PATHS = [PATH, "/pi/images/img-2-abcdef.png", "/pi/images/img-3-abcdef.png"];

const FIRST = new File(["x"], "a.png", { type: "image/png" });
/** Too large for a message. */
const LARGE = new File([new Uint8Array(IMAGE_MAX + 1)], "a.png", { type: "image/png" });

/** Another plugin that changes the picture beside the text, and says something about it. */
const NOTE = "The cross means: remove it.";
const CHANGED = new File(["changed"], "b.png", { type: "image/png" });
const tool = {
	name: "tenant.example",
	facet: defineFacet((_host, self) =>
		self.contribute(Components, [
			componentOf(PictureTool, ({ onClose, onDone, onOpen }) => (
				<>
					<button onClick={onOpen} type="button">
						Open it
					</button>
					<button onClick={() => onDone(CHANGED, NOTE)} type="button">
						Change it
					</button>
					<button onClick={onClose} type="button">
						Close it
					</button>
				</>
			)),
		]),
	),
};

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

/** A project in Coding, whose agent has the chat of the test. */
const OLD = {
	...{ address: "t1", terminal: "1", name: "Old", space: "garden", program: "pi", role: "", current: true },
};

let page: PageStandIns;

const cannotTake = () => page.screen.getByRole<HTMLButtonElement>("button", { name: "Take it along" }).disabled;
afterEach(async () => {
	mock.restoreAll();
	await page.close(context);
});

/**
 * A chat whose sends end as `outcomes` say, in a page that finds `stored` in the browser. A picture is on its way until
 * `put` is settled. One that comes from the tool waits for `line.wait`, and does not come while `line.isUp` is false.
 */
async function open(
	outcomes: readonly (Outcome | Promise<Outcome>)[],
	stored: readonly (readonly [key: string, value: string])[] = [],
	shown = <Page />,
) {
	const head = standInValue<Head>({
		...UNREAD,
		link: "live",
		confirmed: true,
		session: "s1",
		write: "yes",
		state: "idle",
	});
	const rows = standInRows("rows", ordered(Row, { key: ["key"], order: ["n"], direction: "desc" }), []);
	const done: Outcome = { result: "accepted", why: "bridge", reason: "" };
	const sent: string[] = [];
	let places = 0;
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
					add: async () => {
						const path = PATHS[places++]!;
						return { url: `/put${path}`, path };
					},
				}),
				{ admit: () => constant(allow({})) },
			),
	};
	page = await pageStandIns(
		{
			as: { person: ids.person("anna"), name: "Anna", owner: true },
			facets: [tool],
			serve: [rows, thread, images],
		},
		context,
	);
	browser();
	const put = Promise.withResolvers<Response>();
	const line = { isUp: true, wait: Promise.resolve() };
	const arrived = new Map<string, File>();
	mock.method(globalThis, "fetch", async (url: string, { body }: { readonly body: File }) => {
		if (body === CHANGED) await line.wait;
		if (!line.isUp) throw new TypeError("no line");
		const answer = body === CHANGED ? new Response("{}") : await put.promise;
		arrived.set(url.slice("/put".length), body);
		return answer;
	});
	/** Asserts that `message` is `text` and then the line of a picture, and that `file` is at the place which it names. */
	const isWith = (message: string | undefined, text: string, file: File) => {
		const path = /\[image: (.*)\]$/.exec(message ?? "")?.[1] ?? "";
		assert.equal(message, `${text}\n\n[image: ${path}]`);
		assert.ok(arrived.get(path) === file, `another file is at ${path}`);
	};
	for (const [key, value] of stored) window.localStorage.setItem(key, value);
	page.render(shown);
	const box = await page.screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Message" });
	const press = async (name: string) => page.user.click(await page.screen.findByRole("button", { name }));
	const off = () => page.screen.getByRole<HTMLButtonElement>("button", { name: "Send" }).disabled;
	const trays = () => document.querySelectorAll("[data-hc-tray]").length;
	const comes = () => waitFor(() => assert.ok(document.querySelector("[data-hc-picture=shown]")));
	return { head, rows, sent, box, line, put, press, off, trays, shown: comes, isWith };
}

/** The same with the text "Look" and `picture` on its way. */
async function chat(outcomes: readonly (Outcome | Promise<Outcome>)[], picture = FIRST, shown = <Page />) {
	const opened = await open(outcomes, [], shown);
	await page.user.type(opened.box, "Look");
	const picker = document.querySelector<HTMLInputElement>("[data-hc-picker]");
	assert.ok(picker);
	await page.user.upload(picker, picture);
	await page.screen.findByText(picture.size > IMAGE_MAX ? /larger than/ : /on its way to Pi/);
	if (picture.size <= IMAGE_MAX) assert.equal(opened.off(), true, "the text does not go without its picture");
	return opened;
}

/** The same, and that message is held until the turn of the agent ends. The box is empty. */
async function heldChat(outcomes: readonly (Outcome | Promise<Outcome>)[]) {
	const opened = await chat(outcomes);
	const { head, box, put, press, shown } = opened;
	// jsdom has no Web Locks.
	Object.defineProperty(navigator, "locks", {
		value: { request: (_key: string, take: () => void) => Promise.resolve().then(take) },
		configurable: true,
	});
	put.resolve(new Response("{}"));
	await shown();
	head.set({ ...head.value, terminal: "100", confirmed: true, state: "working" });
	await press("Send after this turn");
	await waitFor(() => assert.equal(box.value, ""));
	return opened;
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

	it("goes as a tool changed it, also when the first one was still on its way", async () => {
		const { sent, put, press, shown, isWith } = await chat([]);
		await press("Change it");
		await shown();
		// The first one arrives late, and changes nothing.
		put.resolve(new Response("{}"));
		await press("Send");
		await waitFor(() => isWith(sent[0], `Look\n\n${NOTE}`, CHANGED));
		assert.deepEqual(page.errors, []);
	});

	it("takes its note with it when it is taken away, also after a reload", async () => {
		const first = await chat([]);
		first.put.resolve(new Response("{}"));
		await first.press("Change it");
		await page.screen.findByText(NOTE);
		const stored = Object.entries(window.localStorage);
		await page.close(context);

		const { sent, box, press, shown, trays } = await open([], stored);
		await shown();
		await page.screen.findByText(NOTE);
		await press("Take the picture away");
		await waitFor(() => assert.deepEqual([box.value, trays()], ["Look", 0]));
		await press("Send");
		await waitFor(() => assert.deepEqual(sent, ["Look"]));
		assert.deepEqual(page.errors, []);
	});

	it("leaves the text as it is typed while and after a changed one comes, and goes after it with its note", async () => {
		const { sent, box, line, put, press, off, shown, isWith } = await chat([]);
		put.resolve(new Response("{}"));
		await shown();
		const wait = Promise.withResolvers<void>();
		line.wait = wait.promise;
		await press("Change it");
		await page.user.type(box, "  at ");
		wait.resolve();
		await page.screen.findByText(NOTE);
		await page.user.type(box, " this ");
		assert.equal(box.value, "Look  at  this ");
		await waitFor(() => assert.equal(off(), false));
		await press("Send");
		await waitFor(() => isWith(sent[0], `Look  at  this \n\n${NOTE}`, CHANGED));
		assert.deepEqual(page.errors, []);
	});

	it("keeps a changed one that did not come, and one press sends it, with its note", async () => {
		const { sent, box, line, put, press, off, trays, shown, isWith } = await chat([]);
		put.resolve(new Response("{}"));
		await shown();
		line.isUp = false;
		await press("Change it");
		await page.screen.findByRole("button", { name: "Send the picture again" });
		// The picture before the change is there, but does not go in place of the changed one.
		assert.deepEqual([box.value, trays(), off()], ["Look", 1, true]);
		page.screen.getByRole("button", { name: "Open it" });
		line.isUp = true;
		await press("Send the picture again");
		await waitFor(() => assert.equal(off(), false));
		await press("Send");
		await waitFor(() => isWith(sent[0], `Look\n\n${NOTE}`, CHANGED));
		assert.deepEqual(page.errors, []);
	});

	it("comes changed into the next message while a held one goes out", async () => {
		const receipt = Promise.withResolvers<Outcome>();
		const { head, sent, box, press, off, isWith } = await heldChat([receipt.promise]);
		await page.user.type(box, "Next");
		await page.user.upload(document.querySelector<HTMLInputElement>("[data-hc-picker]")!, FIRST);
		await page.screen.findByRole("button", { name: "Change it" });
		head.set({ ...head.value, state: "done" });
		await waitFor(() => assert.deepEqual(sent, [`Look\n\n${LINE}`]));
		await press("Change it");
		await page.screen.findByText(NOTE);
		assert.equal(box.value, "Next");
		receipt.resolve({ result: "accepted", why: "bridge", reason: "" });
		await waitFor(() => assert.equal(off(), false));
		await press("Send");
		await waitFor(() => isWith(sent[1], `Next\n\n${NOTE}`, CHANGED));
		assert.deepEqual(page.errors, []);
	});

	it("stays with its own message when a held one with the same words went out and got no answer", async () => {
		const lost: Outcome = { result: "unconfirmed", why: "lost", reason: "" };
		const { head, sent, box, press, off, isWith } = await heldChat([lost, lost]);
		await page.user.type(box, "Look");
		const second = new File(["y"], "c.png", { type: "image/png" });
		await page.user.upload(document.querySelector<HTMLInputElement>("[data-hc-picker]")!, second);
		await page.screen.findByRole("button", { name: "Change it" });
		head.set({ ...head.value, state: "done" });
		// Also after a second lost answer the first message is above the box, with its picture beside the one of the draft.
		for (const times of [1, 2]) {
			await waitFor(() => assert.equal(sent.length, times));
			isWith(sent[times - 1], "Look", FIRST);
			await page.screen.findByRole("button", { name: "Send again" });
			assert.ok(document.querySelector("[data-hc-unsettled]")?.textContent?.includes("Look"));
			await waitFor(() => assert.equal(document.querySelectorAll("[data-hc-picture=shown]").length, 2));
			await press("Send again");
		}
		await waitFor(() => assert.equal(sent.length, 3));
		isWith(sent[2], "Look", FIRST);
		// That one went in. The draft is whole, and goes with the second picture.
		await waitFor(() => assert.equal(off(), false));
		assert.equal(box.value, "Look");
		await press("Send");
		await waitFor(() => isWith(sent[3], "Look", second));
		assert.deepEqual(page.errors, []);
	});

	it("stays open in a tool when another tab sends the message, and when the line was lost", async () => {
		const { head, put, press, shown, trays } = await chat([]);
		put.resolve(new Response("{}"));
		await shown();
		await press("Open it");
		const open = page.screen.getByRole("button", { name: "Open it" });
		chatStore({ ...page.host }, ids.person("anna"), "t1").setDraft({ text: "" });
		window.dispatchEvent(new StorageEvent("storage"));
		await waitFor(() => assert.equal(trays(), 0));
		assert.equal(open.isConnected, true);
		const before = head.value;
		// The Pi reads the chat anew after that.
		head.set(UNREAD);
		await waitFor(() => assert.ok(page.screen.queryByRole("textbox", { name: "Message" }) === null));
		head.set(before);
		await page.screen.findByRole("textbox", { name: "Message" });
		assert.equal(open.isConnected, true);
		assert.deepEqual(page.errors, []);
	});

	it("stays open in a tool when its chat ends and another agent leads, which then gets the changed one", async () => {
		const { head, sent, box, line, put, press, off, isWith } = await chat([], FIRST, <ProjectChatView {...OLD} />);
		head.set({ ...head.value, terminal: "1" });
		// The box of a chat whose terminal is known is another one.
		await waitFor(() => assert.equal(box.isConnected, false));
		put.resolve(new Response("{}"));
		await press("Open it");
		const open = page.screen.getByRole("button", { name: "Open it" });
		const live = head.value;
		// Each of these alone took the box away, and the tool with it.
		head.set({ ...live, write: "no_record" });
		await waitFor(() => assert.equal(off(), true));
		head.set({ ...live, link: "ended" });
		await page.screen.findByText(/^The terminal ended/);
		page.render(<ProjectChatView {...OLD} ended name="Without an agent" />);
		await page.screen.findByRole("heading", { name: "Without an agent" });
		page.render(<ProjectChatView {...OLD} address="t2" name="New" terminal="2" />);
		await page.screen.findByRole("button", { name: "Open the new chat" });
		page.render(<ProjectChatView {...OLD} address="t2" ended name="New without an agent" terminal="2" />);
		await page.screen.findByText(/^New without an agent/);
		assert.equal(open.isConnected, true);

		// The box stays until the picture is on the Pi, and says when it does not come.
		line.isUp = false;
		await press("Change it");
		await press("Close it");
		await page.screen.findByRole("button", { name: "Send the picture again" });
		line.isUp = true;
		await press("Send the picture again");
		await waitFor(() => assert.equal(open.isConnected, false));
		page.render(<ProjectChatView {...OLD} address="t3" name="Third" terminal="3" />);
		head.set({ ...live, terminal: "3" });
		await waitFor(() => assert.equal(cannotTake(), false));
		await press("Take it along");
		await press("Send");
		await waitFor(() => isWith(sent[0], `Look\n\n${NOTE}`, CHANGED));
		assert.deepEqual(page.errors, []);
	});

	it("is not taken along to the next agent before the changed one is there", async () => {
		const { head, sent, line, put, press, shown, isWith } = await chat([], FIRST, <ProjectChatView {...OLD} />);
		head.set({ ...head.value, terminal: "1" });
		put.resolve(new Response("{}"));
		await shown();
		const wait = Promise.withResolvers<void>();
		line.wait = wait.promise;
		await press("Change it");
		page.render(<ProjectChatView {...OLD} address="t2" name="New" terminal="2" />);
		await press("Open the new chat");
		head.set({ ...head.value, terminal: "2" });
		await page.screen.findByRole("button", { name: "Take it along" });
		await page.screen.findByRole("textbox", { name: "Message" });
		assert.equal(cannotTake(), true);
		wait.resolve();
		await waitFor(() => assert.equal(cannotTake(), false));
		await press("Take it along");
		await press("Send");
		await waitFor(() => isWith(sent[0], `Look\n\n${NOTE}`, CHANGED));
		assert.deepEqual(page.errors, []);
	});

	for (const [size, first] of [
		["small", FIRST],
		["too large", LARGE],
	] as const)
		it(`does not take the place of a picture that another tab put there, but by a press: a ${size} one`, async () => {
			const { box, put, press, off, shown } = await chat([], first);
			put.resolve(new Response("{}"));
			if (first === FIRST) await shown();
			await press("Open it");
			const other = chatStore({ ...page.host }, ids.person("anna"), "t1");
			const theirs = { text: "Theirs", image: "/pi/images/img-9-abcdef.png", note: "Another note" };
			other.setDraft(theirs);
			window.dispatchEvent(new StorageEvent("storage"));
			await waitFor(() => assert.equal(box.value, "Theirs"));
			await press("Change it");
			await press("Close it");
			await page.screen.findByRole("button", { name: "Send the picture again" });
			assert.deepEqual([other.read().draft, off()], [theirs, true]);
			await press("Send the picture again");
			const image = PATHS[first === FIRST ? 1 : 0];
			await waitFor(() => assert.deepEqual(other.read().draft, { text: "Theirs", image, note: NOTE }));
			assert.deepEqual(page.errors, []);
		});

	it("goes after a tool made it smaller, when it was too large for a message", async () => {
		const { sent, press, shown } = await chat([], LARGE);
		await press("Change it");
		await shown();
		await press("Send");
		await waitFor(() => assert.deepEqual(sent, [`Look\n\n${NOTE}\n\n${LINE}`]));
		assert.deepEqual(page.errors, []);
	});
});
