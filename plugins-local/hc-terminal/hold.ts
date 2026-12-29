// The page's name and address, and its hold of the owners' object.

import { checkValue } from "@earendil-works/pi-roam/v1";
import {
	type Hold,
	homePath,
	PageConnection,
	type RouteShape,
	useHeld,
	useMe,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { useSyncExternalStore } from "react";
import { Address, HcTerminals } from "./own.ts";
import { hcTerminalPlugin } from "./plugin.ts";

/** The terminal page. */
export const TerminalApp = hcTerminalPlugin.app("terminal");

/** The page's piece of the address: a terminal's address as hc writes it, or none for the picker. */
export const terminalRoute: RouteShape<string | undefined> = {
	parse: (segments) => {
		if (segments.length === 0) return { value: undefined, inner: [] };
		const address = segments.join("/");
		return checkValue(Address, address) === undefined ? { value: address, inner: [] } : undefined;
	},
	format: (address) => address?.split("/") ?? [],
};

/** The page's address for the terminal at `address`; none: the picker's. */
export function terminalPath(address?: string): string {
	return homePath(terminalRoute.format(address), TerminalApp);
}

/** Whether the person is an owner. The server decides who may attach; this only keeps others from a refused request. */
export function useOwner(): boolean {
	const me = useMe();
	return me?.kind === "person" && me.owner;
}

/**
 * hc's terminals for an owner. Held without waiting for `Me`, which would cost a trip: the server refuses anyone else
 * (`admitOwner`). Loading for who `Me` says is none.
 */
export function useTerminals(): Hold<typeof HcTerminals> {
	const me = useMe();
	const mayOwn = me === undefined || (me.kind === "person" && me.owner);
	return useHeld(HcTerminals, mayOwn ? {} : undefined, []);
}

/** Whether the page has its connection to Pi. */
export function useOnline(): boolean {
	return useRegistry(PageConnection) === "connected";
}

/** Whether the tab is shown. */
export function useShown(): boolean {
	return useSyncExternalStore(subscribeShown, () => document.visibilityState === "visible");
}

function subscribeShown(changed: () => void): () => void {
	document.addEventListener("visibilitychange", changed);
	return () => document.removeEventListener("visibilitychange", changed);
}
