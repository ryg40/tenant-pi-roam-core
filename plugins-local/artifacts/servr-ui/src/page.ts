// What servr's page asks of the plugin instead of its window and its server.

import { SvelteMap } from "svelte/reactivity";
import { beginWrite, finishWrite, type ResultState, type WriteOutcome } from "../../result-state.ts";
import type { Source, StoredPage } from "./types.ts";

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

/** Subscribers notified immediately when the Pi receives a newer list from the server. */
const listListeners = new Set<() => void>();

export function onListChange(fn: () => void): () => void {
	listListeners.add(fn);
	return () => {
		listListeners.delete(fn);
	};
}

export function notifyListChanged(): void {
	for (const fn of listListeners) fn();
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

/** Only the pictures of the currently shown list page, keyed by `slug\0key`. */
const pictures = new SvelteMap<string, string>();
let shownPages: readonly StoredPage[] = [];
let pictureGen = 0;

const pictureId = (slug: string, key: string) => `${slug}\0${key}`;

/** The address of a picture of the shown page, once it is there. */
export function pictureOf(slug: string, key: string): string | undefined {
	return pictures.get(pictureId(slug, key));
}

/**
 * Keeps only the pictures of `pages` and asks for every missing one of the shown page at once in one call. Drops any
 * late answer that belongs to an older page; absent or failed pictures stay out so the next list or connection asks again.
 */
export async function showPictures(pages: readonly StoredPage[]): Promise<void> {
	shownPages = pages;
	const mine = ++pictureGen;
	const want = new Set<string>();
	const missing: StoredPage[] = [];
	for (const page of pages) {
		if (page.thumbnail === null) continue;
		const id = pictureId(page.slug, page.thumbnail);
		if (want.has(id)) continue;
		want.add(id);
		if (!pictures.has(id)) missing.push(page);
	}
	for (const id of [...pictures.keys()]) {
		if (!want.has(id)) pictures.delete(id);
	}
	if (missing.length === 0 || sources.length === 0) return;
	const found = await source()
		.pictures(missing)
		.catch(() => null);
	if (mine !== pictureGen || sources.length === 0 || found === null) return;
	for (const [at, item] of missing.entries()) {
		const url = found[at] ?? null;
		if (url !== null && item.thumbnail !== null) pictures.set(pictureId(item.slug, item.thumbnail), url);
	}
}

/** Asks again for any picture of the shown page that is not loaded yet (for example after reconnecting). */
export function retryPictures(): void {
	if (shownPages.length > 0) void showPictures(shownPages);
}

/** Frees pictures when no page is mounted and retires any in-flight picture call. */
export function dropPictures(): void {
	pictureGen++;
	shownPages = [];
	pictures.clear();
}
