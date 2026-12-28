// The entry of `travelr-ui.js`: draws servr's Travelr pages into a shadow root, keeps overview and repositories panes
// mounted across sub-route visits so Back restores them at the same scroll position and open cards, manages keyboard
// focus on moves, and updates routes in place.

import styles from "roam:styles";
import OverviewPage from "servr-route:travelr/+page.svelte";
import InitiativePage from "servr-route:travelr/initiatives/[id]/+page.svelte";
import ReposPage from "servr-route:travelr/repos/+page.svelte";
import RepoPage from "servr-route:travelr/repos/[name]/+page.svelte";
import { mount, tick, unmount } from "svelte";
import type { Answer, MaybePromise, NavigateOptions, Source, TravelrRoute } from "../travelr-ui.d.ts";
import { findInPane, PAGE_KEY, type PageHost, scrollToHash } from "./page.ts";
import { box } from "./state.ts";

/** Max saved scroll positions and Back openers per mounted Travelr view. */
const HISTORY_LIMIT = 32;

const sheets = new WeakMap<Document, CSSStyleSheet>();

type RouteMode = "initial" | "navigate" | "update";
type FocusMode = "heading" | "opener" | "opener-or-href";
type KeptKey = "overview" | "repos";
type PageComponent = Parameters<typeof mount>[0];
type SavedOpener = { readonly el: HTMLElement | null; readonly href: string | null };

type KeptPane = {
	readonly el: HTMLDivElement;
	readonly component: PageComponent;
	page?: ReturnType<typeof mount>;
	box?: { value: { summary: Answer<unknown> } };
	retry?: { value: number };
	dirty: boolean;
	retryPending: boolean;
};

const makeKept = (component: PageComponent): KeptPane => ({
	el: document.createElement("div"),
	component,
	dirty: false,
	retryPending: false,
});

const routeKey = (route: TravelrRoute): string =>
	route.kind === "overview" || route.kind === "repos" ? route.kind : `${route.kind}\0${route.id}`;

function sameAnswer<T>(a: Answer<T>, b: Answer<T>): boolean {
	if (a.ok && b.ok) return a.value === b.value;
	if (!a.ok && !b.ok) return a.error.code === b.error.code && a.error.message === b.error.message;
	return false;
}

function remember<Value>(map: Map<string, Value>, key: string, value: Value): void {
	if (map.has(key)) map.delete(key);
	else if (map.size >= HISTORY_LIMIT) {
		const oldest = map.keys().next().value;
		if (oldest !== undefined) map.delete(oldest);
	}
	map.set(key, value);
}

function findLinkByHref(pane: HTMLElement, href: string): HTMLElement | null {
	for (const link of pane.querySelectorAll("a[href]")) {
		if (link instanceof HTMLElement && link.getAttribute("href") === href) return link;
	}
	return null;
}

function sheetFor(doc: Document): CSSStyleSheet {
	let sheet = sheets.get(doc);
	if (sheet === undefined) {
		const Ctor = doc.defaultView?.CSSStyleSheet ?? CSSStyleSheet;
		sheet = new Ctor();
		sheet.replaceSync(styles);
		sheets.set(doc, sheet);
	}
	return sheet;
}

function mountPage(
	component: PageComponent,
	target: HTMLElement,
	state: { value: Record<string, unknown> },
	host: PageHost,
) {
	return mount(component, {
		target,
		context: new Map([[PAGE_KEY, host]]),
		props: {
			get data() {
				return state.value;
			},
		},
	});
}

