// Behavioral page tests over real `OwnerLink`, `ListResult`, and compiled `artifactr-ui.js`:
// 1. Arrivals: emits a toast for an arrival from `UnopenedPages`, suppressed only while the live list element is visible.
// 2. Results: mixed Archive, refused Undo beside open failure, Undo reversal, lost archive confirmation vs lost delete
//    omission, persistence across unmount and Live/Archived switches, Working status, and Close cancelling Retry check.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { DESKTOP, ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandIn, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { slotOf } from "@earendil-works/pi-roam/v1/web";
import { fireEvent, waitFor, within } from "@testing-library/dom";
import { ArtifactsView } from "../artifacts-view.tsx";
import { ArtifactsApp, ListResult, PageCounts, pathTo, type Shown } from "../hold.ts";
import {
	type Arrivals,
	type ChangeAction,
	type ChangeOutcome,
	type Changes,
	NO_ARRIVALS,
	type PageList,
	type StoredPage,
	StoredPages,
	UnopenedPages,
} from "../own.ts";
import { ToastItems } from "../toast-slot.ts";
import artifacts from "../web.tsx";

const VERSION = "2026-01-02T03:04:05Z";
const makeRoute = (kind: "pages" | "archive") => ({
	value: { kind } as Shown,
	inner: [] as const,
	go: () => {},
	replace: () => {},
});
const PAGES_ROUTE = makeRoute("pages");
const ARCHIVE_ROUTE = makeRoute("archive");

function makePage(slug: string, title: string, repo = "demo-repo", overrides?: Partial<StoredPage>): StoredPage {
	return {
		slug,
		title,
		file: "page.html",
		repo,
		type: "HTML",
		created: VERSION,
		updated: null,
		version: VERSION,
		moveId: "",
		revision: 0,
		size: 120,
		archived: false,
		thumbnail: null,
		...overrides,
	};
}

function shimShadowDom(isVisible: () => boolean = () => true) {
	if (typeof CSSStyleSheet !== "undefined" && typeof CSSStyleSheet.prototype.replaceSync !== "function") {
		CSSStyleSheet.prototype.replaceSync = () => {};
	}
	if (typeof HTMLElement !== "undefined") {
		if (typeof HTMLElement.prototype.scrollIntoView !== "function") {
			HTMLElement.prototype.scrollIntoView = () => {};
		}
		HTMLElement.prototype.checkVisibility = isVisible;
	}
	if (typeof HTMLDialogElement !== "undefined" && typeof HTMLDialogElement.prototype.show !== "function") {
		HTMLDialogElement.prototype.show = function show(this: HTMLDialogElement) {
			this.setAttribute("open", "");
		};
		HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
			this.removeAttribute("open");
		};
	}
}

const bySlug = (items: readonly { readonly slug: string; readonly version: string; readonly moveId: string }[]) =>
	[...items]
		.map(({ slug, version, moveId }) => ({ slug, version, moveId }))
		.sort((a, b) => a.slug.localeCompare(b.slug));

let page: PageStandIns | undefined;

afterEach(async () => {
	const opened = page;
	page = undefined;
	if (opened !== undefined) await opened.close(context);
});

