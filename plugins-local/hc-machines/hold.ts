// The page's hold of the machines, its names, and the page of another plugin that opens a terminal.

import type { ViewId } from "@earendil-works/pi-roam/v1";
import { Apps, type Held, homePath, PageConnection, useMe, useRegistry } from "@earendil-works/pi-roam/v1/web";
import type { HcMachines } from "./own.ts";
import { hcMachinesPlugin } from "./plugin.ts";

/** The Machines page. */
export const MachinesApp = hcMachinesPlugin.app("machines");

/** The machines, held. */
export type HeldMachines = Held<typeof HcMachines, readonly ["overview", "attempt"]>;

/** The page of `tenant.hc-start`, which starts a terminal. Another plugin's page is named by its address only. */
const START = "tenant.hc-start.start" as ViewId;

/** The address of the page that starts a terminal; `undefined` when this Pi has no such page. */
export function useStartPath(): string | undefined {
	return useRegistry(Apps)?.byId.has(START) ? homePath([], START) : undefined;
}

/** Whether the person is an owner. The server decides who may act; this only keeps others from a refused request. */
export function useOwner(): boolean {
	const me = useMe();
	return me?.kind === "person" && me.owner;
}

/** Whether the page has its connection to Pi: without it, what the page holds is old. */
export function useOnline(): boolean {
	return useRegistry(PageConnection) === "connected";
}
