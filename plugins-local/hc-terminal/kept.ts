// The last terminals that left the page, kept alive and hidden so coming back opens them at once. Only terminals that
// do not show now count toward the limit (terminals shown side by side in a split are outside this pool). Leaving the
// page, hiding the tab, losing the right, or unloading the plugin ends all of them.

import { TerminalApp } from "./hold.ts";
import type { TerminalSession } from "./terminal-session.ts";

/** The most hidden terminals kept alive in one page. */
export const MAX_KEPT = 10;

/** What a kept terminal holds while it does not show. */
export type Kept = {
	readonly address: string;
	readonly area: HTMLElement;
	readonly content: HTMLElement;
	readonly field: HTMLTextAreaElement;
	readonly session: TerminalSession;
	/** The page key (`pageKeyNow`) where this terminal was parked; leaving it ends all kept terminals. */
	readonly page: string;
};

/** The minimal Navigation API surface read when the browser provides it (absent in jsdom). */
type NavigationEvents = {
	addEventListener(type: "currententrychange", listener: () => void): void;
	removeEventListener(type: "currententrychange", listener: () => void): void;
};

const parked = new Map<string, Kept>();
let closed = false;
let trimming = false;

function trim(): void {
	for (const [address, oldest] of parked) {
		if (parked.size <= MAX_KEPT) break;
		parked.delete(address);
		stopKept(oldest);
	}
}

/** The page's pool of hidden live terminals, least recently used first, capped at `MAX_KEPT`. */
export const kept = {
	/** Allows parking again (after a facet starts). */
	open(): void {
		closed = false;
	},

	/** Ends all kept terminals and refuses new ones until `open`. */
	close(): void {
		closed = true;
		kept.clear();
	},

	/**
	 * Takes the kept terminal at `address` out if it is live and matches `created`. One that lost its link or belongs to an
	 * earlier terminal at the same address is stopped and dropped.
	 */
	take(address: string, created?: number): Kept | undefined {
		const entry = parked.get(address);
		if (entry === undefined) return undefined;
		parked.delete(address);
		if (entry.session.isLive && matchesStart(entry.session.created, created)) return entry;
		stopKept(entry);
		return undefined;
	},

	/** The session kept at `address`, to draw its view the first time. Only `take` checks whether it may show. */
	peek(address: string): TerminalSession | undefined {
		return parked.get(address)?.session;
	},

	/** Parks a live, idle terminal while still on the same visible page; else stops it. Evicts the oldest over the limit. */
	park(entry: Kept): void {
		const samePage = !closed && document.visibilityState === "visible" && entry.page === pageKeyNow();
		if (!samePage) {
			stopKept(entry);
			kept.clearOutside(pageKeyNow());
			return;
		}
		if (!entry.session.canKeep || entry.session.isBusy) {
			stopKept(entry);
			return;
		}
		const existing = parked.get(entry.address);
		if (existing !== undefined && existing !== entry) {
			parked.delete(entry.address);
			stopKept(existing);
		}
		entry.session.hide();
		entry.area.remove();
		parked.set(entry.address, entry);
		// Evict after the commit's mounts finish so switching to the oldest kept terminal takes it out before trimming.
		if (parked.size > MAX_KEPT && !trimming) {
			trimming = true;
			queueMicrotask(() => {
				trimming = false;
				trim();
			});
		}
	},

	/** Ends the parked entry at `address` if it still holds `session` (link lost, ended, or refused while hidden). */
	drop(address: string, session: TerminalSession): void {
		const entry = parked.get(address);
		if (entry?.session !== session) return;
		parked.delete(address);
		stopKept(entry);
	},

	/** Ends every kept terminal that was parked on another page than `page`. */
	clearOutside(page: string): void {
		if (document.visibilityState !== "visible") {
			kept.clear();
			return;
		}
		for (const [address, entry] of [...parked]) {
			if (entry.page === page) continue;
			parked.delete(address);
			stopKept(entry);
		}
	},

	/** Ends every kept terminal. */
	clear(): void {
		const entries = [...parked.values()];
		parked.clear();
		for (const entry of entries) stopKept(entry);
	},
};

/**
 * Which app page the browser is on now. Switching between terminals of one app keeps the same key; going to another app
 * or to the standalone picker changes it, ending all kept terminals.
 */
export function pageKeyNow(): string {
	const app = new URLSearchParams(location.search).get("app");
	if (app === TerminalApp) return /(?:^|\/)-\//.test(location.pathname) ? "terminal" : "picker";
	return app === null ? "other" : `app:${app}`;
}

/** Ends kept terminals when the tab hides, the document unloads, the app changes, or the facet stops. Answers its end. */
export function followKept(): () => void {
	kept.open();
	const onVisible = () => {
		if (document.visibilityState !== "visible") kept.clear();
	};
	const onLeave = () => kept.clear();
	const onMove = () => kept.clearOutside(pageKeyNow());
	document.addEventListener("visibilitychange", onVisible);
	window.addEventListener("pagehide", onLeave);
	window.addEventListener("popstate", onMove);
	const nav = navigationOf();
	nav?.addEventListener("currententrychange", onMove);
	return () => {
		document.removeEventListener("visibilitychange", onVisible);
		window.removeEventListener("pagehide", onLeave);
		window.removeEventListener("popstate", onMove);
		nav?.removeEventListener("currententrychange", onMove);
		kept.close();
	};
}

/** Whether a kept terminal started at `actual` may stand in for a pane expecting `expected`. */
function matchesStart(actual: number | undefined, expected: number | undefined): boolean {
	return expected === undefined || actual === expected;
}

/** Detaches the viewer and removes its screen. The program in hc keeps running. */
export function stopKept(entry: Kept): void {
	entry.session.stop();
	entry.area.remove();
}

function navigationOf(): NavigationEvents | undefined {
	return "navigation" in window ? (window as { readonly navigation?: NavigationEvents }).navigation : undefined;
}