describe("artifacts toasts and results", () => {
	it("publishes the rail count and emits arrival toasts unless the live list element is visible", async () => {
		const slugA = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
		const slugB = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
		const slugC = "cccccccccccccccccccccccccccccccc";
		const slugD = "dddddddddddddddddddddddddddddddd";
		let listVisible = true;

		const unopenedState = standInValue<{
			slugs: string[] | null;
			failed: boolean;
			arrivals: Arrivals;
		}>({ slugs: null, failed: false, arrivals: NO_ARRIVALS });

		const standIn: StandIn = {
			serve: (host) => {
				host.serve(
					UnopenedPages,
					(_params, _principal, _admitted, self) => {
						const watched = unopenedState.watch(self);
						return {
							slugs: self.derive([watched], ([now]) => now.slugs),
							failed: self.derive([watched], ([now]) => now.failed),
							arrivals: self.derive([watched], ([now]) => now.arrivals),
						};
					},
					{ admit: () => constant(allow({})) },
				);
			},
		};

		page = await pageStandIns(
			{
				as: { person: ids.person("owner"), name: "Owner", owner: true },
				builtIns: ["things"],
				facets: [{ name: "tenant.artifacts", facet: artifacts }],
				serve: [standIn],
				viewport: DESKTOP,
				address: "/",
			},
			context,
		);
		shimShadowDom(() => listVisible);
		page.render(<main />);

		// First full read sets the rail count and emits no toast.
		unopenedState.set({ slugs: [slugA], failed: false, arrivals: { seq: 1, items: [] } });
		await waitFor(() => assert.equal(slotOf(page!.host, PageCounts).read()[ArtifactsApp]?.count, 1));
		assert.deepEqual(slotOf(page.host, ToastItems).read(), []);

		// Next read with a new arrival emits one toast.
		unopenedState.set({
			slugs: [slugB, slugA],
			failed: false,
			arrivals: { seq: 2, items: [{ slug: slugB, title: "Fresh design", repo: "beta" }] },
		});
		await waitFor(() => assert.equal(slotOf(page!.host, ToastItems).read().length, 1));
		const [firstToast] = slotOf(page.host, ToastItems).read();
		assert.equal(firstToast?.id, `artifacts:${slugB}`);
		assert.equal(firstToast?.kind, "new");
		assert.equal(firstToast?.title, "Fresh design");
		assert.equal(firstToast?.body, "beta");
		assert.equal(firstToast?.link?.path, pathTo({ kind: "page", slug: slugB }));

		// While the live list element is visible, arrivals are suppressed; once covered (checkVisibility false), they show.
		page.render(<div data-artifacts-list="live" />);
		unopenedState.set({
			slugs: [slugC, slugB, slugA],
			failed: false,
			arrivals: { seq: 3, items: [{ slug: slugC, title: "While viewing live", repo: "gamma" }] },
		});
		await waitFor(() => assert.equal(slotOf(page!.host, PageCounts).read()[ArtifactsApp]?.count, 3));
		assert.equal(slotOf(page.host, ToastItems).read().length, 1, "suppressed while live list is visible");

		listVisible = false;
		unopenedState.set({
			slugs: [slugD, slugC, slugB, slugA],
			failed: false,
			arrivals: { seq: 4, items: [{ slug: slugD, title: "Covered by page", repo: "delta" }] },
		});
		await waitFor(() => assert.equal(slotOf(page!.host, ToastItems).read().length, 2));
		assert.equal(slotOf(page.host, ToastItems).read().at(-1)?.id, `artifacts:${slugD}`);
		assert.deepEqual(page.errors, []);
	});

	it("keeps result state truthful across mixed Undo, refusals, lost replies, navigation, Working, and Retry Close", async () => {
		const pageA = makePage("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "First report", "alpha");
		const pageB = makePage("bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", "Second report", "beta");
		const pageC = makePage("cccccccccccccccccccccccccccccccc", "Third report", "gamma");
		const pageD = makePage("dddddddddddddddddddddddddddddddd", "Archived report", "delta", {
			archived: true,
			moveId: "old-m",
		});
		const pageE = makePage("eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee", "Refreshed report", "epsilon");

		let storePages: StoredPage[] = [pageA, pageB, pageC, pageD];
		let unseenSlugs: string[] = [pageA.slug, pageB.slug, pageC.slug];
		let nth = 1;
		let moveSeq = 0;
		let refuseArchive = new Set<string>();
		let refuseRestore = new Set<string>();
		let loseReplyAfterLanding = false;
		let writeGate: PromiseWithResolvers<void> | undefined;
		let refreshGate: PromiseWithResolvers<void> | undefined;
		let onRefresh: (() => void) | undefined;
		const sentChanges: Changes[] = [];
		const returnedMoves = new Map<string, string>();

		const listState = standInValue<PageList>({
			kind: "read",
			nth,
			pages: storePages,
			retention: "Retention: none",
			failure: null,
		});
		const unopenedState = standInValue<{
			slugs: string[] | null;
			failed: boolean;
			arrivals: Arrivals;
		}>({ slugs: unseenSlugs, failed: false, arrivals: { seq: 1, items: [] } });

		const publishStore = () => {
			nth += 1;
			listState.set({ kind: "read", nth, pages: storePages, retention: "Retention: none", failure: null });
			unopenedState.set({ slugs: [...unseenSlugs], failed: false, arrivals: { seq: 1, items: [] } });
		};

		const standIn: StandIn = {
			serve: (host) => {
				host.serve(
					StoredPages,
					(_params, _principal, _admitted, self) => ({
						list: listState.watch(self),
						refresh: async () => {
							if (refreshGate !== undefined) await refreshGate.promise;
							const hook = onRefresh;
							onRefresh = undefined;
							hook?.();
							return { ok: true, nth, unopened: unopenedState.value.slugs };
						},
						sync: async () => null,
						open: async () => ({ kind: "markdown" as const, text: "" }),
						download: async () => ({ url: "" }),
						pictures: async (requests) => requests.map(() => null),
						changes: async (batch) => {
							sentChanges.push(batch);
							if (writeGate !== undefined) await writeGate.promise;
							const outcomes: ChangeOutcome[] = [];
							const next = storePages.map((entry) => ({ ...entry }));
							for (const target of batch.items) {
								if (
									(batch.action === "archive" && refuseArchive.has(target.slug)) ||
									(batch.action === "restore" && refuseRestore.has(target.slug))
								) {
									outcomes.push({ kind: "refused", code: "STORE_ERROR" });
									continue;
								}
								const found = next.find((entry) => entry.slug === target.slug);
								if (found === undefined || found.version !== target.version || found.moveId !== target.moveId) {
									outcomes.push({ kind: "refused", code: "CHANGED" });
									continue;
								}
								if (batch.action === "archive" || batch.action === "restore") {
									const wantArchived = batch.action === "archive";
									if (found.archived === wantArchived) {
										outcomes.push({ kind: "refused", code: "CHANGED" });
										continue;
									}
									const moveId = `m-${++moveSeq}`;
									found.archived = wantArchived;
									found.moveId = moveId;
									returnedMoves.set(found.slug, moveId);
									unseenSlugs = unseenSlugs.filter((slug) => slug !== found.slug);
									outcomes.push({ kind: "done", moveId });
								} else if (batch.action === "seen") {
									unseenSlugs = unseenSlugs.filter((slug) => slug !== found.slug);
									outcomes.push({ kind: "done" });
								} else {
									const at = next.findIndex((entry) => entry.slug === found.slug);
									if (at >= 0) next.splice(at, 1);
									outcomes.push({ kind: "done" });
								}
							}
							storePages = next;
							publishStore();
							if (loseReplyAfterLanding) {
								loseReplyAfterLanding = false;
								throw new Error("connection lost");
							}
							return { outcomes, nth };
						},
					}),
					{ admit: () => constant(allow({})) },
				);
				host.serve(
					UnopenedPages,
					(_params, _principal, _admitted, self) => {
						const watched = unopenedState.watch(self);
						return {
							slugs: self.derive([watched], ([now]) => now.slugs),
							failed: self.derive([watched], ([now]) => now.failed),
							arrivals: self.derive([watched], ([now]) => now.arrivals),
						};
					},
					{ admit: () => constant(allow({})) },
				);
			},
		};

		page = await pageStandIns(
			{
				as: { person: ids.person("owner"), name: "Owner", owner: true },
				builtIns: ["things"],
				facets: [{ name: "tenant.artifacts", facet: artifacts }],
				serve: [standIn],
				viewport: DESKTOP,
				address: pathTo({ kind: "pages" }),
			},
			context,
		);
		shimShadowDom();

		const resultState = () => slotOf(page!.host, ListResult).read();
		const outcomeOf = (action: ChangeAction) => resultState().outcomes.find((one) => one.action === action);
		const doneOf = (action: ChangeAction) =>
			outcomeOf(action)
				?.done.map((e): [string, boolean] => [e.item.slug, e.undoable])
				.sort(([a], [b]) => a.localeCompare(b)) ?? [];
		const refusedOf = (action: ChangeAction) =>
			outcomeOf(action)
				?.refused.map(({ item }) => item.slug)
				.sort((a, b) => a.localeCompare(b)) ?? [];
		const unconfirmedOf = (action: ChangeAction) =>
			outcomeOf(action)
				?.unconfirmed.map((item) => item.slug)
				.sort((a, b) => a.localeCompare(b)) ?? [];

		const leave = async () => {
			page!.render(<main />);
			await waitFor(() => assert.ok(document.querySelector("[data-artifacts-list]") === null));
		};
		const row = (shadow: ShadowRoot, slug: string) => {
			const el = shadow.querySelector<HTMLElement>(`article[data-slug="${slug}"]`);
			assert.ok(el, `row ${slug}`);
			return el;
		};
		const rowButton = (shadow: ShadowRoot, slug: string, name: string) =>
			within(row(shadow, slug)).getByRole("button", { name });

		const mountList = async (kind: "pages" | "archive") => {
			page!.render(
				<ArtifactsView focus={null} path={[]} root={null} route={kind === "pages" ? PAGES_ROUTE : ARCHIVE_ROUTE} />,
			);
			const attr = kind === "pages" ? "live" : "archived";
			const expectedAction = kind === "pages" ? "Archive" : "Restore";
			return await waitFor(() => {
				const host = document.querySelector<HTMLElement>(`[data-artifacts-list="${attr}"]`);
				const article = host?.shadowRoot?.querySelector<HTMLElement>("article[data-slug]");
				assert.ok(
					article && within(article).queryByRole("button", { name: expectedAction }),
					`${attr} rows rendered`,
				);
				return host!.shadowRoot!;
			});
		};

		const clickReady = async (shadow: ShadowRoot, selector: string) => {
			const button = await waitFor(() => {
				const el = shadow.querySelector<HTMLButtonElement>(selector);
				assert.ok(el && !el.disabled, `${selector} ready`);
				return el;
			});
			fireEvent.click(button);
		};
		const closeToast = async (shadow: ShadowRoot) => {
			fireEvent.click(shadow.querySelector<HTMLButtonElement>("[data-artifacts-result-close]")!);
			await waitFor(() => assert.deepEqual(resultState().outcomes, []));
		};
		const expectSent = (
			action: ChangeAction,
			items: readonly { slug: string; version: string; moveId: string }[],
		) => {
			assert.equal(sentChanges.at(-1)?.action, action);
			assert.deepEqual(bySlug(sentChanges.at(-1)!.items), bySlug(items));
		};

		// 1. Mixed Archive [A, B, C] (B STORE_ERROR, C CHANGED by another window): shows working, persists across leave,
		//    survives unrelated "seen", and Retry sends only unchanged B (keeping A's Undo and C's refusal with note).
		let shadow = await mountList("pages");
		for (const slug of [pageA.slug, pageB.slug, pageC.slug]) {
			fireEvent.click(within(row(shadow, slug)).getByRole("checkbox"));
		}
		storePages = storePages.map((entry) =>
			entry.slug === pageC.slug ? { ...entry, archived: true, moveId: "other-m" } : entry,
		);
		refuseArchive = new Set([pageB.slug]);
		writeGate = Promise.withResolvers();
		const bulkArchive = await waitFor(() => {
			const el = [...shadow.querySelectorAll<HTMLButtonElement>("button")].find(
				(button) => button.textContent?.trim() === "Archive" && button.closest("article, aside, dialog") === null,
			);
			assert.ok(el && !el.disabled, "bulk Archive button ready");
			return el;
		});
		fireEvent.click(bulkArchive);
		await waitFor(() => {
			assert.equal(resultState().running?.kind, "write");
			assert.ok(shadow.querySelector('[data-artifacts-result="working"]'));
		});
		writeGate.resolve();
		writeGate = undefined;

		await waitFor(() => {
			const toast = shadow.querySelector<HTMLElement>('[data-artifacts-result="failed"]');
			assert.equal(toast?.getAttribute("role"), "alert");
			assert.deepEqual(doneOf("archive"), [[pageA.slug, true]]);
			assert.deepEqual(refusedOf("archive"), [pageB.slug, pageC.slug]);
			assert.ok(toast?.querySelector('[data-artifacts-outcome="archive"] [data-artifacts-result-undo]'));
			assert.ok(toast?.querySelector('[data-artifacts-outcome="archive"] [data-artifacts-result-retry]'));
		});
		const moveOfA = returnedMoves.get(pageA.slug)!;

		await leave();
		shadow = await mountList("pages");
		await waitFor(() =>
			assert.ok(shadow.querySelector('[data-artifacts-result="failed"] [data-artifacts-result-retry]')),
		);
		fireEvent.click(rowButton(shadow, pageB.slug, "Mark as seen"));
		await waitFor(() => assert.equal(sentChanges.at(-1)?.action, "seen"));
		await waitFor(() => assert.equal(resultState().running, null));
		assert.deepEqual(refusedOf("archive"), [pageB.slug, pageC.slug]);

		refuseArchive = new Set();
		await clickReady(shadow, '[data-artifacts-outcome="archive"] [data-artifacts-result-retry]');
		await waitFor(() => {
			assert.equal(resultState().running, null);
			assert.deepEqual(doneOf("archive"), [
				[pageA.slug, true],
				[pageB.slug, true],
			]);
		});
		expectSent("archive", [{ slug: pageB.slug, version: pageB.version, moveId: pageB.moveId }]);
		assert.deepEqual(refusedOf("archive"), [pageC.slug], "externally archived refusal stays refused");
		assert.ok((outcomeOf("archive")?.retryNote ?? "").length > 0, "note stays after unchanged page answers");
		const moveOfB = returnedMoves.get(pageB.slug)!;

		// 2. Archived switch: Undo sends both A and B; refused A stands beside archive without losing C's Retry; retrying
		//    Undo restores A, drops it from archive.done (removing archive's Undo), and keeps C + Retry.
		shadow = await mountList("archive");
		refuseRestore = new Set([pageA.slug]);
		writeGate = Promise.withResolvers();
		await clickReady(shadow, '[data-artifacts-outcome="archive"] [data-artifacts-result-undo]');
		await waitFor(() => {
			assert.equal(resultState().running?.kind, "write");
			assert.ok(shadow.querySelector('[data-artifacts-result="failed"]'));
		});
		writeGate.resolve();
		writeGate = undefined;

		await waitFor(() => {
			assert.equal(resultState().running, null);
			assert.deepEqual(doneOf("restore"), [[pageB.slug, true]]);
			assert.deepEqual(refusedOf("restore"), [pageA.slug]);
			assert.deepEqual(doneOf("archive"), [[pageA.slug, true]]);
			assert.deepEqual(refusedOf("archive"), [pageC.slug]);
			assert.ok(shadow.querySelector('[data-artifacts-outcome="archive"] [data-artifacts-result-retry]'));
			assert.ok(shadow.querySelector('[data-artifacts-outcome="restore"] [data-artifacts-result-retry]'));
		});
		expectSent("restore", [
			{ slug: pageA.slug, version: pageA.version, moveId: moveOfA },
			{ slug: pageB.slug, version: pageB.version, moveId: moveOfB },
		]);

		refuseRestore = new Set();
		await clickReady(shadow, '[data-artifacts-outcome="restore"] [data-artifacts-result-retry]');
		await waitFor(() => {
			assert.equal(resultState().running, null);
			assert.deepEqual(doneOf("restore"), [
				[pageA.slug, true],
				[pageB.slug, true],
			]);
			assert.deepEqual(refusedOf("restore"), []);
			assert.deepEqual(doneOf("archive"), []);
			assert.deepEqual(refusedOf("archive"), [pageC.slug]);
			assert.equal(shadow.querySelector('[data-artifacts-outcome="archive"] [data-artifacts-result-undo]'), null);
			assert.ok(shadow.querySelector('[data-artifacts-outcome="archive"] [data-artifacts-result-retry]'));
		});
		expectSent("restore", [{ slug: pageA.slug, version: pageA.version, moveId: moveOfA }]);
		await closeToast(shadow);

		// 3. Lost archive reply (UNKNOWN): Retry confirms landed B without resending and offers no Undo.
		//    Lost delete reply (UNKNOWN) with list omitting D: stays unconfirmed (never success) and sends nothing.
		shadow = await mountList("pages");
		loseReplyAfterLanding = true;
		fireEvent.click(rowButton(shadow, pageB.slug, "Archive"));
		await waitFor(() => {
			assert.deepEqual(unconfirmedOf("archive"), [pageB.slug]);
			assert.deepEqual(refusedOf("archive"), []);
		});
		const callsBeforeRetryCheck = sentChanges.length;
		await clickReady(shadow, '[data-artifacts-outcome="archive"] [data-artifacts-result-retry]');
		await waitFor(() => {
			assert.ok(shadow.querySelector('[data-artifacts-result="done"]'));
			assert.deepEqual(doneOf("archive"), [[pageB.slug, false]]);
			assert.deepEqual(unconfirmedOf("archive"), []);
			assert.equal(shadow.querySelector("[data-artifacts-result-undo]"), null);
		});
		assert.equal(sentChanges.length, callsBeforeRetryCheck, "nothing sent twice");

		shadow = await mountList("archive");
		loseReplyAfterLanding = true;
		fireEvent.click(rowButton(shadow, pageD.slug, "Delete…"));
		const confirmDelete = await waitFor(() => {
			const dialog = shadow.querySelector<HTMLElement>("dialog[open]");
			assert.ok(dialog, "delete confirmation dialog open");
			return within(dialog).getByRole("button", { name: "Delete 1 permanently" });
		});
		// Past servr's CONFIRM_MIN_MS (500 ms); the confirm button stays enabled and shows no state to wait for.
		await new Promise((resolve) => setTimeout(resolve, 550));
		fireEvent.click(confirmDelete);
		await waitFor(() => assert.deepEqual(unconfirmedOf("delete"), [pageD.slug]));
		const callsBeforeDeleteRetry = sentChanges.length;
		await clickReady(shadow, '[data-artifacts-outcome="delete"] [data-artifacts-result-retry]');
		await waitFor(() => {
			assert.equal(resultState().running, null);
			assert.ok((outcomeOf("delete")?.retryNote ?? "").length > 0);
		});
		assert.deepEqual(unconfirmedOf("delete"), [pageD.slug]);
		assert.deepEqual(doneOf("delete"), []);
		assert.ok(shadow.querySelector('[data-artifacts-result="failed"]'), "omitted delete never becomes success");
		assert.equal(sentChanges.length, callsBeforeDeleteRetry, "omitted delete sends nothing");
		await closeToast(shadow);

		// 4. In-flight failure survives leave; Close during Retry check sends nothing after the held refresh reaches page.
		shadow = await mountList("pages");
		refuseArchive = new Set([pageA.slug]);
		writeGate = Promise.withResolvers();
		fireEvent.click(rowButton(shadow, pageA.slug, "Archive"));
		await waitFor(() => assert.equal(resultState().running?.kind, "write"));
		await leave();
		writeGate.resolve();
		writeGate = undefined;
		await waitFor(() => assert.equal(refusedOf("archive").length, 1));
		shadow = await mountList("pages");

		refreshGate = Promise.withResolvers();
		onRefresh = () => {
			storePages = [...storePages, pageE];
			publishStore();
		};
		const callsBeforeClose = sentChanges.length;
		await clickReady(shadow, '[data-artifacts-outcome="archive"] [data-artifacts-result-retry]');
		await waitFor(() => assert.equal(resultState().running?.kind, "retry-check"));
		fireEvent.click(shadow.querySelector<HTMLButtonElement>("[data-artifacts-result-close]")!);
		refreshGate.resolve();
		refreshGate = undefined;
		await waitFor(() => assert.ok(shadow.querySelector(`article[data-slug="${pageE.slug}"]`)));
		assert.equal(resultState().running, null);
		assert.deepEqual(resultState().outcomes, []);
		assert.equal(sentChanges.length, callsBeforeClose, "Close during Retry check sends nothing");
		assert.deepEqual(page.errors, []);
	});
});
