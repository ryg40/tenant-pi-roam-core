// What the page knows of who reads it and of its connection.

import { PageConnection, plugin, useMe, useRegistry } from "@earendil-works/pi-roam/v1/web";

/** The app whose page shows beside a coordinator in `tenant.hc-window`; `null`: none. The address names a hidden page too. */
export const BesideShown = plugin("tenant.hc-window").pageSlot<string | null>("beside-shown", { initial: null });

/** Whether the person is an owner. The server decides who may read; this only keeps others from a refused request. */
export function useOwner(): boolean {
	const me = useMe();
	return me?.kind === "person" && me.owner;
}

/** The members of `HcList` that views read together. */
export const LIST_READ = ["meta", "agents"] as const;

/** Whether the page has its connection to Pi: without it, what the page holds is old. */
export function useOnline(): boolean {
	return useRegistry(PageConnection) === "connected";
}
