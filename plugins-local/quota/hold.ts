// The page's hold of the rows, and the page's name.

import { type Hold, PageConnection, type Read, useHeld, useMe, useRegistry } from "@earendil-works/pi-roam/v1/web";
import { Quota } from "./own.ts";
import { quotaPlugin } from "./plugin.ts";

/** The Quota page. */
export const QuotaApp = quotaPlugin.app("quota");

/** Whether the person is an owner. The server decides who may read; this only keeps others from a refused request. */
export function useOwner(): boolean {
	const me = useMe();
	return me?.kind === "person" && me.owner;
}

/** The rows for an owner; loading for anyone else. */
export function useQuota<const R extends Read<typeof Quota>>(read: R): Hold<typeof Quota, R> {
	return useHeld(Quota, useOwner() ? {} : undefined, read);
}

/** Whether the page has its connection to Pi: without it, what the page holds is old. */
export function useOnline(): boolean {
	return useRegistry(PageConnection) === "connected";
}
