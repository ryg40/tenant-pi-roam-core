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
import { fireEvent, waitFor } from "@testing-library/dom";
import { UNREAD } from "../follow.ts";
import { HcInbox, HcThread, type Head, type Inbox, type Item, Row } from "../own.ts";
import { ThreadView } from "../thread-view.tsx";

const LIVE: Head = { ...UNREAD, link: "live", confirmed: true, session: "s1", write: "yes", state: "working" };

const row = (n: number, item: Item): Row => ({ key: `1|${n}`, n, at: (n * 1000) as EpochMs, cut: false, item });
const text = (n: number, words: string) => row(n, { kind: "message", text: words });

let page: PageStandIns;
afterEach(() => page.close(context));

/** The page with a chat of `rows`; `body` gives the long text of a step. */
async function opened(rows: readonly Row[], body: () => Promise<string | null>) {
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
					more: never,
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
	await page.user.click(await page.screen.findByRole("button", { name: /1 step/ }));
	await waitFor(() => assert.ok(shown("1|1") !== null));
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
