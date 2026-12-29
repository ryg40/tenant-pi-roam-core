// What servr's page asks of the plugin instead of its window and its server.

import { SvelteMap } from "svelte/reactivity";
import { beginWrite, finishWrite, type ResultState, type WriteOutcome } from "../../result-state.ts";
import type { PictureRefresh, Source, StoredPage } from "./types.ts";

/**
 * The sources of the pages that are drawn now. Each asks the same store of the same Pi, so any of them answers for all;
 * the newest one does, as the one of a page that went away holds nothing any more.
 */
export const sources: Source[] = [];

/** The source that answers now. servr's page asks nothing after its last one is gone. */
export function source(): Source {
	const newest = sources.at(-1);
	if (newest === undefined) throw new Error("artifactr: no page is drawn");
	return newest;
}

export const addressOf = (slug: string) => source().addressOf(slug);
export const listAddress = (archived: boolean) => source().listAddress(archived);
export const walkrAddress = () => source().walkrAddress();
export const keptQuery = (archived: boolean) => source().kept(archived);
export const keepQuery = (archived: boolean, query: string) => source().keep(archived, query);
export const download = (slug: string, version: string) => source().download(slug, version);
export const syncList = (when: "open" | "poll") => source().sync(when);
export const readTargets = (list: "live" | "archived", slugs: ReadonlySet<string>, newOnly = false) =>
	source().targets(list, slugs, newOnly);

/** Whether any Artifactr list container is currently visible on screen. */
export const anyListVisible = (): boolean =>
	[...document.querySelectorAll<HTMLElement>("[data-artifacts-list]")].some((el) => el.checkVisibility() === true);

/** Svelte context key for this mount's host-scoped result state and source. */
export const RESULT_CONTEXT = Symbol("artifactr-result");
export type ResultContext = { readonly current: ResultState; readonly source: Source };

/** Tracks a write in the host's `ListResult` slot, capturing the slot before awaiting so unmount still settles it. */
export function trackWrite(targets: readonly StoredPage[]) {
	const slot = source().result;
	let runId = 0;
	slot.set((before) => {
		const started = beginWrite(before);
		runId = started.runId;
		return started.state;
	});
	return (raw: Omit<WriteOutcome, "targets">) =>
		slot.set((before) => finishWrite(before, runId, { ...raw, targets }, anyListVisible()));
}

/** Subscribers notified when the server pushes a newer list (`force`: reload unconditionally, e.g. after reconnect). */
const listListeners = new Set<(force: boolean) => void>();

export function onListChange(fn: (force: boolean) => void): () => void {
	listListeners.add(fn);
	return () => {
		listListeners.delete(fn);
	};
}

export function notifyListChanged(force = false): void {
	for (const fn of listListeners) fn(force);
}

type DialogRestore = { readonly previous: HTMLElement | null; readonly fallbackSlugs: readonly string[] };
type MountState = { busy: number; activeRestore?: DialogRestore; pendingAfterAction?: DialogRestore };

/** Per-mount dialog/action state keyed by shadow root; replaced on each mount so torn-down mounts never touch DOM. */
const mounts = new WeakMap<ShadowRoot, MountState>();

export function beginMount(root: ShadowRoot): MountState {
	const state: MountState = { busy: 0 };
	mounts.set(root, state);
	return state;
}

export function endMount(root: ShadowRoot, state: MountState): void {
	if (mounts.get(root) === state) mounts.delete(root);
}

/** Marks the start of a user-triggered write in `ArtifactrIndex.svelte` so dialog teardown waits for DOM updates. */
export function beginAction(root: Node | undefined): MountState | undefined {
	const state = root instanceof ShadowRoot ? mounts.get(root) : undefined;
	if (state !== undefined) state.busy++;
	return state;
}

/** Runs after a user-triggered write finishes: restores focus if a dialog closed for that write and its opener is gone. */
export function endAction(root: Node | undefined, state: MountState | undefined): void {
	if (state === undefined) return;
	if (state.busy > 0) state.busy--;
	if (!(root instanceof ShadowRoot) || mounts.get(root) !== state || state.busy > 0) return;
	const pending = state.pendingAfterAction;
	if (pending === undefined) return;
	state.pendingAfterAction = undefined;
	if (root.querySelector("dialog[open]") !== null) return;
	// If the reader already focused another surviving control inside the list, respect their choice.
	const active = root.activeElement;
	if (active instanceof HTMLElement && active.isConnected && !isDisabled(active) && active !== pending.previous)
		return;
	restoreFocus(root, pending);
}