export function mountTravelr(root: ShadowRoot, source: Source, initialRoute: TravelrRoute) {
	root.adoptedStyleSheets = [sheetFor(root.ownerDocument)];
	const frame = document.createElement("div");
	frame.className = "frame";
	const scroll = document.createElement("div");
	scroll.className = "scroll";
	const main = document.createElement("div");
	main.className = "shell-main";
	scroll.append(main);
	frame.append(scroll);
	root.append(frame);

	const kept: Record<KeptKey, KeptPane> = { overview: makeKept(OverviewPage), repos: makeKept(ReposPage) };
	const keptList: readonly [KeptKey, KeptPane][] = [
		["overview", kept.overview],
		["repos", kept.repos],
	];
	const detailEl = document.createElement("div");
	const scrollTops = new Map<string, number>();
	const openers = new Map<string, SavedOpener>();

	let currentRoute = initialRoute;
	let shownKey: string | undefined;
	let shownPane: HTMLElement | undefined;
	let pendingMove: { readonly key: string; readonly fresh: boolean } | undefined;
	let detailPage: ReturnType<typeof mount> | undefined;
	let detailBox: { value: Record<string, unknown> } | undefined;
	let detailRetry: { value: number } | undefined;
	let detailKey: string | undefined;
	let detailFailed = false;
	let requestSeq = 0;
	let disposed = false;

	const focusHeading = (pane: HTMLElement) => {
		const heading = pane.querySelector("h1");
		const target = heading instanceof HTMLElement ? heading : pane;
		if (!target.hasAttribute("tabindex") && target.tabIndex < 0) target.tabIndex = -1;
		target.focus({ preventScroll: true });
	};

	const keepFocus = (pane: HTMLElement) => {
		const focused = root.activeElement;
		if (!(focused instanceof HTMLElement) || !pane.contains(focused)) return;
		const summary = focused.closest("details")?.querySelector(":scope > summary");
		void tick().then(() => {
			const active = root.ownerDocument.activeElement;
			if (
				disposed ||
				pane.hidden ||
				focused.isConnected ||
				root.activeElement !== null ||
				(active !== null && !active.contains(root.host))
			)
				return;
			if (summary instanceof HTMLElement && summary.isConnected && pane.contains(summary))
				summary.focus({ preventScroll: true });
			else focusHeading(pane);
		});
	};

	const focusAfterMove = (pane: HTMLElement, key: string, focusMode: FocusMode) => {
		// Never pull focus back if the person moved it outside this Travelr host (for example a chat composer),
		// while still handing focus off from Pi Roam Chrome's ancestor `<main>` arrival placeholder.
		const active = root.ownerDocument.activeElement;
		if (active !== null && !active.contains(root.host)) return;
		if (focusMode !== "heading") {
			const saved = openers.get(key);
			if (saved !== undefined) {
				if (saved.el?.isConnected && pane.contains(saved.el)) return saved.el.focus({ preventScroll: true });
				if (focusMode === "opener-or-href" && saved.href !== null) {
					const found = findLinkByHref(pane, saved.href);
					if (found !== null) return found.focus({ preventScroll: true });
				}
			}
		}
		focusHeading(pane);
	};

	const makeHost = (pane: HTMLElement, retry: { readonly value: number }): PageHost => ({
		source,
		retry,
		byId: (id) => (disposed || pane.hidden || !pane.isConnected ? null : findInPane(root, pane, id)),
		refreshAll: async () => {
			await source.refresh();
			if (!disposed) reload();
		},
		travelrHref: (path) => source.hrefOf(path),
		keepFocus: () => keepFocus(pane),
	});

	const clearDetail = () => {
		if (detailPage !== undefined) void unmount(detailPage);
		detailPage = undefined;
		detailBox = undefined;
		detailRetry = undefined;
		detailKey = undefined;
		detailFailed = false;
		detailEl.remove();
	};

	const applyDetail = (key: string, component: PageComponent, data: Record<string, unknown>, failed: boolean) => {
		for (const [, pane] of keptList) if (pane.page !== undefined) pane.el.hidden = true;
		let remounted = false;
		if (detailPage !== undefined && detailBox !== undefined && detailKey === key) {
			detailBox.value = data;
		} else {
			clearDetail();
			detailBox = box(data);
			detailRetry = box(0);
			main.append(detailEl);
			detailKey = key;
			detailPage = mountPage(component, detailEl, detailBox, makeHost(detailEl, detailRetry));
			remounted = true;
		}
		detailFailed = failed;
		return { pane: detailEl, remounted };
	};

	const finish = (
		pane: HTMLElement,
		key: string,
		restoreTop: number | undefined,
		mode: RouteMode,
		focusMode: FocusMode,
	) => {
		shownPane = pane;
		shownKey = key;
		pendingMove = undefined;
		if (restoreTop !== undefined) scroll.scrollTo({ top: restoreTop, behavior: "instant" });
		if (mode === "navigate") focusAfterMove(pane, key, focusMode);
	};

	const showKept = (seq: number, key: KeptKey, mode: RouteMode, fresh: boolean) => {
		for (const [k, other] of keptList) if (k !== key && other.page !== undefined) other.el.hidden = true;
		clearDetail();
		const pane = kept[key];
		const restoreTop = mode === "update" ? undefined : key === "repos" && fresh ? 0 : (scrollTops.get(key) ?? 0);
		const needsRead =
			pane.page === undefined ||
			pane.dirty ||
			mode !== "navigate" ||
			(pane.retryPending && pane.box !== undefined && !pane.box.value.summary.ok);
		let changed = false;
		if (needsRead) {
			const summary = source.summary();
			if (pane.page === undefined || pane.box === undefined || pane.retry === undefined) {
				pane.box = box({ summary });
				pane.retry = box(0);
				if (!pane.el.isConnected) main.append(pane.el);
				pane.el.hidden = false;
				pane.page = mountPage(pane.component, pane.el, pane.box, makeHost(pane.el, pane.retry));
				changed = true;
			} else if (!sameAnswer(pane.box.value.summary, summary)) {
				pane.box.value = { summary };
				changed = true;
			}
			pane.dirty = false;
		}
		pane.el.hidden = false;
		if (pane.retryPending) {
			pane.retryPending = false;
			if (!changed && pane.box?.value.summary.ok && pane.retry !== undefined) pane.retry.value += 1;
		}
		const focusMode: FocusMode = fresh ? "heading" : "opener";
		finish(pane.el, key, restoreTop, changed ? "update" : mode, focusMode);
		if (changed && mode === "navigate") {
			void tick().then(() => {
				if (!disposed && seq === requestSeq) focusAfterMove(pane.el, key, focusMode);
			});
		}
	};

	const showRoute = (target: TravelrRoute, mode: RouteMode, fresh: boolean) => {
		const seq = ++requestSeq;
		if (target.kind === "overview" || target.kind === "repos") return showKept(seq, target.kind, mode, fresh);
		const key = routeKey(target);
		const restoreTop = mode === "update" ? undefined : fresh ? 0 : (scrollTops.get(key) ?? 0);
		const run = <T>(answer: MaybePromise<T>, apply: (value: T) => { pane: HTMLElement; remounted: boolean }) => {
			const done = (applied: { pane: HTMLElement; remounted: boolean }) =>
				finish(
					applied.pane,
					key,
					restoreTop,
					mode,
					fresh ? "heading" : applied.remounted ? "opener-or-href" : "opener",
				);
			if (!(answer instanceof Promise)) return done(apply(answer));
			void answer.then(async (value) => {
				if (disposed || seq !== requestSeq) return;
				const applied = apply(value);
				await tick();
				if (!disposed && seq === requestSeq) done(applied);
			});
		};
		if (target.kind === "repo") {
			const proposals = source.proposals();
			return run(source.repo(target.id), (card) =>
				applyDetail(key, RepoPage, { name: target.id, card, proposals }, !card.ok || !proposals.ok),
			);
		}
		run(source.initiative(target.id), (tree) => applyDetail(key, InitiativePage, { id: target.id, tree }, !tree.ok));
	};

	const reissue = () => {
		const move = pendingMove;
		if (move !== undefined && move.key === routeKey(currentRoute)) showRoute(currentRoute, "navigate", move.fresh);
		else showRoute(currentRoute, "update", false);
	};

	const reload = () => {
		for (const [k, pane] of keptList) if (currentRoute.kind !== k && pane.page !== undefined) pane.dirty = true;
		reissue();
	};

	const retryFailed = () => {
		for (const [k, pane] of keptList)
			if (currentRoute.kind !== k && pane.page !== undefined) pane.retryPending = true;
		if (currentRoute.kind === "overview" || currentRoute.kind === "repos") {
			const pane = kept[currentRoute.kind];
			if (pane.box !== undefined && !pane.box.value.summary.ok) reissue();
			else if (pane.retry !== undefined) pane.retry.value += 1;
			return;
		}
		if (detailFailed) reissue();
		else if (detailRetry !== undefined) detailRetry.value += 1;
	};

	showRoute(currentRoute, "initial", true);

	return {
		navigate: (route: TravelrRoute, options?: NavigateOptions) => {
			const fresh = options?.fresh ?? false;
			if (shownKey !== undefined) {
				remember(scrollTops, shownKey, scroll.scrollTop);
				if (fresh) {
					const active =
						options?.opener ?? (root.activeElement instanceof HTMLElement ? root.activeElement : null);
					if (active !== null) remember(openers, shownKey, { el: active, href: active.getAttribute("href") });
				}
			}
			currentRoute = route;
			pendingMove = { key: routeKey(route), fresh };
			showRoute(route, "navigate", fresh);
		},
		update: reload,
		retryFailed,
		scrollTo: (id: string) => scrollToHash(root, shownPane, id),
		unmount: () => {
			disposed = true;
			requestSeq += 1;
			pendingMove = undefined;
			shownPane = undefined;
			clearDetail();
			for (const [, pane] of keptList) {
				if (pane.page !== undefined) void unmount(pane.page);
				pane.page = undefined;
				pane.box = undefined;
				pane.retry = undefined;
			}
			scrollTops.clear();
			openers.clear();
			frame.remove();
		},
	};
}
