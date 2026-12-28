// What servr's compiled Travelr pages ask of their own mount through Svelte context instead of the window, document,
// and SvelteKit router.

import type { Source } from "../travelr-ui.d.ts";

/** Svelte context key carrying the mount-scoped source, retry counter, DOM lookup, and lifecycle hooks. */
export const PAGE_KEY = Symbol("travelr.page");

/** Per-pane handle passed into mounted Svelte pages through Svelte context so multiple mounts never share state. */
export type PageHost = {
	readonly source: Source;
	readonly retry: { readonly value: number };
	readonly byId: (id: string) => HTMLElement | null;
	readonly refreshAll: () => Promise<void>;
	readonly travelrHref: (path: string) => string;
	readonly keepFocus: () => void;
};

/** Finds an element by `id` inside `pane`, skipping hidden kept-alive sibling panes in `root`. */
export function findInPane(root: ShadowRoot, pane: HTMLElement | undefined, id: string): HTMLElement | null {
	const hit = root.getElementById(id);
	if (hit !== null && (pane === undefined || pane.contains(hit))) return hit;
	if (pane === undefined) return null;
	for (const el of pane.querySelectorAll("[id]")) {
		if (el instanceof HTMLElement && el.id === id) return el;
	}
	return null;
}

/** Scrolls to an anchor target inside the active pane of `root`, highlights it, and moves focus to it. */
export function scrollToHash(root: ShadowRoot, pane: HTMLElement | undefined, rawId: string): boolean {
	let target = findInPane(root, pane, rawId);
	if (target === null) {
		try {
			target = findInPane(root, pane, decodeURIComponent(rawId));
		} catch {
			return false;
		}
	}
	if (target === null) return false;
	for (const old of root.querySelectorAll("[data-travelr-target]")) old.removeAttribute("data-travelr-target");
	target.setAttribute("data-travelr-target", "");
	target.scrollIntoView({ block: "start" });
	if (!target.hasAttribute("tabindex") && target.tabIndex < 0) target.tabIndex = -1;
	target.focus({ preventScroll: true });
	return true;
}
