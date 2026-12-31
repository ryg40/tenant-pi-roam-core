// The page's holds, who may see it, and what it keeps for a person.

import { arr, str } from "@earendil-works/pi-roam/v1";
import { type Held, PageConnection, useMe, useRegistry, plugin as webPlugin } from "@earendil-works/pi-roam/v1/web";
import type { Architecture } from "./contract.ts";
import type { Desk } from "./own.ts";
import { architecturePlugin } from "./plugin.ts";

/** The tables, held. */
export type HeldTables = Held<typeof Architecture, readonly ["mark", "shape"]>;

/** The changes, held. */
export type HeldDesk = Held<typeof Desk, readonly ["undo"]>;

/** The groups of a view that are folded, by their keys: for each person and browser. */
export const FoldedGroups = webPlugin(architecturePlugin.name).pageSlot<readonly string[]>("folded-groups", {
	initial: [],
	stored: { version: 1, schema: arr(str()) },
});

/** Whether the person is an owner. The server decides who may act; this only keeps others from a refused request. */
export function useOwner(): boolean {
	const me = useMe();
	return me?.kind === "person" && me.owner;
}

/** Whether the page has its connection to Pi. */
export function useOnline(): boolean {
	return useRegistry(PageConnection) === "connected";
}
