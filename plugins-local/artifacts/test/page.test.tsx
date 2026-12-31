// Behavioral page tests over real `OwnerLink`, `ListResult`, and compiled `artifactr-ui.js`:
// 1. Arrivals: emits a toast for an arrival from `UnopenedPages`, suppressed only while the live list element is visible.
// 2. Results: mixed Archive, refused Undo beside open failure, Undo reversal, lost archive confirmation vs lost delete
//    omission, persistence across unmount and Live/Archived switches, Working status, and Close cancelling Retry check.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
	allow,
	type ConnectionState,
	constant,
	BACKGROUND_CONTEXT as context,
	contribute,
	defineFacet,
	type FacetHost,
	type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import { DESKTOP, ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandIn, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { navigate, PageConnection, slotOf } from "@earendil-works/pi-roam/v1/web";
import { fireEvent, waitFor, within } from "@testing-library/dom";
import { ArtifactsView } from "../artifacts-view.tsx";
import { ArtifactsApp, ListResult, Looking, PageCounts, pathTo, type Shown } from "../hold.ts";
import {
	type Arrivals,
	CHANGES_MAX,
	type ChangeAction,
	type ChangeOutcome,
	type Changes,
	ENTRIES_MAX,
	type EntriesQuery,
	type EntriesResult,
	type EntryState,
	type Failure,
	type ListQuery,
	NO_ARRIVALS,
	type PagedList,
	PageEntry,
	type PageList,
	type PageSummary,
	type PicturesQuery,
	StoredList,
	type StoredPage,
	StoredPageEntry,
	StoredPages,
	type SyncWhen,
	UnopenedPages,
} from "../own.ts";
import { countsOf, listPageData, sameArchive } from "../servr-page.ts";
import { SplitPageView } from "../split-view.tsx";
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

function createStandIn(initialPages: StoredPage[], initialUnseen: string[] | null) {
	let storePages = [...initialPages];
	let unseenSlugs: string[] | null = initialUnseen === null ? null : [...initialUnseen];
	let storeFailure: Failure | null = null;
	let nth = 100;
	let archiveNth = 100;
	let marksNth = 500;
	let syncDoneCount = 0;
	let moveSeq = 0;
	let picSeq = 0;
	let picTtlMs = 60_000;
	const cachedPicUrls = new Map<string, string>();
	let refuseArchive = new Set<string>();
	let refuseRestore = new Set<string>();
	let loseReplyAfterLanding = false;
	let writeGate: PromiseWithResolvers<void> | undefined;
	let refreshGate: PromiseWithResolvers<void> | undefined;
	let picGate: PromiseWithResolvers<void> | undefined;
	let onRefresh: (() => void) | undefined;
	let onReconnect: (() => void) | undefined;
	let onEntries: ((query: EntriesQuery) => EntriesResult | Promise<EntriesResult | undefined> | undefined) | undefined;
	const sentChanges: Changes[] = [];
	const returnedMoves = new Map<string, string>();
	const heldQueries: ListQuery[] = [];
	const entryCalls: EntriesQuery[] = [];
	const picCalls: PicturesQuery[] = [];
	const syncCalls: SyncWhen[] = [];
	const openedSlugs: string[] = [];

	const makeRead = (): Extract<PageList, { kind: "read" }> => ({
		kind: "read",
		nth,
		pages: storePages,
		retention: "Retention: none",
		failure: storeFailure,
	});
	const storeState = standInValue({ list: makeRead(), archiveNth });
	const unopenedState = standInValue<{ slugs: string[] | null; failed: boolean; arrivals: Arrivals }>({
		slugs: unseenSlugs,
		failed: false,
		arrivals: { seq: 1, items: [] },
	});
	const publish = (keepArchiveNth = false) => {
		const prev = storeState.value.list;
		nth += 1;
		const next = makeRead();
		if (!keepArchiveNth && !sameArchive(prev, next)) archiveNth = nth;
		storeState.set({ list: next, archiveNth });
		unopenedState.set({
			slugs: storeFailure === null && unseenSlugs !== null ? [...unseenSlugs] : null,
			failed: storeFailure !== null,
			arrivals: { seq: storeFailure === null ? 1 : 0, items: [] },
		});
	};
	/** Updates marks and bumps `marksNth` without changing the page revision `nth`. */
	const publishMarks = (nextMarks: string[] | null) => {
		unseenSlugs = nextMarks === null ? null : [...nextMarks];
		marksNth += 1;
		unopenedState.set({
			slugs: storeFailure === null && unseenSlugs !== null ? [...unseenSlugs] : null,
			failed: storeFailure !== null,
			arrivals: { seq: storeFailure === null ? 1 : 0, items: [] },
		});
	};
	/** Publishes a store failure (keeping `nth`) or recovers (`failure = null`, advancing `nth`). */
	const failStore = (failure: Failure | null) => {
		storeFailure = failure;
		if (failure === null) {
			publish();
		} else {
			storeState.set({ list: makeRead(), archiveNth });
			unopenedState.set({ slugs: null, failed: true, arrivals: NO_ARRIVALS });
		}
	};
	const standIn: StandIn = {
		serve: (host) => {
			host.serve(PageEntry, () => ({ shows: constant(true) }), { admit: () => constant(allow({})) });
			host.serve(
				StoredPages,
				(_params, _principal, _admitted, self) => {
					const watched = storeState.watch(self);
					return {
						summary: self.derive(
							[watched],
							([now]): PageSummary => ({
								kind: "read",
								nth: now.list.nth,
								archiveNth: now.archiveNth,
								retention: now.list.retention,
								counts: countsOf(now.list),
								failure: now.list.failure,
							}),
						),
						refresh: async () => {
							if (refreshGate !== undefined) await refreshGate.promise;
							const hook = onRefresh;
							onRefresh = undefined;
							hook?.();
							if (storeFailure !== null) {
								return { ok: false, nth, marksNth: 0, unopened: null, failure: storeFailure };
							}
							return { ok: true, nth, marksNth, unopened: unopenedState.value.slugs, failure: null };
						},
						sync: async (when) => {
							syncCalls.push(when);
							if (when === "reconnect") {
								const hook = onReconnect;
								onReconnect = undefined;
								hook?.();
							}
							syncDoneCount += 1;
							return nth;
						},
						entries: async (query): Promise<EntriesResult> => {
							entryCalls.push(query);
							const override = await onEntries?.(query);
							if (override !== undefined) return override;
							if (storeFailure !== null) return { kind: "unavailable" };
							if (query.newOnly && unseenSlugs === null) return { kind: "unavailable" };
							if (query.expectedNth !== null && query.expectedNth !== nth) return { kind: "changed" };
							if (query.expectedMarksNth !== null && query.expectedMarksNth !== marksNth)
								return { kind: "changed" };
							const want = new Set(query.slugs);
							const unseenSet = query.newOnly ? new Set(unseenSlugs!) : undefined;
							const items = storePages.filter(
								(entry) =>
									want.has(entry.slug) && (!query.newOnly || (!entry.archived && unseenSet!.has(entry.slug))),
							);
							return { kind: "ok", nth, marksNth, items };
						},
						pictures: async (query) => {
							picCalls.push(query);
							if (picGate !== undefined) await picGate.promise;
							if (storeFailure !== null) return query.items.map(() => null);
							return query.items.map(({ slug, key }) => {
								const id = `${slug}\0${key}`;
								let url = query.fresh === true ? undefined : cachedPicUrls.get(id);
								if (url === undefined) {
									url = `/x/tenant.artifacts/thumb/${slug}/${key}?v=${++picSeq}`;
									cachedPicUrls.set(id, url);
								}
								return { url, ttlMs: picTtlMs };
							});
						},
						open: async ({ slug }) => {
							openedSlugs.push(slug);
							return { kind: "markdown" as const, text: `# Content for ${slug}` };
						},
						download: async () => ({ url: "" }),
						changes: async (batch) => {
							sentChanges.push(batch);
							if (writeGate !== undefined) await writeGate.promise;
							const outcomes: ChangeOutcome[] = [];
							const next = storePages.map((entry) => ({ ...entry }));
							let marksChanged = false;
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
									if (unseenSlugs?.includes(found.slug)) {
										unseenSlugs = unseenSlugs.filter((slug) => slug !== found.slug);
										marksChanged = true;
									}
									outcomes.push({ kind: "done", moveId });
								} else if (batch.action === "seen") {
									if (unseenSlugs?.includes(found.slug)) {
										unseenSlugs = unseenSlugs.filter((slug) => slug !== found.slug);
										marksChanged = true;
									}
									outcomes.push({ kind: "done" });
								} else {
									const at = next.findIndex((entry) => entry.slug === found.slug);
									if (at >= 0) next.splice(at, 1);
									outcomes.push({ kind: "done" });
								}
							}
							if (marksChanged) marksNth += 1;
							storePages = next;
							publish();
							if (loseReplyAfterLanding) {
								loseReplyAfterLanding = false;
								throw new Error("connection lost");
							}
							return { outcomes, nth };
						},
					};
				},
				{ admit: () => constant(allow({})) },
			);
			host.serve(
				StoredList,
				(query, _principal, _admitted, self) => {
					heldQueries.push(query);
					const watched = storeState.watch(self);
					return {
						view: self.derive(
							[watched],
							([now]): PagedList => ({
								kind: "read",
								nth: now.list.nth,
								archiveNth: now.archiveNth,
								failure: now.list.failure,
								page: listPageData(
									now.list,
									now.list.nth,
									now.archiveNth,
									query,
									query.list === "live" && query.newOnly ? unopenedState.value.slugs : null,
								),
							}),
						),
					};
				},
				{ admit: () => constant(allow({})) },
			);
			host.serve(
				StoredPageEntry,
				({ slug }, _principal, _admitted, self) => {
					const watched = storeState.watch(self);
					return {
						entry: self.derive(
							[watched],
							([now]): EntryState => ({
								kind: "read",
								nth: now.list.nth,
								page: now.list.pages.find((entry) => entry.slug === slug) ?? null,
								failure: now.list.failure,
							}),
						),
					};
				},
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
	return {
		standIn,
		get pages() {
			return storePages;
		},
		set pages(v: StoredPage[]) {
			storePages = v;
		},
		get nth() {
			return nth;
		},
		get marksNth() {
			return marksNth;
		},
		get syncDoneCount() {
			return syncDoneCount;
		},
		set picTtlMs(v: number) {
			picTtlMs = v;
		},
		set refuseArchive(v: Set<string>) {
			refuseArchive = v;
		},
		set refuseRestore(v: Set<string>) {
			refuseRestore = v;
		},
		set loseReplyAfterLanding(v: boolean) {
			loseReplyAfterLanding = v;
		},
		set writeGate(v: PromiseWithResolvers<void> | undefined) {
			writeGate = v;
		},
		set refreshGate(v: PromiseWithResolvers<void> | undefined) {
			refreshGate = v;
		},
		set picGate(v: PromiseWithResolvers<void> | undefined) {
			picGate = v;
		},
		set onRefresh(v: (() => void) | undefined) {
			onRefresh = v;
		},
		set onReconnect(v: (() => void) | undefined) {
			onReconnect = v;
		},
		set onEntries(v:
			| ((query: EntriesQuery) => EntriesResult | Promise<EntriesResult | undefined> | undefined)
			| undefined,) {
			onEntries = v;
		},
		publish,
		publishMarks,
		failStore,
		sentChanges,
		returnedMoves,
		heldQueries,
		entryCalls,
		picCalls,
		syncCalls,
		openedSlugs,
	};
}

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
				host.serve(PageEntry, () => ({ shows: constant(true) }), { admit: () => constant(allow({})) });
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
		const mock = createStandIn([pageA, pageB, pageC, pageD], [pageA.slug, pageB.slug, pageC.slug]);
		const { sentChanges, returnedMoves } = mock;

		page = await pageStandIns(
			{
				as: { person: ids.person("owner"), name: "Owner", owner: true },
				builtIns: ["things"],
				facets: [{ name: "tenant.artifacts", facet: artifacts }],
				serve: [mock.standIn],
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
		mock.pages = mock.pages.map((entry) =>
			entry.slug === pageC.slug ? { ...entry, archived: true, moveId: "other-m" } : entry,
		);
		mock.refuseArchive = new Set([pageB.slug]);
		const gate1 = Promise.withResolvers<void>();
		mock.writeGate = gate1;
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
		gate1.resolve();
		mock.writeGate = undefined;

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

		mock.refuseArchive = new Set();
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
		mock.refuseRestore = new Set([pageA.slug]);
		const gate2 = Promise.withResolvers<void>();
		mock.writeGate = gate2;
		await clickReady(shadow, '[data-artifacts-outcome="archive"] [data-artifacts-result-undo]');
		await waitFor(() => {
			assert.equal(resultState().running?.kind, "write");
			assert.ok(shadow.querySelector('[data-artifacts-result="failed"]'));
		});
		gate2.resolve();
		mock.writeGate = undefined;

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

		mock.refuseRestore = new Set();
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
			assert.ok(
				shadow.querySelector('[data-artifacts-outcome="archive"] [data-artifacts-result-undo]') === null,
				"no Undo for a refused change",
			);
			assert.ok(shadow.querySelector('[data-artifacts-outcome="archive"] [data-artifacts-result-retry]'));
		});
		expectSent("restore", [{ slug: pageA.slug, version: pageA.version, moveId: moveOfA }]);
		await closeToast(shadow);

		// 3. Lost archive reply (UNKNOWN): Retry confirms landed B without resending and offers no Undo.
		//    Lost delete reply (UNKNOWN) with list omitting D: stays unconfirmed (never success) and sends nothing.
		shadow = await mountList("pages");
		mock.loseReplyAfterLanding = true;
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
			assert.ok(shadow.querySelector("[data-artifacts-result-undo]") === null, "no Undo after the retry");
		});
		assert.equal(sentChanges.length, callsBeforeRetryCheck, "nothing sent twice");

		shadow = await mountList("archive");
		mock.loseReplyAfterLanding = true;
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
		mock.refuseArchive = new Set([pageA.slug]);
		const gate3 = Promise.withResolvers<void>();
		mock.writeGate = gate3;
		fireEvent.click(rowButton(shadow, pageA.slug, "Archive"));
		await waitFor(() => assert.equal(resultState().running?.kind, "write"));
		await leave();
		gate3.resolve();
		mock.writeGate = undefined;
		await waitFor(() => assert.equal(refusedOf("archive").length, 1));
		shadow = await mountList("pages");

		const gate4 = Promise.withResolvers<void>();
		mock.refreshGate = gate4;
		mock.onRefresh = () => {
			mock.pages = [...mock.pages, pageE];
			mock.publish();
		};
		const callsBeforeClose = sentChanges.length;
		await clickReady(shadow, '[data-artifacts-outcome="archive"] [data-artifacts-result-retry]');
		await waitFor(() => assert.equal(resultState().running?.kind, "retry-check"));
		fireEvent.click(shadow.querySelector<HTMLButtonElement>("[data-artifacts-result-close]")!);
		gate4.resolve();
		mock.refreshGate = undefined;
		await waitFor(() => assert.ok(shadow.querySelector(`article[data-slug="${pageE.slug}"]`)));
		assert.equal(resultState().running, null);
		assert.deepEqual(resultState().outcomes, []);
		assert.equal(sentChanges.length, callsBeforeClose, "Close during Retry check sends nothing");
		assert.deepEqual(page.errors, []);
	});

	it("handles reconnect on Archived, bulk select/retry >200 with marks pinning, thumbnail retry/recovery/expiry, long filters, and stale viewers", async () => {
		const slugOf = (n: number) => `${String(n).padStart(4, "0")}${"a".repeat(28)}`;
		// 205 unseen live pages + 2 already-seen live pages so Select all new spans multiple chunks and must exclude seen rows.
		const unseenLive = Array.from({ length: 205 }, (_, i) =>
			makePage(slugOf(i + 1), `Live ${i + 1}`, "alpha", i === 204 ? { thumbnail: "k1" } : undefined),
		);
		const seenLive = [makePage(slugOf(250), "Seen live 1", "alpha"), makePage(slugOf(251), "Seen live 2", "alpha")];
		const archivedA = makePage(slugOf(901), "Archived A", "beta", { archived: true, moveId: "m-a" });
		const archivedB = makePage(slugOf(902), "Archived B", "beta", { archived: true, moveId: "m-b" });
		const mock = createStandIn(
			[...unseenLive, ...seenLive, archivedA, archivedB],
			unseenLive.map((p) => p.slug),
		);
		let setConnection: (next: ConnectionState) => void = () => {};
		const connectionFacet = defineFacet((host: FacetHost<PiRoamPrincipal>) => {
			contribute(host, "a.connection.feed", (self) => {
				const state = self.writable<ConnectionState>("connected");
				setConnection = (next) => state.set(next);
				self.contribute(PageConnection, state);
			});
		});

		page = await pageStandIns(
			{
				as: { person: ids.person("owner"), name: "Owner", owner: true },
				builtIns: ["things"],
				facets: [
					{ name: "a.connection", facet: connectionFacet },
					{ name: "tenant.artifacts", facet: artifacts },
				],
				serve: [mock.standIn],
				viewport: DESKTOP,
				address: pathTo({ kind: "pages" }),
			},
			context,
		);
		shimShadowDom();

		// Oversized saved filter in `Looking` does not block opening the list and clears cleanly.
		const initialPicGate = Promise.withResolvers<void>();
		mock.picGate = initialPicGate;
		slotOf(page.host, Looking).set({ live: `filter=${"a".repeat(600)}`, archived: "" });
		page.render(<ArtifactsView focus={null} path={[]} root={null} route={PAGES_ROUTE} />);
		const shadow = await waitFor(() => {
			const el = document.querySelector<HTMLElement>('[data-artifacts-list="live"]');
			assert.ok(el?.shadowRoot?.querySelector("article[data-slug]"), "list opened despite oversized saved filter");
			return el!.shadowRoot!;
		});
		await waitFor(() => assert.equal(slotOf(page!.host, Looking).read().live, ""));

		// Waits for the sync at the mount.
		await waitFor(() => assert.ok(mock.syncDoneCount >= 1));

		const thumbSlug = unseenLive[204]!.slug;
		const visibleImgs = () =>
			[...shadow.querySelectorAll<HTMLImageElement>("img")].filter(
				(img) => !img.hidden && (img.getAttribute("src") ?? "").length > 0,
			);
		const visibleImg = () => visibleImgs()[0];
		const thumbCallsSince = (start: number) =>
			mock.picCalls
				.slice(start)
				.filter((call) => call.items.some((item) => item.slug === thumbSlug && item.key === "k1"));
		const fireCurrentImgError = () => {
			const current = visibleImg();
			assert.ok(current, "current visible thumbnail present before error");
			fireEvent.error(current);
		};
		const visibleAndSettle = async () => {
			const before = mock.syncDoneCount;
			document.dispatchEvent(new Event("visibilitychange"));
			await waitFor(() => assert.ok(mock.syncDoneCount > before));
			await new Promise((resolve) => setTimeout(resolve, 0));
		};
		const returnToPage = async () => {
			navigate("/");
			await new Promise((resolve) => setTimeout(resolve, 0));
			const before = mock.syncDoneCount;
			navigate(pathTo({ kind: "pages" }));
			await waitFor(() => assert.ok(mock.syncDoneCount > before));
			await new Promise((resolve) => setTimeout(resolve, 0));
		};
		const redrawTitle = async (title: string) => {
			mock.pages = mock.pages.map((entry) => (entry.slug === thumbSlug ? { ...entry, title } : entry));
			mock.publish();
			await waitFor(() =>
				assert.ok(shadow.querySelector(`article[data-slug="${thumbSlug}"]`)?.textContent?.includes(title)),
			);
		};

		// Returning while the initial picture batch is in flight makes no second call and preserves the first error retry.
		try {
			await waitFor(() => assert.ok(thumbCallsSince(0).length >= 1));
			const picsWhileInitialPending = mock.picCalls.length;
			await returnToPage();
			await visibleAndSettle();
			assert.deepEqual(
				thumbCallsSince(picsWhileInitialPending),
				[],
				"returning while initial batch is pending makes no second call",
			);
		} finally {
			initialPicGate.resolve();
			mock.picGate = undefined;
		}

		// Thumbnails: a delayed retry survives a proven same-page redraw with exactly one fresh request; a picture that
		// fails alone makes zero calls on redraw, gets one fresh try on each return to the page, and never loops.
		const firstImg = await waitFor(() => {
			const img = visibleImg();
			assert.ok(img, "initial thumbnail rendered");
			return img;
		});
		const firstSrc = firstImg.getAttribute("src")!;
		const picsBeforeFirstRetry = mock.picCalls.length;
		const retryGate = Promise.withResolvers<void>();
		mock.picGate = retryGate;
		fireCurrentImgError();
		await waitFor(() => assert.equal(thumbCallsSince(picsBeforeFirstRetry).length, 1));
		// Prove a real same-page redraw happened before releasing the in-flight thumbnail retry.
		await redrawTitle("Live 205 redrawn");
		retryGate.resolve();
		mock.picGate = undefined;
		const retriedSrc = await waitFor(() => {
			const img = visibleImg();
			const src = img?.getAttribute("src");
			assert.ok(src && src !== firstSrc, "delayed retry succeeded across a redraw");
			return src;
		});
		const firstRetryCalls = thumbCallsSince(picsBeforeFirstRetry);
		assert.equal(firstRetryCalls.length, 1, "exactly one fresh retry across the gated redraw");
		assert.equal(firstRetryCalls[0]?.fresh, true, "delayed retry requested a fresh URL");
		assert.ok(!visibleImgs().some((img) => img.getAttribute("src") === firstSrc), "old picture is not visible");

		const picsBeforeSecondFail = mock.picCalls.length;
		fireCurrentImgError();
		await waitFor(() => assert.ok(visibleImg() === undefined, "no picture after the failure"));
		await redrawTitle("Live 205 after picture failure");
		assert.deepEqual(
			thumbCallsSince(picsBeforeSecondFail),
			[],
			"failed picture makes zero calls on failure or redraw",
		);

		// Coming back to the page (`becameShown`) gives a failed picture one fresh try; if it fails again, zero calls until the next return.
		const picsBeforeReturn1 = mock.picCalls.length;
		await returnToPage();
		const return1Src = await waitFor(() => {
			const img = visibleImg();
			const src = img?.getAttribute("src");
			assert.ok(src && src !== retriedSrc, "return to page retried failed picture once");
			return src;
		});
		const return1Calls = thumbCallsSince(picsBeforeReturn1);
		assert.equal(return1Calls.length, 1, "return to page issued exactly one call");
		assert.equal(return1Calls[0]?.fresh, true, "return to page requested a fresh URL");
		assert.ok(
			!visibleImgs().some((img) => img.getAttribute("src") === retriedSrc),
			"old failed picture is not visible",
		);

		const picsBeforeReturn1Fail = mock.picCalls.length;
		fireCurrentImgError();
		await waitFor(() => assert.ok(visibleImg() === undefined, "no picture after the failure"));
		await redrawTitle("Live 205 failed after return");
		assert.deepEqual(
			thumbCallsSince(picsBeforeReturn1Fail),
			[],
			"failing again makes zero calls on redraw until the next return",
		);

		// A next return (tab visibility) gives one fresh try again, then stops on failure without looping.
		const picsBeforeReturn2 = mock.picCalls.length;
		await visibleAndSettle();
		const return2Src = await waitFor(() => {
			const img = visibleImg();
			const src = img?.getAttribute("src");
			assert.ok(src && src !== return1Src, "next return retried failed picture once");
			return src;
		});
		const return2Calls = thumbCallsSince(picsBeforeReturn2);
		assert.equal(return2Calls.length, 1, "next return issued exactly one call");
		assert.equal(return2Calls[0]?.fresh, true, "next return requested a fresh URL");
		assert.ok(
			!visibleImgs().some((img) => img.getAttribute("src") === return1Src),
			"prior failed picture is not visible",
		);

		const picsBeforeReturn2Fail = mock.picCalls.length;
		fireCurrentImgError();
		await waitFor(() => assert.ok(visibleImg() === undefined, "no picture after the failure"));
		assert.deepEqual(thumbCallsSince(picsBeforeReturn2Fail), [], "stops retrying after failure");

		// Store outage -> recovery allows one bounded new try for failed pictures, and a late pre-recovery error arriving
		// after recovery gets one fresh try before stopping without looping.
		mock.failStore({ why: "connection", detail: "store down" });
		await waitFor(() => assert.ok(document.querySelector("[data-artifacts-stale]")));
		const picsDuringOutage = mock.picCalls.length;
		await visibleAndSettle();
		assert.deepEqual(thumbCallsSince(picsDuringOutage), [], "no picture call while store is failed");
		const picsBeforeRecovery = mock.picCalls.length;
		mock.failStore(null);
		const recoveredSrc = await waitFor(() => {
			const img = visibleImg();
			const src = img?.getAttribute("src");
			assert.ok(src && src !== return2Src, "store recovery gave failed picture one new try");
			return src;
		});
		const recoveryCalls = thumbCallsSince(picsBeforeRecovery);
		assert.equal(recoveryCalls.length, 1, "store recovery issued exactly one call");
		assert.equal(recoveryCalls[0]?.fresh, true, "store recovery requested a fresh URL");
		assert.ok(!visibleImgs().some((img) => img.getAttribute("src") === return2Src), "prior picture is not visible");

		// Late error case: the image was issued before a second outage+recovery; its error arrives after recovery.
		mock.failStore({ why: "connection", detail: "second brief outage" });
		await waitFor(() => assert.ok(document.querySelector("[data-artifacts-stale]")));
		const picsBeforeSecondRecovery = mock.picCalls.length;
		mock.failStore(null);
		await waitFor(() => assert.ok(document.querySelector("[data-artifacts-stale]") === null));
		assert.equal(visibleImg()?.getAttribute("src"), recoveredSrc, "recovery keeps valid address until error arrives");
		assert.deepEqual(thumbCallsSince(picsBeforeSecondRecovery), [], "recovery skips still-valid address");
		const picsBeforeLateError = mock.picCalls.length;
		fireCurrentImgError();
		await waitFor(() => {
			const img = visibleImg();
			assert.ok(img && img.getAttribute("src") !== recoveredSrc, "late pre-recovery error gets one fresh try");
		});
		const lateErrorCalls = thumbCallsSince(picsBeforeLateError);
		assert.equal(lateErrorCalls.length, 1, "late pre-recovery error issued exactly one call");
		assert.equal(lateErrorCalls[0]?.fresh, true, "late pre-recovery error requested a fresh URL");
		assert.ok(
			!visibleImgs().some((img) => img.getAttribute("src") === recoveredSrc),
			"pre-recovery picture is not visible after late error recovery",
		);
		const picsAfterRecovery = mock.picCalls.length;
		fireCurrentImgError();
		await waitFor(() => assert.ok(visibleImg() === undefined, "no picture after the failure"));
		await redrawTitle("Live 205 after late recovery failure");
		assert.deepEqual(thumbCallsSince(picsAfterRecovery), [], "recovery allows one bounded try and stops on failure");

		// Lifetime is counted from request start (controlled clock, zero short real sleeps).
		const realDateNow = Date.now;
		let fakeNow = realDateNow();
		Date.now = () => fakeNow;
		try {
			mock.picTtlMs = 60_000;
			const ttlGate = Promise.withResolvers<void>();
			mock.picGate = ttlGate;
			const picsBeforeReconnect = mock.picCalls.length;
			setConnection("waiting");
			await waitFor(() => assert.ok(document.querySelector("[data-artifacts-offline]")));
			setConnection("connected");
			await waitFor(() => assert.equal(thumbCallsSince(picsBeforeReconnect).length, 1));
			// 25 s passes while the picture request is in flight.
			fakeNow += 25_000;
			ttlGate.resolve();
			mock.picGate = undefined;
			const timedSrc = await waitFor(() => {
				const img = visibleImg();
				const src = img?.getAttribute("src");
				assert.ok(src);
				return src;
			});
			const reconnectCalls = thumbCallsSince(picsBeforeReconnect);
			assert.equal(reconnectCalls.length, 1, "reconnect issued one fresh picture call");
			assert.equal(reconnectCalls[0]?.fresh, true);
			// At +55 s from request start (+30 s from arrival), token is still valid.
			fakeNow += 30_000;
			const picsBeforeValidCheck = mock.picCalls.length;
			await visibleAndSettle();
			assert.equal(visibleImg()?.getAttribute("src"), timedSrc);
			assert.deepEqual(thumbCallsSince(picsBeforeValidCheck), []);
			// At +65 s from request start (+40 s from arrival), token is expired ONLY if measured from request start.
			fakeNow += 10_000;
			const picsBeforeExpired = mock.picCalls.length;
			await visibleAndSettle();
			await waitFor(() => {
				const img = visibleImg();
				assert.ok(
					img && img.getAttribute("src") !== timedSrc,
					"expired token replaced based on request-start lifetime",
				);
			});
			const expiredCalls = thumbCallsSince(picsBeforeExpired);
			assert.equal(expiredCalls.length, 1, "expired token triggered exactly one fresh call");
			assert.equal(expiredCalls[0]?.fresh, true);
			assert.ok(
				!visibleImgs().some((img) => img.getAttribute("src") === timedSrc),
				"expired picture is not visible",
			);
		} finally {
			Date.now = realDateNow;
		}

		// Select all new (>200 rows, multi-chunk): marks-only change between chunks clears prior checks and dock so no wrong row can be archived.
		const allNewBtn = () => {
			const el = shadow.querySelector<HTMLButtonElement>(".selection button");
			assert.ok(el && !el.disabled, "Select all new button ready");
			return el;
		};
		const priorSlug = shadow.querySelector<HTMLElement>("article[data-slug]")!.dataset.slug!;
		const rowBySlug = (slug: string) => {
			const el = shadow.querySelector<HTMLElement>(`article[data-slug="${slug}"]`);
			assert.ok(el, `row ${slug} rendered`);
			return el;
		};
		fireEvent.click(within(rowBySlug(priorSlug)).getByRole("checkbox"));
		await waitFor(() => {
			const currentRow = rowBySlug(priorSlug);
			assert.equal(
				(within(currentRow).getByRole("checkbox") as HTMLInputElement).checked,
				true,
				"row checked before failed Select all new",
			);
			assert.equal(currentRow.classList.contains("chosen"), true, "row marked chosen before failed lookup");
			assert.ok(shadow.querySelector(".dock .picked"), "selection dock open before failed lookup");
		});
		let marksChangedBetweenChunks = false;
		mock.onEntries = (query) => {
			if (!query.newOnly || marksChangedBetweenChunks) return undefined;
			// Answer chunk 1 cleanly, then drop one slug from marks without incrementing `nth`.
			marksChangedBetweenChunks = true;
			const expectedNth = mock.nth;
			const expectedMarksNth = mock.marksNth;
			const want = new Set(query.slugs);
			const items = mock.pages.filter((entry) => want.has(entry.slug) && !entry.archived);
			mock.publishMarks(unseenLive.slice(1).map((p) => p.slug));
			return { kind: "ok", nth: expectedNth, marksNth: expectedMarksNth, items };
		};
		const changesBeforeRejectedSelect = mock.sentChanges.length;
		fireEvent.click(allNewBtn());
		await waitFor(() => {
			const note = shadow.querySelector<HTMLElement>('.dock [role="status"] p');
			assert.ok((note?.textContent ?? "").length > 0, "verification failure shown");
		});
		mock.onEntries = undefined;
		const clearedPriorRow = rowBySlug(priorSlug);
		assert.equal(
			(within(clearedPriorRow).getByRole("checkbox") as HTMLInputElement).checked,
			false,
			"earlier row checkbox cleared after failed lookup",
		);
		assert.equal(clearedPriorRow.classList.contains("chosen"), false, "earlier row no longer chosen");
		assert.equal(
			shadow.querySelectorAll<HTMLInputElement>('article[data-slug] input[type="checkbox"]:checked').length,
			0,
			"no checkbox remains checked after failed lookup",
		);
		assert.equal(shadow.querySelectorAll("article[data-slug].chosen").length, 0, "no row selected after change");
		assert.ok(shadow.querySelector(".dock .picked") === null, "bulk Archive dock absent when nothing selected");
		assert.deepEqual(mock.sentChanges.slice(changesBeforeRejectedSelect), []);

		// Select all new (>200 rows, happy path): selects exact 204 remaining unseen rows (excluding seenLive) without paging StoredList.
		const remainingUnseen = unseenLive.slice(1);
		const entriesBeforeSelect = mock.entryCalls.length;
		const heldBeforeSelect = mock.heldQueries.length;
		fireEvent.click(allNewBtn());
		await waitFor(() => assert.ok(shadow.querySelector(".dock .picked"), "selection dock opened"));
		const selectCalls = mock.entryCalls.slice(entriesBeforeSelect);
		assert.ok(selectCalls.length >= 2, "exercised multi-chunk Select all new");
		assert.ok(selectCalls.every((c) => c.newOnly && c.slugs.length >= 1 && c.slugs.length <= ENTRIES_MAX));
		const pinnedSelectNth = selectCalls[0]!.expectedNth;
		const pinnedSelectMarksNth = selectCalls[1]!.expectedMarksNth;
		assert.ok(pinnedSelectNth !== null && pinnedSelectMarksNth !== null);
		assert.ok(
			selectCalls
				.slice(1)
				.every((c) => c.expectedNth === pinnedSelectNth && c.expectedMarksNth === pinnedSelectMarksNth),
		);
		assert.deepEqual(selectCalls.flatMap((c) => c.slugs).sort(), remainingUnseen.map((p) => p.slug).sort());
		assert.equal(
			mock.heldQueries.slice(heldBeforeSelect).some((q) => q.page === 2),
			false,
			"Select all new never paged StoredList",
		);
		// Verify visible rows: seenLive rows are NOT checked, visible unseen rows ARE checked, and bulk Archive sends exact unseen targets.
		for (const seen of seenLive) {
			const article = shadow.querySelector<HTMLElement>(`article[data-slug="${seen.slug}"]`);
			if (article !== null) assert.equal(article.classList.contains("chosen"), false);
		}
		const changesBeforeSelectArchive = mock.sentChanges.length;
		const dockArchiveBtn = shadow.querySelector<HTMLButtonElement>(".dock .picked button.primary");
		assert.ok(dockArchiveBtn && !dockArchiveBtn.disabled);
		fireEvent.click(dockArchiveBtn);
		await waitFor(() => {
			assert.equal(slotOf(page!.host, ListResult).read().running, null);
			assert.ok(mock.sentChanges.length > changesBeforeSelectArchive);
		});
		const selectArchiveBatches = mock.sentChanges.slice(changesBeforeSelectArchive);
		assert.ok(selectArchiveBatches.every((b) => b.action === "archive" && b.items.length <= CHANGES_MAX));
		assert.deepEqual(
			bySlug(selectArchiveBatches.flatMap((b) => b.items)),
			bySlug(remainingUnseen),
			"Archive sent exact unseen targets and zero seen rows",
		);
		// Restore `unseenLive[0]` and `seenLive` on the live list for subsequent checks; clear result toast.
		slotOf(page.host, ListResult).set({ seq: 100, outcomes: [], running: null });

		// 300-CJK-character search clears visible rows and restores them when cleared.
		const search = shadow.querySelector<HTMLInputElement>('input[type="search"]')!;
		assert.equal(search.maxLength, 500);
		assert.ok(shadow.querySelector("article[data-slug]") !== null, "rows present before CJK search");
		const cjk = "漢".repeat(300);
		fireEvent.input(search, { target: { value: cjk } });
		await waitFor(() => {
			assert.ok(mock.heldQueries.some((q) => q.words === cjk));
			assert.ok(
				shadow.querySelector("article[data-slug]") === null,
				"old rows disappear on non-matching CJK search",
			);
		});
		fireEvent.input(search, { target: { value: "" } });
		await waitFor(() => assert.ok(shadow.querySelector("article[data-slug]"), "rows return after clearing search"));

		// Retry on 405 failed targets: refused middle chunk aborts with zero writes and keeps the outcome open.
		const bulkTargets = Array.from({ length: 405 }, (_, i) => makePage(slugOf(300 + i), `Bulk ${i}`));
		const otherTarget = makePage(slugOf(800), "Other outcome", "gamma", { archived: true, moveId: "m-o" });
		mock.pages = [...mock.pages, ...bulkTargets, otherTarget];
		mock.publish();
		slotOf(page.host, ListResult).set({
			seq: 200,
			running: null,
			outcomes: [
				{
					id: 1,
					action: "archive",
					done: [],
					refused: bulkTargets.map((item) => ({ item, code: "STORE_ERROR" })),
					unconfirmed: [],
					retryNote: "",
				},
				{
					id: 2,
					action: "restore",
					done: [],
					refused: [{ item: otherTarget, code: "STORE_ERROR" }],
					unconfirmed: [],
					retryNote: "",
				},
			],
		});
		const retryArchiveBtn = () =>
			waitFor(() => {
				const btn = shadow.querySelector<HTMLButtonElement>(
					'[data-artifacts-outcome="archive"] [data-artifacts-result-retry]',
				);
				assert.ok(btn && !btn.disabled);
				return btn!;
			});

		let middleSeen = 0;
		mock.onEntries = () => {
			middleSeen += 1;
			return middleSeen === 2 ? { kind: "changed" } : undefined;
		};
		const changesBeforeMiddleRefusal = mock.sentChanges.length;
		fireEvent.click(await retryArchiveBtn());
		await waitFor(() => {
			const state = slotOf(page!.host, ListResult).read();
			assert.equal(state.running, null);
			assert.ok((state.outcomes.find((o) => o.action === "archive")?.retryNote ?? "").length > 0);
		});
		mock.onEntries = undefined;
		assert.deepEqual(mock.sentChanges.slice(changesBeforeMiddleRefusal), [], "refused middle chunk sends nothing");
		assert.deepEqual(
			bySlug(
				slotOf(page.host, ListResult)
					.read()
					.outcomes.find((o) => o.action === "archive")!
					.refused.map((r) => r.item),
			),
			bySlug(bulkTargets),
			"outcome stays open with exact targets after refused middle chunk",
		);

		// Retry when readiness check fails (store fails after `entries` before client settles at `expectedNth`):
		// unconfirmed archive is NOT marked done, nothing is resent, and outcome stays open.
		const unconfirmedTarget = bulkTargets[0]!;
		slotOf(page.host, ListResult).set({
			seq: 210,
			running: null,
			outcomes: [
				{
					id: 10,
					action: "archive",
					done: [],
					refused: [],
					unconfirmed: [unconfirmedTarget],
					retryNote: "",
				},
			],
		});
		const changesBeforeFailedCheck = mock.sentChanges.length;
		const staleDuringRetry = Promise.withResolvers<void>();
		const releaseEntries = Promise.withResolvers<void>();
		let failedAfterLookup = false;
		mock.onEntries = async () => {
			if (failedAfterLookup) return undefined;
			failedAfterLookup = true;
			const expectedNth = mock.nth;
			const expectedMarksNth = mock.marksNth;
			const landed = { ...unconfirmedTarget, archived: true, moveId: "m-race" };
			// Fail the store while `entries` is in flight; release only after the client reflects the failure.
			mock.failStore({ why: "connection", detail: "store down during retry" });
			staleDuringRetry.resolve();
			await releaseEntries.promise;
			return { kind: "ok", nth: expectedNth, marksNth: expectedMarksNth, items: [landed] };
		};
		fireEvent.click(await retryArchiveBtn());
		await staleDuringRetry.promise;
		await waitFor(() => assert.ok(document.querySelector("[data-artifacts-stale]")));
		releaseEntries.resolve();
		await waitFor(() => {
			const state = slotOf(page!.host, ListResult).read();
			assert.equal(state.running, null);
			assert.ok((state.outcomes.find((o) => o.action === "archive")?.retryNote ?? "").length > 0);
		});
		mock.onEntries = undefined;
		assert.deepEqual(mock.sentChanges.slice(changesBeforeFailedCheck), [], "failed readiness check resends nothing");
		const openAfterFailedCheck = slotOf(page.host, ListResult)
			.read()
			.outcomes.find((o) => o.action === "archive")!;
		assert.deepEqual(openAfterFailedCheck.done, [], "failed readiness check never falsely confirms lost write");
		assert.deepEqual(bySlug(openAfterFailedCheck.unconfirmed), bySlug([unconfirmedTarget]));
		// Recover store before the next Retry check.
		mock.failStore(null);
		await waitFor(() => assert.ok(document.querySelector("[data-artifacts-stale]") === null));

		// Retry happy path (>200 targets): bounded chunks pinned to one `(nth, marksNth)`, exact target tuples sent, other outcome ignored.
		const retryTargets = bulkTargets.slice(1, 206);
		slotOf(page.host, ListResult).set({
			seq: 220,
			running: null,
			outcomes: [
				{
					id: 20,
					action: "archive",
					done: [],
					refused: retryTargets.map((item) => ({ item, code: "STORE_ERROR" })),
					unconfirmed: [],
					retryNote: "",
				},
				{
					id: 21,
					action: "restore",
					done: [],
					refused: [{ item: otherTarget, code: "STORE_ERROR" }],
					unconfirmed: [],
					retryNote: "",
				},
			],
		});
		const entriesBeforeRetry = mock.entryCalls.length;
		const changesBeforeRetry = mock.sentChanges.length;
		const nthBeforeRetry = mock.nth;
		const marksNthBeforeRetry = mock.marksNth;
		fireEvent.click(await retryArchiveBtn());
		await waitFor(() => {
			assert.equal(slotOf(page!.host, ListResult).read().running, null);
			assert.ok(mock.sentChanges.length > changesBeforeRetry);
		});
		const retryEntryCalls = mock.entryCalls.slice(entriesBeforeRetry);
		assert.ok(retryEntryCalls.length >= 2);
		assert.ok(
			retryEntryCalls.every(
				(c) =>
					c.slugs.length >= 1 &&
					c.slugs.length <= ENTRIES_MAX &&
					c.expectedNth === nthBeforeRetry &&
					c.expectedMarksNth === marksNthBeforeRetry &&
					!c.slugs.includes(otherTarget.slug),
			),
			"every Retry lookup chunk is bounded, pinned to one page+marks snapshot, and ignores other outcomes",
		);
		assert.deepEqual(retryEntryCalls.flatMap((c) => c.slugs).sort(), retryTargets.map((t) => t.slug).sort());
		const retryWriteBatches = mock.sentChanges.slice(changesBeforeRetry);
		assert.ok(retryWriteBatches.every((b) => b.action === "archive" && b.items.length <= CHANGES_MAX));
		assert.deepEqual(
			bySlug(retryWriteBatches.flatMap((b) => b.items)),
			bySlug(retryTargets),
			"Retry writes exact target tuples without duplicates or substitutions",
		);

		// Reconnect re-reads Archived even when total count is unchanged and archiveNth stayed the same.
		page.render(<ArtifactsView focus={null} path={[]} root={null} route={ARCHIVE_ROUTE} />);
		const archiveShadow = await waitFor(() => {
			const el = document.querySelector<HTMLElement>('[data-artifacts-list="archived"]');
			assert.ok(el?.shadowRoot?.querySelector(`article[data-slug="${archivedA.slug}"]`));
			return el!.shadowRoot!;
		});
		mock.onReconnect = () => {
			mock.pages = mock.pages.map((entry) =>
				entry.slug === archivedA.slug ? { ...entry, archived: false, moveId: "m-restored" } : entry,
			);
			mock.publish(true);
		};
		const syncBeforeArchivedReconnect = mock.syncCalls.length;
		setConnection("waiting");
		await waitFor(() => assert.ok(document.querySelector("[data-artifacts-offline]")));
		setConnection("connected");
		await waitFor(() =>
			assert.ok(
				archiveShadow.querySelector(`article[data-slug="${archivedA.slug}"]`) === null,
				"Archived reloaded on reconnect and dropped restored item",
			),
		);
		assert.ok(mock.syncCalls.slice(syncBeforeArchivedReconnect).includes("reconnect"));

		// Single-page and split-page viewers render actual content and show stale warning + retry control after a failed read.
		const viewSlug = unseenLive[0]!.slug;
		const pageRoute = {
			value: { kind: "page", slug: viewSlug } as Shown,
			inner: [] as const,
			go: () => {},
			replace: () => {},
		};
		page.render(<ArtifactsView focus={null} path={[]} root={null} route={pageRoute} />);
		await waitFor(() => {
			assert.ok(
				document
					.querySelector('[data-artifacts="page"] [data-artifacts-markdown]')
					?.textContent?.includes(`Content for ${viewSlug}`),
				"single viewer renders opened content",
			);
		});
		assert.ok(document.querySelector('[data-artifacts="page"] [data-artifacts-stale]') === null);
		mock.failStore({ why: "connection", detail: "store down" });
		const singleRetry = await waitFor(() => {
			assert.ok(document.querySelector('[data-artifacts="page"] [data-artifacts-stale]'));
			const btn = document.querySelector<HTMLButtonElement>('[data-artifacts="page"] [data-artifacts-retry]');
			assert.ok(btn && !btn.disabled);
			return btn;
		});
		// Stale omission in single viewer shows stale warning + retry control instead of definitive NotAvailable.
		const absentSlug = slugOf(999);
		page.render(
			<ArtifactsView
				focus={null}
				path={[]}
				root={null}
				route={{ value: { kind: "page", slug: absentSlug }, inner: [] as const, go: () => {}, replace: () => {} }}
			/>,
		);
		await waitFor(() => {
			assert.ok(document.querySelector('[data-artifacts="page"] [data-artifacts-stale]'));
			assert.ok(document.querySelector('[data-artifacts="page"] [data-artifacts-retry]'));
		});
		// Switch back to cached single page and recover via retry control.
		page.render(<ArtifactsView focus={null} path={[]} root={null} route={pageRoute} />);
		await waitFor(() => assert.ok(document.querySelector('[data-artifacts="page"] [data-artifacts-stale]')));
		mock.onRefresh = () => mock.failStore(null);
		fireEvent.click(
			document.querySelector<HTMLButtonElement>('[data-artifacts="page"] [data-artifacts-retry]') ?? singleRetry,
		);
		await waitFor(() => assert.ok(document.querySelector('[data-artifacts="page"] [data-artifacts-stale]') === null));

		// Split viewer renders actual content and shows stale warning + retry control for cached page and stale omission.
		const splitSlug = seenLive[0]!.slug;
		page.render(<SplitPageView onBack={() => {}} onClose={() => {}} slug={splitSlug} />);
		await waitFor(() => {
			assert.ok(
				document
					.querySelector(`[data-artifacts-split-page="${splitSlug}"] [data-artifacts-markdown]`)
					?.textContent?.includes(`Content for ${splitSlug}`),
				"split viewer renders opened content",
			);
		});
		mock.failStore({ why: "connection", detail: "store down" });
		await waitFor(() => {
			const split = document.querySelector(`[data-artifacts-split-page="${splitSlug}"]`);
			assert.ok(split?.querySelector("[data-artifacts-stale]"));
			assert.ok(split?.querySelector("[data-artifacts-retry]"));
		});
		page.render(<SplitPageView onBack={() => {}} onClose={() => {}} slug={absentSlug} />);
		await waitFor(() => {
			const split = document.querySelector(`[data-artifacts-split-page="${absentSlug}"]`);
			assert.ok(split?.querySelector("[data-artifacts-stale]"));
			assert.ok(split?.querySelector("[data-artifacts-retry]"));
		});
		mock.onRefresh = () => mock.failStore(null);
		fireEvent.click(
			document.querySelector<HTMLButtonElement>(
				`[data-artifacts-split-page="${absentSlug}"] [data-artifacts-retry]`,
			)!,
		);
		await waitFor(() =>
			assert.ok(
				document.querySelector(`[data-artifacts-split-page="${absentSlug}"] [data-artifacts-stale]`) === null,
			),
		);
		assert.deepEqual(page.errors, []);
	});
});
