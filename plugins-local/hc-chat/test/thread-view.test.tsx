// A long chat while its agent writes: only the row that changed is drawn again, and what shows is never an old text.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, type EpochMs, ordered } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import {
	type PageStandIns,
	pageStandIns,
	type StandIn,
	standInRows,
	standInValue,
} from "@earendil-works/pi-roam/v1/testing/page";
import { fireEvent, waitFor, within } from "@testing-library/dom";
import { UNREAD } from "../follow.ts";
import { type Earlier, HcInbox, HcThread, type Head, type Inbox, type Item, Row } from "../own.ts";
import { ThreadView } from "../thread-view.tsx";

const LIVE: Head = { ...UNREAD, link: "live", confirmed: true, session: "s1", write: "yes", state: "working" };

const row = (n: number, item: Item): Row => ({ key: `1|${n}`, n, at: (n * 1000) as EpochMs, cut: false, item });
const text = (n: number, words: string) => row(n, { kind: "message", text: words });

let page: PageStandIns;
afterEach(() => page.close(context));

/** The page with a chat of `rows`; `body` gives the long text of a step. */
async function opened(rows: readonly Row[], body: () => Promise<string | null>, more?: () => Promise<Earlier>) {
	const list = standInRows("rows", ordered(Row, { key: ["key"], order: ["n"], direction: "desc" }), rows);
	const head = standInValue<Head>(LIVE);
	const never = async () => assert.fail("nobody acts here");
	const served: StandIn = {
		serve: (host) => {
			const admit = () => constant(allow({}));
			host.serve(
				HcInbox,
				(_params, _principal, _admitted, self) => ({
					inbox: standInValue<Inbox>({ kind: "reading" }).watch(self),
					again: never,
				}),
				{ admit },
			);
			host.serve(
				HcThread,
				(_params, _principal, _admitted, self) => ({
					head: head.watch(self),
					list: list.list(self, "list", { first: 60 }).value,
					more: more ?? never,
					body,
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
		{ as: { person: ids.person("anna"), name: "Anna", owner: true }, serve: [list, served] },
		context,
	);
	page.render(<ThreadView address="t1" />);
	return { list, head };
}

const shown = (key: string) => document.querySelector<HTMLElement>(`[data-key="${key}"]`);

it("draws one row for a new piece of an answer, and none for a change of the state", async () => {
	const rows = Array.from({ length: 20 }, (_, n) => text(n, `Text ${n}`));
	const { list, head } = await opened(rows, async () => null);
	await waitFor(() => assert.ok(shown("1|19") !== null));
	// The draws of the opening do not count.
	page.rendered("RowView");
	list.set(rows.with(19, text(19, "Text 19 goes on")));
	await waitFor(() => assert.ok(shown("1|19")?.textContent?.includes("goes on")));
	assert.deepEqual(page.rendered("RowView"), ["1|19"]);
	head.set({ ...LIVE, state: "idle" });
	await waitFor(() => assert.ok(document.querySelector('[data-hc-thread-head] [data-state="idle"]') !== null));
	assert.deepEqual(page.rendered("RowView"), []);
});

it("shows the end of an unfolded thought that grew while its text was on the way", async () => {
	const answers: ((words: string) => void)[] = [];
	const { list, head } = await opened(
		[row(1, { kind: "thinking", size: 3 })],
		() => new Promise((resolve) => answers.push(resolve)),
	);
	await page.user.click(await page.screen.findByRole("button", { name: "Thinking" }));
	await waitFor(() => assert.equal(answers.length, 1));
	list.set([row(1, { kind: "thinking", size: 7 })]);
	await waitFor(() => assert.equal(answers.length, 2));
	const words = () => shown("1|1")?.querySelector("pre")?.textContent;
	answers[1]?.("One two");
	await waitFor(() => assert.equal(words(), "One two"));
	answers[0]?.("One");
	// The late answer takes two turns to the page. Without them the next change overtakes it, and the check sees nothing.
	for (let turn = 0; turn < 2; turn++) await new Promise((settle) => setImmediate(settle));
	head.set({ ...LIVE, state: "idle" });
	await waitFor(() => assert.ok(document.querySelector('[data-hc-thread-head] [data-state="idle"]') !== null));
	assert.equal(words(), "One two");
	assert.deepEqual(page.errors, []);
});

it("shows the date of a message of yesterday when the first one of a new day comes", async (test) => {
	const evening = new Date(2026, 11, 22, 23, 59).getTime() as EpochMs;
	test.mock.timers.enable({ apis: ["Date"], now: evening });
	const first = { ...text(1, "Good night"), at: evening };
	const { list } = await opened([first], async () => null);
	await waitFor(() => assert.ok(shown("1|1") !== null));
	const time = () => shown("1|1")?.querySelector("time")?.textContent;
	const before = time();
	test.mock.timers.tick(120_000);
	list.set([first, { ...text(2, "Good morning"), at: Date.now() as EpochMs }]);
	await waitFor(() => assert.ok(shown("1|2") !== null));
	assert.notEqual(time(), before);
});

it("only a reader scrolling up crosses a handoff, with no live question from the former agent", async () => {
	const earlier: Earlier = {
		more: false,
		rows: [
			{ ...text(-1, ""), item: { kind: "handoff", from: "One", to: "Two", file: "read" } },
			row(-2, {
				kind: "question",
				state: "open",
				questions: [{ header: "", text: "Which?", answer: "", multi: false, options: [] }],
			}),
			text(-3, "Yesterday"),
		],
	};
	let read = false;
	const more = async () => {
		read = true;
		return earlier;
	};
	const { head } = await opened([text(0, "Today")], async () => null, more);
	const scroller = await page.screen.findByRole("region", { name: "Messages" });
	assert.ok(
		page.screen.queryByRole("button", { name: "Show earlier messages" }) === null,
		"no offer of earlier messages",
	);
	// Only a chat with a handoff label offers earlier messages. Going to the end on open asks for none.
	Object.defineProperties(scroller, { clientHeight: { value: 400 }, scrollHeight: { value: 600 } });
	const live = { ...LIVE, terminal: "123", hasParent: true };
	head.set(live);
	await page.screen.findByRole("button", { name: "Show earlier messages" });
	scroller.scrollTop = 200;
	fireEvent.scroll(scroller);
	assert.equal(read, false);
	scroller.scrollTop = 10;
	fireEvent.scroll(scroller);
	const keys = () => Array.from(scroller.querySelectorAll("[data-key]"), (e) => e.getAttribute("data-key"));
	const all = ["1|-3", "1|-2", "1|-1", "1|0"];
	await waitFor(() => assert.deepEqual(keys(), all));
	assert.ok(
		shown("1|-2")?.querySelector("[data-state], button, input") === null,
		"no state and no control in the row",
	);
	// A restart sends the unread head first. A rollback drops the label on the same live terminal.
	head.set(UNREAD);
	await waitFor(() => assert.deepEqual(keys(), ["1|0"]));
	head.set(live);
	await waitFor(() => assert.deepEqual(keys(), all));
	head.set({ ...live, hasParent: false });
	await waitFor(() => assert.deepEqual(keys(), ["1|0"]));
	assert.deepEqual(page.errors, []);
});

it("shows the end of new text until the reader scrolls up", async () => {
	const { list } = await opened([text(1, "Text 1"), text(2, "Text 2")], async () => null);
	const scroller = await page.screen.findByRole("region", { name: "Messages" });
	// The test page has no layout: a box of 400 that scrolls over `height`.
	let height = 1000;
	let top = 0;
	Object.defineProperties(scroller, {
		clientHeight: { get: () => 400 },
		scrollHeight: { get: () => height },
		scrollTop: {
			get: () => top,
			set: (next: number) => {
				top = Math.max(0, Math.min(next, height - 400));
			},
		},
	});
	const toEnd = () => document.querySelector<HTMLElement>("[data-hc-to-end]");
	const scrolled = () => fireEvent.scroll(scroller);
	scroller.scrollTop = 600;
	scrolled();
	scroller.scrollTop = 500;
	scrolled();
	await waitFor(() => assert.ok(toEnd() !== null, "the reader scrolled up"));
	await page.user.click(toEnd()!);
	assert.equal(top, 600);
	// A new line stands below before the event of the page's own scroll comes.
	height = 1040;
	scrolled();
	await waitFor(() => assert.ok(toEnd() === null, "nobody scrolled up"));
	assert.equal(top, 640, "whoever finds the reader at the end shows the end");
	// The oldest row goes and the page is moved up, then a new one of its height comes at the end: no size tells it, and
	// the oldest row stays the same one.
	height = 1000;
	top = 600;
	list.set([text(2, "Text 2")]);
	await waitFor(() => assert.ok(shown("1|1") === null));
	height = 1040;
	list.set([text(2, "Text 2"), text(3, "Text 3")]);
	await waitFor(() => assert.ok(shown("1|3") !== null));
	assert.equal(top, 640);
	scroller.scrollTop = 550;
	scrolled();
	await waitFor(() => assert.ok(toEnd() !== null, "the reader scrolled up again"));
});

it("points to the terminal for an open question only while its agent is in front, also for a guess", async () => {
	const questions = [{ header: "", text: "Which bed?", multi: false, options: [], answer: "" }];
	const { head } = await opened([row(1, { kind: "question", state: "open", questions })], async () => null);
	const points = () => /in the terminal/.test(shown("1|1")?.textContent ?? "");
	await waitFor(() => assert.ok(points()));
	head.set({ ...LIVE, confirmed: false, write: "no_record" });
	await waitFor(() => assert.ok(!points()));
	const guess: Head = { ...LIVE, confirmed: false, guessed: true, session: "", write: "guessed" };
	head.set(guess);
	await waitFor(() => assert.ok(points()));
	// The chat stays a guess: only the word on the agent tells that a shell is in front.
	head.set({ ...guess, write: "unsupported_agent" });
	await waitFor(() => assert.ok(!points()));
	assert.ok(shown("1|1")?.textContent?.includes("Which bed?"));
	assert.deepEqual(page.errors, []);
});

it("shows a removed picture as a note in its place, never as words of the person or of a tool", async () => {
	const removed = (type: string) => `[removed: picture image/${type}, 48213 bytes, sha256 0123456789abcdef]`;
	const quoted = `  What does ${removed("png")} mean?\n`;
	const prompt = (n: number, text: string, from = "") => row(n, { kind: "prompt", text, from });
	await opened(
		[
			prompt(1, `This bed.\n${removed("png")}\nThat bed.\n${removed("webp")}`),
			prompt(2, removed("png")),
			prompt(3, quoted),
			row(4, { kind: "tool", tool: "read", header: "read bed.png", arg: "bed.png", status: "ok", size: 100 }),
			prompt(5, `Both beds.\n[image: /tmp/img-12-abcdef.png]\n${removed("png")}`),
			prompt(6, `From a helper.\n${removed("png")}`, "worker-7"),
		],
		async () => `Read the file\n${removed("png")}\nDone`,
	);
	await waitFor(() => assert.ok(shown("1|6") !== null));
	const says = (key: string) => shown(key)?.textContent ?? "";
	const notes = (key: string) => shown(key)!.querySelectorAll("[data-hc-removed]").length;
	assert.match(says("1|1"), /This bed\..*PNG.*That bed\..*WEBP/s);
	assert.deepEqual(["1|1", "1|2", "1|3", "1|5"].map(notes), [2, 1, 0, 1]);
	assert.ok(says("1|3").includes(quoted));
	const copied = async (key: string) => {
		await page.user.click(within(shown(key)!).getByRole("button", { name: "Copy" }));
		return navigator.clipboard.readText();
	};
	assert.equal(await copied("1|1"), "This bed.\nThat bed.");
	assert.equal(await copied("1|3"), quoted);
	assert.equal(await copied("1|5"), "Both beds.");
	assert.ok(within(shown("1|2")!).queryByRole("button", { name: "Copy" }) === null, "there are no words to copy");
	await page.user.click(within(shown("1|4")!).getByRole("button", { name: /bed\.png/ }));
	await waitFor(() => assert.match(says("1|4"), /Read the file.*PNG.*Done/s));
	assert.equal(notes("1|6"), 0, "the folded line has only the words");
	await page.user.click(within(shown("1|6")!).getByRole("button", { name: /From a helper/ }));
	await waitFor(() => assert.equal(notes("1|6"), 1));
	for (const key of ["1|1", "1|2", "1|4", "1|5", "1|6"]) assert.ok(!says(key).includes("[removed"), key);
	assert.deepEqual(page.errors, []);
});