/** Focuses `#artifact-list` in `root` (without moving scroll when `resetScroll` is false). */
export function focusList(root: ShadowRoot, resetScroll = true): void {
	if (resetScroll) {
		const scroll = root.querySelector<HTMLElement>(".scroll");
		if (scroll !== null) scroll.scrollTop = 0;
	}
	const list = root.getElementById("artifact-list");
	if (list === null) return;
	if (!list.hasAttribute("tabindex")) list.tabIndex = -1;
	list.focus({ preventScroll: true });
}

const escapeSlug = (slug: string) =>
	typeof CSS !== "undefined" && typeof CSS.escape === "function" ? CSS.escape(slug) : slug;

/** Scrolls the row link for `slug` into view and focuses it after Back, falling back to `#artifact-list`. */
export function focusPageLink(root: ShadowRoot, slug: string, control: "title" | "open"): void {
	const article = root.querySelector<HTMLElement>(`article[data-slug="${escapeSlug(slug)}"]`);
	const target =
		article?.querySelector<HTMLElement>(control === "open" ? "a.primary" : "a.open") ??
		article?.querySelector<HTMLElement>("a.open, a.primary");
	if (target === null || target === undefined) {
		focusList(root, false);
		return;
	}
	target.scrollIntoView({ block: "nearest" });
	target.focus({ preventScroll: true });
}

function isDisabled(element: HTMLElement): boolean {
	return "disabled" in element && Boolean((element as HTMLButtonElement).disabled);
}

function focusRowOrList(root: ShadowRoot, fallbackSlugs: readonly string[]): void {
	for (const slug of fallbackSlugs) {
		const article = root.querySelector<HTMLElement>(`article[data-slug="${escapeSlug(slug)}"]`);
		const target = article?.querySelector<HTMLElement>(
			"a.open, button.inspect, input:not(:disabled), button:not(:disabled)",
		);
		if (target !== null && target !== undefined && !isDisabled(target)) {
			target.focus({ preventScroll: true });
			return;
		}
	}
	focusList(root, false);
}

function restoreFocus(root: ShadowRoot, info: DialogRestore): void {
	if (info.previous?.isConnected && !isDisabled(info.previous)) {
		info.previous.focus({ preventScroll: true });
		return;
	}
	focusRowOrList(root, info.fallbackSlugs);
}

/**
 * Opens a dialog inside `.frame` instead of the viewport top layer, keeping focus inside it and restoring on either
 * `close` or conditional DOM removal (`{#if pending.length}`) to the opener, the next surviving row, or `#artifact-list`.
 */
