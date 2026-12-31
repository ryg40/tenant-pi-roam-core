// Behavioral page test for Walkr's rail count, arrival toasts, and bottom-left result toast (Retry after Not confirmed
// sending the exact same body once, Answer sent only after Walkr confirms it, joining an in-flight Retry across
// unmount without losing words held only in pending, and keeping unrelated open failures intact).

import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, before, describe, it } from "node:test";
import { pathToFileURL } from "node:url";
import { allow, constant, BACKGROUND_CONTEXT as context, invalid } from "@earendil-works/pi-roam/v1";
import { DESKTOP, ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandIn, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { slotOf } from "@earendil-works/pi-roam/v1/web";
import { fireEvent, getByRole, queryByRole, waitFor } from "@testing-library/dom";
import { JSDOM } from "jsdom";
import { PageCounts, WalkrApp, type WalkrShown, walkrPath } from "../hold.ts";
import { PageEntry } from "../own.ts";
import { ToastItems } from "../toast-slot.ts";
import {
	NO_WALKR_ARRIVALS,
	type PassAnswer,
	type PassRequest,
	type WalkrArrivals,
	WalkrBridge,
	WalkrWaiting,
} from "../walkr-own.ts";
import {
	beginWalkrSend,
	dismissWalkrOutcome,
	EMPTY_WALKR_RESULT,
	finishWalkrSend,
	shownWalkrOutcome,
} from "../walkr-result-state.ts";
import { WALKR_HOST_KEY, type WalkrActionRequest, type WalkrHost } from "../walkr-ui/src/types.ts";
import { WALKR_DIGEST, WALKR_FILES, WALKR_HTML } from "../walkr-ui/walkr-ui.mjs";
import { WalkrView } from "../walkr-view.tsx";
import servrWeb from "../web.tsx";

const SESSION_X = "20260101T000000Z-aaaaaaaaaaaa";
const SESSION_Y = "20260101T000100Z-bbbbbbbbbbbb";
const SESSION_Z = "20260101T000200Z-cccccccccccc";
const SESSION_ARRIVE_1 = "20260101T000300Z-dddddddddddd";
const SESSION_ARRIVE_2 = "20260101T000400Z-eeeeeeeeeeee";
const SESSION_ARRIVE_3 = "20260101T000500Z-ffffffffffff";

function makeSession(id: string, title: string) {
	return {
		sessionId: id,
		ref: id,
		type: "compare",
		workflow: "compare",
		title,
		status: "open",
		revision: 1,
		createdAt: "2026-01-01T00:00:00Z",
		updatedAt: "2026-01-01T00:00:00Z",
		isNew: false,
		result: null as Record<string, unknown> | null,
		clarifications: [],
		brief: "Pick one.",
		question: "Which fits?",
		options: [
			{ optionId: "a", label: "Alpha", format: "text", content: "Option A" },
			{ optionId: "b", label: "Beta", format: "text", content: "Option B" },
		],
	};
}

let bundleDir = "";
let bootSeq = 0;
let page: PageStandIns | undefined;

before(async () => {
	bundleDir = await mkdtemp(join(tmpdir(), "walkr-wire-"));
	for (const [name, file] of Object.entries(WALKR_FILES)) {
		await writeFile(join(bundleDir, name), file.body);
	}
	await writeFile(join(bundleDir, "package.json"), '{"type":"module"}');
});

after(async () => {
	if (bundleDir !== "") await rm(bundleDir, { recursive: true, force: true });
});

afterEach(async () => {
	const opened = page;
	page = undefined;
	if (opened !== undefined) await opened.close(context);
});

/** Boots the real compiled Walkr bundle inside a child JSDOM window bound to the mounted iframe's `WalkrHost`. */
async function bootIframe(iframe: HTMLIFrameElement & { [WALKR_HOST_KEY]?: WalkrHost }) {
	// React 19 StrictMode replays mount effects on a later `setImmediate`; let it finish before binding JSDOM.
	await new Promise<void>((resolve) => setImmediate(resolve));
	assert.ok(iframe[WALKR_HOST_KEY] !== undefined, "iframe host attached");
	// Capture host storage before shadowing `globalThis.window` so the getters never recurse into the child Proxy.
	const hostLocal = window.localStorage;
	const hostSession = window.sessionStorage;
	const dom = new JSDOM(WALKR_HTML, { url: "http://localhost/x/", pretendToBeVisual: true });
	const w = dom.window;
	Object.defineProperty(w, "matchMedia", {
		configurable: true,
		value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
	});
	Object.defineProperty(w, "localStorage", { configurable: true, get: () => hostLocal });
	Object.defineProperty(w, "sessionStorage", { configurable: true, get: () => hostSession });

	const keys = ["window", "document", "MutationObserver", "HTMLElement", "Node", "Event"] as const;
	const saved = new Map<string, PropertyDescriptor | undefined>();
	const setGlobal = (k: string, value: unknown) =>
		Object.defineProperty(globalThis, k, { configurable: true, writable: true, value });
	for (const k of keys) saved.set(k, Object.getOwnPropertyDescriptor(globalThis, k));
	setGlobal("document", w.document);
	setGlobal("MutationObserver", w.MutationObserver);
	setGlobal("HTMLElement", w.HTMLElement);
	setGlobal("Node", w.Node);
	setGlobal("Event", w.Event);
	setGlobal(
		"window",
		new Proxy(w, {
			get(target, prop) {
				if (prop === "frameElement") return iframe;
				const value = Reflect.get(target, prop, target) as unknown;
				return typeof value === "function" && !/^[A-Z]/.test(String(prop))
					? (value as (...args: unknown[]) => unknown).bind(target)
					: value;
			},
		}),
	);

	const restoreGlobals = () => {
		for (const [k, desc] of saved) {
			if (desc === undefined) delete (globalThis as Record<string, unknown>)[k];
			else Object.defineProperty(globalThis, k, desc);
		}
	};

	try {
		await import(`${pathToFileURL(join(bundleDir, "app.js")).href}?${++bootSeq}`);
	} finally {
		restoreGlobals();
	}
	await waitFor(() => assert.ok(w.document.querySelector("#decision textarea") !== null));

	const d = w.document;
	return {
		d,
		pick(val: string) {
			const input = [
				...d.querySelectorAll<HTMLInputElement>("#decision input[type=radio],#decision input[type=checkbox]"),
			].find((el) => el.value === val);
			assert.ok(input !== undefined, `pick ${val}`);
			input.click();
		},
		type(text: string) {
			const field = d.querySelector<HTMLTextAreaElement>("#decision textarea");
			assert.ok(field !== null, "decision textarea");
			field.value = text;
			field.dispatchEvent(new w.Event("input", { bubbles: true }));
		},
		submit() {
			const btn = d.querySelector<HTMLButtonElement>('#decision [data-a2ui-id="submit"]');
			assert.ok(btn !== null && !btn.disabled, "submit button enabled");
			btn.click();
		},
		close() {
			w.close();
		},
	};
}

describe("Walkr rail count, arrival toasts, and result toast retry", () => {
	it("publishes counts and arrivals on OwnerLinks, retries Not confirmed once with the same body, and joins an in-flight retry across unmount", async () => {
		let frameVisible = true;
		let origCheckVisibility: typeof HTMLElement.prototype.checkVisibility | undefined;
		let patchedProto: typeof HTMLElement.prototype | undefined;
		const framesToClose: Array<{ close: () => void }> = [];

		try {
			const waitingState = standInValue<{
				readonly count: number | null;
				readonly failed: boolean;
				readonly arrivals: WalkrArrivals;
			}>({ count: null, failed: false, arrivals: NO_WALKR_ARRIVALS });

			const views: Record<string, ReturnType<typeof makeSession>> = {
				[SESSION_X]: makeSession(SESSION_X, "Compare X"),
				[SESSION_Y]: makeSession(SESSION_Y, "Compare Y"),
				[SESSION_Z]: makeSession(SESSION_Z, "Compare Z"),
			};
			const posts: PassRequest[] = [];
			let postHandler: (request: PassRequest) => Promise<PassAnswer> = async () => ({
				kind: "answer",
				status: 200,
				body: {},
			});

			const standIn: StandIn = {
				serve: (host) => {
					host.serve(PageEntry, () => ({ shows: constant(true) }), { admit: () => constant(allow({})) });
					host.serve(
						WalkrWaiting,
						(_params, _principal, _admitted, self) => {
							const watched = waitingState.watch(self);
							return {
								count: self.derive([watched], ([now]) => now.count),
								failed: self.derive([watched], ([now]) => now.failed),
								arrivals: self.derive([watched], ([now]) => now.arrivals),
							};
						},
						{ admit: () => constant(allow({})) },
					);
					host.serve(
						WalkrBridge,
						() => ({
							digest: constant(WALKR_DIGEST),
							pass: async (request) => {
								if (request.method === "POST") {
									posts.push(request);
									return await postHandler(request);
								}
								const match = /sessions\/([^/]+)$/.exec(request.path);
								if (match !== null) {
									return { kind: "answer", status: 200, body: { view: structuredClone(views[match[1]!]) } };
								}
								return {
									kind: "answer",
									status: 200,
									body: {
										rows: Object.values(views).map((v) => ({ ...v, options: undefined })),
									},
								};
							},
						}),
						{ admit: () => constant(allow({})) },
					);
				},
			};

			page = await pageStandIns(
				{
					as: { person: ids.person("owner"), name: "Owner", owner: true },
					builtIns: ["things"],
					facets: [{ name: "tenant.servr", facet: servrWeb }],
					serve: [standIn],
					viewport: DESKTOP,
					address: "/",
				},
				context,
			);
			patchedProto = HTMLElement.prototype;
			origCheckVisibility = patchedProto.checkVisibility;
			patchedProto.checkVisibility = () => frameVisible;
			page.render(<main />);

			// 1. First full read publishes the rail count and emits no arrival toast.
			waitingState.set({ count: 1, failed: false, arrivals: { seq: 1, items: [] } });
			await waitFor(() => assert.equal(slotOf(page!.host, PageCounts).read()[WalkrApp]?.count, 1));
			assert.deepEqual(slotOf(page.host, ToastItems).read(), []);

			// 2. Next read with a new waiting session emits a WALKR · WAITING toast with Open link.
			waitingState.set({
				count: 2,
				failed: false,
				arrivals: { seq: 2, items: [{ id: SESSION_ARRIVE_1, title: "Design pick", repo: "demo-repo" }] },
			});
			await waitFor(() => assert.equal(slotOf(page!.host, ToastItems).read().length, 1));
			const [toast] = slotOf(page.host, ToastItems).read();
			assert.equal(toast?.tag, "Waiting");
			assert.equal(toast?.title, "Design pick");
			assert.equal(toast?.body, "demo-repo");
			assert.equal(toast?.link?.path, walkrPath({ kind: "session", id: SESSION_ARRIVE_1 }));
			assert.equal(toast?.link?.label, "Open");

			// 3. A failed read clears the rail count and makes the next full read a first one (no toast).
			waitingState.set({ count: 2, failed: true, arrivals: NO_WALKR_ARRIVALS });
			await waitFor(() => assert.equal(slotOf(page!.host, PageCounts).read()[WalkrApp], undefined));
			waitingState.set({
				count: 3,
				failed: false,
				arrivals: { seq: 3, items: [{ id: SESSION_ARRIVE_2, title: "During outage", repo: "demo-repo" }] },
			});
			await waitFor(() => assert.equal(slotOf(page!.host, PageCounts).read()[WalkrApp]?.count, 3));
			assert.equal(slotOf(page.host, ToastItems).read().length, 1);

			// 4. Mount WalkrView on session X: arrivals are suppressed while visible.
			const renderWalkr = (value: WalkrShown): void => {
				page!.render(
					<WalkrView
						focus={null}
						path={[]}
						root={null}
						route={{
							value,
							inner: [] as const,
							go: (next) => renderWalkr(next),
							replace: (next) => renderWalkr(next),
						}}
					/>,
				);
			};
			renderWalkr({ kind: "session", id: SESSION_X });
			const iframe = await waitFor(() => {
				const el = document.querySelector<HTMLIFrameElement & { [WALKR_HOST_KEY]?: WalkrHost }>(
					"[data-walkr-frame]",
				);
				assert.ok(el?.[WALKR_HOST_KEY] !== undefined);
				return el;
			});
			waitingState.set({
				count: 4,
				failed: false,
				arrivals: { seq: 4, items: [{ id: SESSION_ARRIVE_3, title: "While viewing", repo: "demo-repo" }] },
			});
			await waitFor(() => assert.equal(slotOf(page!.host, PageCounts).read()[WalkrApp]?.count, 4));
			assert.equal(slotOf(page.host, ToastItems).read().length, 1);

			// 5. Submit on X loses reply -> Not confirmed with Retry (no Close in its own session); Retry sends the exact
			// same body once and shows Answer sent only after Walkr confirms.
			const frame1 = await bootIframe(iframe);
			framesToClose.push(frame1);

			postHandler = async () => {
				throw invalid("args", "servr: connection");
			};
			frame1.pick("a");
			frame1.submit();
			await waitFor(() => {
				const alert = document.querySelector('[role="alert"]');
				assert.ok(alert?.textContent?.includes("Not confirmed"));
				assert.ok(!document.body.textContent?.includes("Answer sent"));
			});
			assert.equal(queryByRole(document.body, "button", { name: "Close" }) === null, true);
			// Switching the list tab to Archived and back moves the address but keeps X open: still no Close.
			frame1.d.getElementById("listArchived")!.click();
			await waitFor(() => assert.equal(iframe.dataset.walkrArchive, "true"));
			assert.equal(queryByRole(document.body, "button", { name: "Close" }) === null, true);
			frame1.d.getElementById("listActive")!.click();
			await waitFor(() => assert.equal(iframe.dataset.walkrArchive, undefined));
			assert.equal(queryByRole(document.body, "button", { name: "Close" }) === null, true);
			assert.equal(posts.length, 1);
			const firstBody = structuredClone(posts[0]!.body) as { readonly actionId: string; readonly pick: string };
			assert.equal(typeof firstBody.actionId, "string");
			assert.equal(firstBody.pick, "a");

			const retryGate = Promise.withResolvers<PassAnswer>();
			postHandler = () => retryGate.promise;
			const retryButton = getByRole(document.body, "button", { name: "Retry" }) as HTMLButtonElement;
			assert.equal(retryButton.disabled, false);
			fireEvent.click(retryButton);

			await waitFor(() => {
				assert.equal(posts.length, 2);
				assert.ok(document.body.textContent?.includes("Working…"));
				assert.ok(!document.body.textContent?.includes("Answer sent"));
				assert.ok(!document.body.textContent?.includes("Not confirmed"));
			});
			assert.deepEqual(posts[1]!.body, firstBody);
			assert.equal(posts[1]!.path, posts[0]!.path);

			const x = views[SESSION_X]!;
			x.status = "submitted";
			x.revision = 2;
			x.result = { actionId: firstBody.actionId, pick: "a", comments: {}, submittedAt: "2026-01-01T00:05:00Z" };
			retryGate.resolve({
				kind: "answer",
				status: 200,
				body: { view: structuredClone(x), result: { outcome: "submitted", replay: true, result: x.result } },
			});
			await waitFor(() => {
				assert.ok(document.body.textContent?.includes("Answer sent"));
				assert.equal(document.querySelector('[role="alert"]') === null, true);
			});
			assert.equal(posts.length, 2);

			// 6. Retry on Y whose words are only in pending: leave and return before the answer (no Not confirmed, one
			// request in all), then refusal arrives -> failure stands there, form unlocks, and words stay in place.
			renderWalkr({ kind: "session", id: SESSION_Y });
			await waitFor(() => assert.equal(frame1.d.getElementById("title")?.textContent, "Compare Y"));
			postHandler = async () => {
				throw invalid("args", "servr: connection");
			};
			frame1.pick("b");
			frame1.type("Only in pending words");
			frame1.submit();
			await waitFor(() => {
				const alert = document.querySelector('[role="alert"]');
				assert.ok(alert?.textContent?.includes("Not confirmed"));
			});
			assert.equal(posts.length, 3);
			for (const k of Object.keys(window.localStorage)) {
				if (k.includes(`draft:${SESSION_Y}`)) window.localStorage.removeItem(k);
			}
			assert.equal(
				Object.keys(window.localStorage).some((k) => k.includes(`draft:${SESSION_Y}`)),
				false,
			);

			const refuseGate = Promise.withResolvers<PassAnswer>();
			postHandler = () => refuseGate.promise;
			fireEvent.click(getByRole(document.body, "button", { name: "Retry" }));
			await waitFor(() => assert.equal(posts.length, 4));

			// Leave Walkr and return to Y before the server answers.
			frameVisible = false;
			page.render(<main />);
			await waitFor(() => assert.equal(document.querySelector("[data-walkr-frame]") === null, true));
			frameVisible = true;
			renderWalkr({ kind: "session", id: SESSION_Y });
			const iframe2 = await waitFor(() => {
				const el = document.querySelector<HTMLIFrameElement & { [WALKR_HOST_KEY]?: WalkrHost }>(
					"[data-walkr-frame]",
				);
				assert.ok(el?.[WALKR_HOST_KEY] !== undefined);
				return el;
			});
			const frame2 = await bootIframe(iframe2);
			framesToClose.push(frame2);
			assert.ok(!document.body.textContent?.includes("Not confirmed"), "no Not confirmed while retry is in flight");
			assert.equal(posts.length, 4);

			refuseGate.resolve({
				kind: "answer",
				status: 400,
				body: { error: { code: "INVALID_REQUEST", message: "Refused after return" } },
			});
			await waitFor(() => {
				const alert = document.querySelector('[role="alert"]');
				assert.ok(alert?.textContent?.includes("Refused after return"));
				const submitBtn = frame2.d.querySelector<HTMLButtonElement>('#decision [data-a2ui-id="submit"]');
				assert.ok(submitBtn !== null && !submitBtn.disabled);
			});
			assert.equal(
				frame2.d.querySelector<HTMLTextAreaElement>("#decision textarea")?.value,
				"Only in pending words",
			);
			assert.equal(posts.length, 4);

			// A success on another session Z never covers Y's open failure.
			renderWalkr({ kind: "session", id: SESSION_Z });
			await waitFor(() => assert.equal(frame2.d.getElementById("title")?.textContent, "Compare Z"));
			postHandler = async (req) => {
				const body = req.body as { readonly actionId: string; readonly pick: string };
				const z = views[SESSION_Z]!;
				z.status = "submitted";
				z.revision = 2;
				z.result = {
					actionId: body.actionId,
					pick: body.pick,
					comments: {},
					submittedAt: "2026-01-01T00:06:00Z",
				};
				return {
					kind: "answer",
					status: 200,
					body: { view: structuredClone(z), result: { outcome: "submitted", replay: false, result: z.result } },
				};
			};
			frame2.pick("a");
			frame2.submit();
			await waitFor(() => {
				assert.ok(!document.body.textContent?.includes("Working…"));
				const picked = frame2.d.querySelector<HTMLButtonElement>('#stage [data-pick="a"]');
				assert.equal(picked?.getAttribute("aria-pressed"), "true");
				assert.equal(picked?.disabled, true);
				assert.ok(
					frame2.d.querySelector('#decision [data-a2ui-id="submit"]:not(:disabled)') === null,
					"nothing to submit",
				);
			});
			const alertAfterZ = document.querySelector('[role="alert"]')?.textContent ?? "";
			assert.ok(alertAfterZ.includes("Compare Y"));
			assert.ok(alertAfterZ.includes("Refused after return"));

			// Closing dismisses the open failure.
			fireEvent.click(getByRole(document.body, "button", { name: "Close" }));
			await waitFor(() => assert.equal(document.querySelector('[role="alert"]') === null, true));
			assert.deepEqual(page.errors, []);
		} finally {
			for (const f of framesToClose) f.close();
			if (patchedProto !== undefined) {
				if (origCheckVisibility === undefined) delete (patchedProto as Partial<HTMLElement>).checkVisibility;
				else patchedProto.checkVisibility = origCheckVisibility;
			}
		}
	});

	it("keeps the earlier refused item and its Retry when a second item fails in the same session and is closed", () => {
		const req = (actionId: string, itemId: string): WalkrActionRequest => ({
			mode: "feedback",
			op: "respond",
			sessionId: SESSION_X,
			actionId,
			bodyJson: JSON.stringify({ actionId, responses: [{ itemId, decision: "submit" }] }),
			targets: [itemId],
		});
		const itemA = req("act-a", "item-a");
		const itemB = req("act-b", "item-b");

		const startA = beginWalkrSend(EMPTY_WALKR_RESULT, { request: itemA, title: "Feedback X", isRetry: false });
		const failA = finishWalkrSend(
			startA,
			itemA,
			"Feedback X",
			{ kind: "failed", message: "Item A refused", canRetry: true },
			true,
		);
		const startB = beginWalkrSend(failA, { request: itemB, title: "Feedback X", isRetry: false });
		const failB = finishWalkrSend(
			startB,
			itemB,
			"Feedback X",
			{ kind: "failed", message: "Item B refused", canRetry: true },
			true,
		);

		const shownB = shownWalkrOutcome(failB, SESSION_X);
		assert.ok(shownB !== null && shownB.kind === "failed");
		assert.equal(shownB.request.actionId, "act-b");
		assert.equal(shownB.canRetry, true);

		const afterCloseB = dismissWalkrOutcome(failB, shownB.id, SESSION_X);
		const shownA = shownWalkrOutcome(afterCloseB, SESSION_X);
		assert.ok(shownA !== null && shownA.kind === "failed");
		assert.equal(shownA.request.actionId, "act-a");
		assert.equal(shownA.message, "Item A refused");
		assert.equal(shownA.canRetry, true);
	});
});
