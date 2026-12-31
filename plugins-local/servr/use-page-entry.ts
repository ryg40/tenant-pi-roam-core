// Whether the page has an entry: in the title bar, and in the lists of `tenant.hc-window`. The address of the page opens
// it also without one. Every plugin with a `page-entry.ts` has this same file: change all of them together.

import type { ViewId } from "@earendil-works/pi-roam/v1";
import { plugin, slotOf, useHeld, useHost } from "@earendil-works/pi-roam/v1/web";
import { useEffect } from "react";
import { PageEntry } from "./own.ts";

/** The pages that the window of hc leaves out of its lists, by their ids. */
const PagesWithoutEntry = plugin("tenant.hc-window").pageSlot<Readonly<Record<string, true>>>("pages-without-entry", {
	initial: {},
});

/** Whether the pages `apps` have an entry now, for an owner. `apps` is one and the same list at each call. */
export function usePageEntry(owner: boolean, apps: readonly ViewId[]): boolean {
	const host = useHost();
	const hold = useHeld(PageEntry, owner ? {} : undefined, ["shows"]);
	const shows = hold.kind === "ready" && hold.held.data.shows;
	useEffect(() => {
		if (shows) return;
		const slot = slotOf(host, PagesWithoutEntry);
		slot.set((now) => ({ ...now, ...Object.fromEntries(apps.map((app) => [app, true as const])) }));
		return () => {
			slot.set((now) => Object.fromEntries(Object.entries(now).filter(([id]) => !apps.some((app) => app === id))));
		};
	}, [host, shows, apps]);
	return shows;
}