export function openDialog(dialog: HTMLDialogElement): void {
	const root = dialog.getRootNode();
	const state = root instanceof ShadowRoot ? mounts.get(root) : undefined;
	let restore: DialogRestore | undefined;
	if (root instanceof ShadowRoot && state !== undefined) {
		const active = root.activeElement instanceof HTMLElement ? root.activeElement : null;
		const inherited = active?.closest("dialog") !== null ? state.activeRestore : undefined;
		if (inherited !== undefined) {
			restore = inherited;
		} else {
			const row = active?.closest<HTMLElement>("article[data-slug]") ?? null;
			const rows = [...root.querySelectorAll<HTMLElement>("article[data-slug]")];
			const rowIndex = row === null ? -1 : rows.indexOf(row);
			const fallbackSlugs =
				rowIndex < 0
					? []
					: [...rows.slice(rowIndex + 1), ...rows.slice(0, rowIndex).reverse()]
							.map((el) => el.dataset.slug ?? "")
							.filter(Boolean);
			restore = { previous: active, fallbackSlugs };
		}
		state.activeRestore = restore;
	}

	dialog.show();
	if (!dialog.hasAttribute("tabindex")) dialog.tabIndex = -1;
	const focusControl = () => {
		const target = dialog.querySelector<HTMLElement>("button:not(:disabled), [href], input:not(:disabled)");
		if (target !== null) target.focus({ preventScroll: true });
		return target !== null;
	};
	if (!focusControl()) {
		dialog.focus({ preventScroll: true });
		// Svelte renders `{#if showDetails}` after `openDialog` returns: move focus into the first control once it is there.
		queueMicrotask(() => {
			if (root instanceof ShadowRoot && mounts.get(root) !== state) return;
			if (dialog.isConnected && dialog.open && (!(root instanceof ShadowRoot) || root.activeElement === dialog))
				focusControl();
		});
	}

	if (!(root instanceof ShadowRoot) || state === undefined || restore === undefined) return;
	const info = restore;
	let finished = false;
	let observer: MutationObserver | undefined;
	const onTeardown = () => {
		if (finished) return;
		finished = true;
		dialog.removeEventListener("close", onTeardown);
		observer?.disconnect();
		queueMicrotask(() => {
			if (mounts.get(root) !== state || root.querySelector("dialog[open]") !== null) return;
			if (state.activeRestore === info) state.activeRestore = undefined;
			if (state.busy > 0) {
				state.pendingAfterAction = info;
				return;
			}
			restoreFocus(root, info);
		});
	};
	dialog.addEventListener("close", onTeardown, { once: true });
	const parent = dialog.parentNode;
	if (parent !== null) {
		observer = new MutationObserver(() => {
			if (!dialog.isConnected) onTeardown();
		});
		observer.observe(parent, { childList: true });
	}
}

/** The vertical midpoint of `.frame` in viewport coordinates, for placing the delete confirmation opposite the tap. */
export function frameMiddle(element: Element): number {
	const root = element.getRootNode();
	const frame = root instanceof ShadowRoot ? root.querySelector(".frame") : null;
	if (frame === null) return window.innerHeight / 2;
	const { top, height } = frame.getBoundingClientRect();
	return top + height / 2;
}

type PictureEntry =
	| {
			readonly kind: "ok";
			readonly url: string;
			readonly expiresAt: number;
			readonly retried: boolean;
			readonly recoveryGen: number;
	  }
	| { readonly kind: "failed" };

/** Only the pictures of the currently shown list page, keyed by `slug\0key`. */
const pictures = new SvelteMap<string, PictureEntry>();
/** Latest in-flight request token per `slug\0key` so a redraw never cancels another entry's retry. */
const inFlight = new Map<string, number>();
let shownPages: readonly StoredPage[] = [];
let shownIds = new Set<string>();
let reqSeq = 0;
let recoveryGen = 0;
let expiredQueued = false;

const pictureId = (slug: string, key: string) => `${slug}\0${key}`;

/** The address of a picture of the shown page while still within its lifetime; queues a refresh if expired. */
export function pictureOf(slug: string, key: string): string | undefined {
	const entry = pictures.get(pictureId(slug, key));
	if (entry?.kind !== "ok") return undefined;
	if (Date.now() < entry.expiresAt) return entry.url;
	if (!expiredQueued && sources.length > 0) {
		expiredQueued = true;
		queueMicrotask(() => {
			expiredQueued = false;
			retryPictures("expired");
		});
	}
	return undefined;
}

