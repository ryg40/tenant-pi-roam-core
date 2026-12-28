// Behavioral tests for `tenant.toasts`: auto-dismiss times (`failed` stays), pause under pointer, closed id never
// returning, focus safety, off-origin link refusal, 4th failure displacement, Escape handoff, Open focus behavior,
// waiting-to-failure escalation, and stale drag cancellation.

import assert from "node:assert/strict";
import { afterEach, describe, it, type TestContext } from "node:test";
import { BACKGROUND_CONTEXT as context, defineFacet } from "@earendil-works/pi-roam/v1";
import { DESKTOP, ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { pageHold, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { fireEvent, waitFor, within } from "@testing-library/dom";
import { type Toast, ToastItems } from "../slot.ts";
import toasts from "../web.tsx";

type Sender = (toast: Toast) => void;

let sendToast: Sender | undefined;
let page: PageStandIns | undefined;

function StandInSender() {
	const [, setToasts] = usePageSlot(ToastItems);
	sendToast = (next: Toast) => {
		setToasts((now) => [...now.filter((one) => one.id !== next.id), next]);
	};
	return null;
}

afterEach(async () => {
	sendToast = undefined;
	const opened = page;
	page = undefined;
	if (opened !== undefined) await opened.close(context);
});

async function openToasts(): Promise<PageStandIns> {
	page = await pageStandIns(
		{
			as: { person: ids.person("anna"), name: "Anna", owner: true },
			builtIns: ["things"],
			facets: [
				{ name: "tenant.toasts", facet: toasts },
				{ name: "tenant.toast-stand-in", facet: defineFacet((_host, self) => pageHold(self, StandInSender)) },
			],
			viewport: DESKTOP,
			address: "/",
		},
		context,
	);
	page.render(<main />);
	await waitFor(() => assert.ok(sendToast !== undefined, "stand-in sender mounted"));
	return page;
}

function sample(id: string, kind: Toast["kind"], title: string, path = "/?app=tenant.artifacts.stored-pages"): Toast {
	return {
		id,
		source: { name: "Artifactr", icon: "description" },
		title,
		body: "sample-repo",
		kind,
		link: { path, label: "Open" },
	};
}

/** Yields to React's MessageChannel scheduler so commits and effects finish even with `setTimeout` mocked. */
async function flush(): Promise<void> {
	for (let turn = 0; turn < 6; turn += 1) {
		await new Promise<void>((resolve) => setImmediate(resolve));
	}
}

async function push(toast: Toast): Promise<void> {
	sendToast!(toast);
	await flush();
}

/** Mocks `setTimeout` and wires `performance.now()` to the fake clock so monotonic timers advance in step. */
function enableClock(t: TestContext): void {
	t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
	const start = Date.now();
	t.mock.method(performance, "now", () => Date.now() - start);
}

async function tick(t: TestContext, ms: number): Promise<void> {
	t.mock.timers.tick(ms);
	await flush();
}

/** Finishes the CSS exit transition on `item` as a real browser does, without naming a transition property. */
async function endMotion(item: HTMLElement): Promise<void> {
	item.dispatchEvent(new Event("transitionend", { bubbles: true }));
	await flush();
}

function toastItem(opened: PageStandIns, title: string): HTMLElement {
	return opened.screen.getByRole("listitem", { name: title });
}

function queryToastItem(opened: PageStandIns, title: string): HTMLElement | null {
	return opened.screen.queryByRole("listitem", { name: title });
}

describe("tenant.toasts", () => {
	it("keeps failed toasts and removes done after 6 s and new after 12 s", async (t) => {
		const opened = await openToasts();
		enableClock(t);
		try {
			await push(sample("t-new", "new", "New arrival"));
			await push(sample("t-done", "done", "Build finished"));
			await push(sample("t-fail", "failed", "Save failed"));

			const newCard = toastItem(opened, "New arrival");
			const doneCard = toastItem(opened, "Build finished");
			toastItem(opened, "Save failed");

			await tick(t, 5_999);
			await endMotion(doneCard);
			assert.ok(queryToastItem(opened, "Build finished") !== null, "done stays until 6 s");
			assert.ok(queryToastItem(opened, "New arrival") !== null, "new stays before 12 s");

			await tick(t, 1);
			await endMotion(doneCard);
			assert.ok(queryToastItem(opened, "Build finished") === null, "done goes after 6 s");
			assert.ok(queryToastItem(opened, "New arrival") !== null, "new still shown at 6 s");
			assert.ok(queryToastItem(opened, "Save failed") !== null, "failed still shown");

			await tick(t, 5_999);
			await endMotion(newCard);
			assert.ok(queryToastItem(opened, "New arrival") !== null, "new stays until 12 s");

			await tick(t, 1);
			await endMotion(newCard);
			assert.ok(queryToastItem(opened, "New arrival") === null, "new goes after 12 s");
			assert.ok(queryToastItem(opened, "Save failed") !== null, "failed stays after 12 s");

			await tick(t, 60_000);
			const failCard = toastItem(opened, "Save failed");
			await endMotion(failCard);
			assert.ok(queryToastItem(opened, "Save failed") !== null, "failed stays until closed");
			assert.deepEqual(opened.errors, []);
		} finally {
			t.mock.timers.reset();
		}
	});

	it("pauses the auto-dismiss timer while the pointer is on the toasts", async (t) => {
		const opened = await openToasts();
		enableClock(t);
		try {
			await push(sample("t-hover", "done", "Export ready"));
			const card = toastItem(opened, "Export ready");

			await tick(t, 3_000);
			assert.ok(queryToastItem(opened, "Export ready") !== null);

			fireEvent.pointerOver(card, { pointerType: "mouse" });
			await flush();
			await tick(t, 20_000);
			await endMotion(card);
			assert.ok(queryToastItem(opened, "Export ready") !== null, "stays while pointer hovers");

			fireEvent.pointerOut(card, { pointerType: "mouse" });
			await flush();
			await tick(t, 2_999);
			await endMotion(card);
			assert.ok(queryToastItem(opened, "Export ready") !== null, "keeps remaining 3 s after pointer leaves");

			await tick(t, 1);
			await endMotion(card);
			assert.ok(queryToastItem(opened, "Export ready") === null, "closes once remaining time elapses");
			assert.deepEqual(opened.errors, []);
		} finally {
			t.mock.timers.reset();
		}
	});

	it("never brings back an id that was closed", async () => {
		const opened = await openToasts();
		await push(sample("once-1", "new", "First notice"));
		const first = toastItem(opened, "First notice");

		fireEvent.click(within(first).getByRole("button", { name: "Close" }));
		await flush();
		await endMotion(first);
		assert.ok(queryToastItem(opened, "First notice") === null, "closed toast removed");

		await push(sample("once-1", "new", "First notice again"));
		assert.ok(queryToastItem(opened, "First notice again") === null, "closed id does not return");

		await push(sample("once-2", "new", "Second notice"));
		assert.ok(queryToastItem(opened, "Second notice") !== null, "new id still appears");
		assert.deepEqual(opened.errors, []);
	});

	it("never takes focus when a toast appears or is closed with the pointer", async () => {
		const opened = await openToasts();
		const input = document.createElement("input");
		input.setAttribute("aria-label", "Command line");
		document.body.append(input);
		try {
			const field = opened.screen.getByRole("textbox", { name: "Command line" });
			field.focus();
			assert.ok(document.activeElement === field, "input starts focused");

			await push(sample("focus-1", "new", "Background arrival"));
			await push(sample("focus-2", "failed", "Background failure"));
			toastItem(opened, "Background arrival");
			const failure = toastItem(opened, "Background failure");
			assert.ok(document.activeElement === field, "toasts never take focus on arrival");

			await opened.user.click(within(failure).getByRole("button", { name: "Close" }));
			assert.ok(document.activeElement === field, "clicking close with mouse keeps focus on input");
			await endMotion(failure);
			assert.ok(queryToastItem(opened, "Background failure") === null, "closed failure removed");
			assert.deepEqual(opened.errors, []);
		} finally {
			input.remove();
		}
	});

	it("omits Open when a link leaves this origin", async () => {
		const opened = await openToasts();
		const blocked = [
			{ id: "bad-scheme-rel", title: "Scheme relative", path: "//other.invalid/page" },
			{ id: "bad-backslash", title: "Backslash host", path: "/\\other.invalid/page" },
			{ id: "bad-tab", title: "Tab after slash", path: "/\t/other.invalid/page" },
			{ id: "bad-js", title: "Javascript URL", path: "javascript:alert(1)" },
		] as const;

		for (const item of blocked) {
			await push(sample(item.id, "failed", item.title, item.path));
			const card = toastItem(opened, item.title);
			assert.ok(within(card).queryByRole("link", { name: "Open" }) === null, `no Open for ${item.title}`);
			fireEvent.click(within(card).getByRole("button", { name: "Close" }));
			await flush();
			await endMotion(card);
		}

		await push(sample("good-link", "new", "Same origin", "/?app=tenant.artifacts.stored-pages"));
		const good = toastItem(opened, "Same origin");
		assert.ok(within(good).getByRole("link", { name: "Open" }), "keeps Open for same-origin path");
		assert.deepEqual(opened.errors, []);
	});

	it("shows a fourth failure at once and brings the displaced one back", async () => {
		const opened = await openToasts();
		await push(sample("f-1", "failed", "First failure"));
		await push(sample("f-2", "failed", "Second failure"));
		await push(sample("f-3", "failed", "Third failure"));

		const first = toastItem(opened, "First failure");
		toastItem(opened, "Second failure");
		toastItem(opened, "Third failure");

		await push(sample("f-4", "failed", "Fourth failure"));
		const fourth = toastItem(opened, "Fourth failure");
		assert.ok(opened.screen.getByText(/\b1\b/), "shows waiting count");

		await endMotion(first);
		assert.ok(queryToastItem(opened, "First failure") === null, "oldest failure displaced to waiting");
		toastItem(opened, "Second failure");
		toastItem(opened, "Third failure");
		toastItem(opened, "Fourth failure");

		fireEvent.click(within(fourth).getByRole("button", { name: "Close" }));
		await flush();
		await endMotion(fourth);

		assert.ok(queryToastItem(opened, "Fourth failure") === null, "fourth failure removed");
		toastItem(opened, "First failure");
		assert.ok(opened.screen.queryByText(/\b1\b/) === null, "waiting count clears once displaced returns");
		assert.deepEqual(opened.errors, []);
	});

	it("moves focus to the next toast on Escape and returns to the field after the last", async () => {
		const opened = await openToasts();
		const input = document.createElement("input");
		input.setAttribute("aria-label", "Command line");
		document.body.append(input);
		try {
			const field = opened.screen.getByRole("textbox", { name: "Command line" });
			await push(sample("esc-1", "new", "Older toast"));
			await push(sample("esc-2", "failed", "Newer toast"));

			const newer = toastItem(opened, "Newer toast");
			const older = toastItem(opened, "Older toast");

			field.focus();
			assert.ok(document.activeElement === field, "field starts focused");

			await opened.user.tab();
			assert.ok(newer.contains(document.activeElement), "Tab reaches the first toast");

			await opened.user.keyboard("{Escape}");
			assert.ok(older.contains(document.activeElement), "Escape moves focus to the next toast");
			await endMotion(newer);
			assert.ok(queryToastItem(opened, "Newer toast") === null, "newer toast removed");

			await opened.user.keyboard("{Escape}");
			assert.ok(document.activeElement === field, "Escape on the last toast restores focus to the field");
			await endMotion(older);
			assert.ok(queryToastItem(opened, "Older toast") === null, "older toast removed");
			assert.deepEqual(opened.errors, []);
		} finally {
			input.remove();
		}
	});

	it("keeps focus at press on Open and leaves focus on no other toast after activation", async () => {
		const opened = await openToasts();
		const input = document.createElement("input");
		input.setAttribute("aria-label", "Command line");
		document.body.append(input);
		try {
			const field = opened.screen.getByRole("textbox", { name: "Command line" });
			await push(sample("open-1", "new", "Older toast"));
			await push(sample("open-2", "failed", "Newer toast"));

			const older = toastItem(opened, "Older toast");
			const newer = toastItem(opened, "Newer toast");
			const openLink = within(newer).getByRole("link", { name: "Open" });

			field.focus();
			assert.ok(document.activeElement === field, "field starts focused");

			for (const button of [0, 1, 2]) {
				assert.equal(
					fireEvent.mouseDown(openLink, { button }),
					false,
					`mousedown button ${button} on Open prevents focus theft`,
				);
			}

			await opened.user.click(openLink);
			assert.ok(!older.contains(document.activeElement), "clicking Open leaves focus on no other toast");
			await endMotion(newer);
			assert.ok(queryToastItem(opened, "Newer toast") === null, "clicked toast removed");

			await push(sample("open-3", "new", "Latest toast"));
			const latest = toastItem(opened, "Latest toast");
			field.focus();
			await opened.user.tab();
			assert.ok(
				document.activeElement === within(latest).getByRole("link", { name: "Open" }),
				"Tab reaches the Open link",
			);

			await opened.user.keyboard("{Enter}");
			assert.ok(!older.contains(document.activeElement), "Enter on Open leaves focus on no other toast");
			assert.ok(document.activeElement !== field, "Enter on Open does not restore focus to the old place");
			await endMotion(latest);
			assert.ok(queryToastItem(opened, "Latest toast") === null, "opened toast removed");
			assert.ok(queryToastItem(opened, "Older toast") !== null, "other toast stays");
			assert.deepEqual(opened.errors, []);
		} finally {
			input.remove();
		}
	});

	it("re-announces a waiting failure after downgrade and escalation without repeating on promotion", async () => {
		const opened = await openToasts();
		const alerts: string[] = [];
		const observer = new MutationObserver((records) => {
			for (const record of records) {
				for (const node of record.addedNodes) alerts.push(node.textContent ?? "");
			}
		});
		observer.observe(opened.screen.getByRole("alert"), { childList: true });
		try {
			await push({ ...sample("e-w", "failed", "Build upload"), tag: "Sync" });
			const initial = toastItem(opened, "Build upload");
			await push(sample("e-1", "failed", "First failure"));
			await push(sample("e-2", "failed", "Second failure"));
			await push(sample("e-3", "failed", "Third failure"));
			await endMotion(initial);
			assert.equal(
				alerts.filter((text) => text.includes("Build upload")).length,
				1,
				"initial failure is announced once before displacement",
			);

			const shown = [
				toastItem(opened, "First failure"),
				toastItem(opened, "Second failure"),
				toastItem(opened, "Third failure"),
			];
			await push({ ...sample("e-w", "new", "Build upload"), tag: "Sync" });
			await push({ ...sample("e-w", "failed", "Build upload"), tag: "Sync" });
			for (const item of shown) await endMotion(item);

			assert.equal(
				opened.screen.queryAllByRole("listitem", { name: "Build upload" }).length,
				1,
				"escalated waiting toast stands once",
			);
			assert.ok(queryToastItem(opened, "Second failure") !== null, "second failure stays visible");
			assert.ok(queryToastItem(opened, "Third failure") !== null, "third failure stays visible");
			assert.ok(queryToastItem(opened, "First failure") === null, "only one toast was pushed away");
			assert.ok(opened.screen.getByText(/\b1\b/), "waiting count reflects the one displaced toast");
			assert.equal(
				alerts.filter((text) => text.includes("Build upload")).length,
				2,
				"re-escalated failure is written to the alert region again once",
			);

			fireEvent.click(within(toastItem(opened, "Third failure")).getByRole("button", { name: "Close" }));
			await flush();
			await endMotion(shown[2]);
			toastItem(opened, "First failure");
			assert.equal(
				alerts.filter((text) => text.includes("First failure")).length,
				1,
				"promoting a waiting failure does not re-announce it",
			);
			assert.deepEqual(opened.errors, []);
		} finally {
			observer.disconnect();
		}
	});

	it("ends a drag when the pointer returns with no button held and does not close on a later click", async () => {
		const opened = await openToasts();
		await push(sample("stale-1", "failed", "Keep failure"));
		const card = toastItem(opened, "Keep failure");

		fireEvent.pointerDown(card, {
			pointerId: 1,
			button: 0,
			buttons: 1,
			clientX: 100,
			clientY: 2,
			pointerType: "mouse",
		});
		fireEvent.pointerUp(document.body, {
			pointerId: 1,
			button: 0,
			buttons: 0,
			clientX: 100,
			clientY: -20,
			pointerType: "mouse",
		});
		fireEvent.pointerMove(card, { pointerId: 1, buttons: 0, clientX: 200, clientY: 10, pointerType: "mouse" });

		fireEvent.pointerDown(card, {
			pointerId: 1,
			button: 0,
			buttons: 1,
			clientX: 200,
			clientY: 10,
			pointerType: "mouse",
		});
		fireEvent.pointerUp(card, {
			pointerId: 1,
			button: 0,
			buttons: 0,
			clientX: 200,
			clientY: 10,
			pointerType: "mouse",
		});
		await flush();
		await endMotion(card);
		assert.ok(queryToastItem(opened, "Keep failure") !== null, "a later plain click closes nothing");
		assert.deepEqual(opened.errors, []);
	});

	it("closes a toast on touch swipe when pointer capture moves from a child to the card", async () => {
		const opened = await openToasts();
		await push(sample("swipe-1", "failed", "Swipe failure"));
		const card = toastItem(opened, "Swipe failure");
		const title = within(card).getByText("Swipe failure");

		fireEvent.pointerDown(title, {
			pointerId: 2,
			button: 0,
			buttons: 1,
			clientX: 100,
			clientY: 10,
			pointerType: "touch",
		});
		fireEvent.pointerMove(title, { pointerId: 2, buttons: 1, clientX: 250, clientY: 10, pointerType: "touch" });
		fireEvent.lostPointerCapture(title, { pointerId: 2 });
		// Route an outside release through the page stand-in's capture record so missing capture fails the swipe.
		fireEvent.pointerUp(card.hasPointerCapture(2) ? card : document.body, {
			pointerId: 2,
			button: 0,
			buttons: 0,
			clientX: 250,
			clientY: 10,
			pointerType: "touch",
		});
		await flush();
		await endMotion(card);

		assert.ok(queryToastItem(opened, "Swipe failure") === null, "touch swipe closes the toast");
		assert.deepEqual(opened.errors, []);
	});
});