/** Keeps only the pictures of `pages` and asks for every missing, expired, or (on recovery/return/refresh) failed one. */
export async function showPictures(pages: readonly StoredPage[], mode: PictureRefresh = "expired"): Promise<void> {
	shownPages = pages;
	const now = Date.now();
	const startedRecoveryGen = recoveryGen;
	const want = new Set<string>();
	const missing: { readonly page: StoredPage; readonly id: string; readonly wasFailed: boolean }[] = [];
	let needFresh = mode !== "expired";
	for (const page of pages) {
		if (page.thumbnail === null) continue;
		const id = pictureId(page.slug, page.thumbnail);
		if (want.has(id)) continue;
		want.add(id);
		const existing = pictures.get(id);
		if (mode === "expired") {
			if (inFlight.has(id)) continue;
			if (existing?.kind === "failed") continue;
			if (existing?.kind === "ok" && now < existing.expiresAt) continue;
			if (existing !== undefined) {
				needFresh = true;
				pictures.delete(id);
			}
			missing.push({ page, id, wasFailed: false });
		} else if (mode === "return") {
			if (inFlight.has(id)) continue;
			if (existing?.kind === "ok" && now < existing.expiresAt) continue;
			const isFailed = existing?.kind === "failed";
			if (existing !== undefined) pictures.delete(id);
			missing.push({ page, id, wasFailed: isFailed });
		} else if (mode === "failed") {
			const isFailed = existing?.kind === "failed" || inFlight.has(id);
			const isExpired = existing?.kind === "ok" && now >= existing.expiresAt;
			if (existing !== undefined && !isFailed && !isExpired) continue;
			if (existing !== undefined) pictures.delete(id);
			missing.push({ page, id, wasFailed: isFailed });
		} else {
			if (existing !== undefined) pictures.delete(id);
			missing.push({ page, id, wasFailed: false });
		}
	}
	shownIds = want;
	for (const id of [...pictures.keys()]) if (!want.has(id)) pictures.delete(id);
	for (const id of [...inFlight.keys()]) if (!want.has(id)) inFlight.delete(id);
	if (missing.length === 0 || sources.length === 0) return;
	const token = ++reqSeq;
	for (const { id } of missing) inFlight.set(id, token);
	const startedAt = Date.now();
	const found = await source()
		.pictures(
			missing.map(({ page }) => page),
			needFresh,
		)
		.catch(() => null);
	for (const [at, { id, wasFailed }] of missing.entries()) {
		if (inFlight.get(id) !== token) continue;
		inFlight.delete(id);
		if (sources.length === 0 || !shownIds.has(id)) continue;
		const addr = found?.[at] ?? null;
		pictures.set(
			id,
			addr !== null && addr.ttlMs > 0
				? {
						kind: "ok",
						url: addr.url,
						expiresAt: startedAt + addr.ttlMs,
						retried: wasFailed,
						recoveryGen: startedRecoveryGen,
					}
				: { kind: "failed" },
		);
	}
}

/** Retries a failed `<img>` once with a brand-new address (`fresh: true`), allowing one fresh try for late pre-recovery errors. */
export async function pictureFailed(slug: string, key: string, failedUrl: string): Promise<void> {
	const id = pictureId(slug, key);
	const current = pictures.get(id);
	if (current?.kind !== "ok" || current.url !== failedUrl) return;
	if (current.retried && current.recoveryGen >= recoveryGen) {
		pictures.set(id, { kind: "failed" });
		return;
	}
	const item = shownPages.find((page) => page.slug === slug && page.thumbnail === key);
	if (item === undefined || inFlight.has(id) || sources.length === 0) return;
	const startedRecoveryGen = recoveryGen;
	const token = ++reqSeq;
	inFlight.set(id, token);
	const startedAt = Date.now();
	const found = await source()
		.pictures([item], true)
		.catch(() => null);
	if (inFlight.get(id) !== token) return;
	inFlight.delete(id);
	if (sources.length === 0 || !shownIds.has(id)) return;
	const nowEntry = pictures.get(id);
	if (nowEntry?.kind !== "ok" || nowEntry.url !== failedUrl) return;
	const addr = found?.[0] ?? null;
	pictures.set(
		id,
		addr !== null && addr.ttlMs > 0
			? {
					kind: "ok",
					url: addr.url,
					expiresAt: startedAt + addr.ttlMs,
					retried: true,
					recoveryGen: startedRecoveryGen,
				}
			: { kind: "failed" },
	);
}

/** Refreshes shown pictures (`expired`: missing/expired, `return`: settled failures, `failed`: outage recovery, `all`: reconnect). */
export function retryPictures(mode: PictureRefresh = "expired"): void {
	if (mode === "all") {
		recoveryGen++;
		pictures.clear();
		inFlight.clear();
	} else if (mode === "failed") {
		recoveryGen++;
	}
	if (shownPages.length > 0) void showPictures(shownPages, mode);
}

/** Frees pictures when no page is mounted and retires any in-flight picture call. */
export function dropPictures(): void {
	expiredQueued = false;
	recoveryGen = 0;
	shownPages = [];
	shownIds = new Set();
	inFlight.clear();
	pictures.clear();
}
