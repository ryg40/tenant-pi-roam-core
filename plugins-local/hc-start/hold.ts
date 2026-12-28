// The page's hold of the terminals, its names, and the address of a terminal's own page.

import { Apps, type Held, homePath, PageConnection, plugin, useMe, useRegistry } from "@earendil-works/pi-roam/v1/web";
import type { Changed, HcStart, Started, StartOrder } from "./own.ts";
import { hcStartPlugin } from "./plugin.ts";

/** The start page. */
export const StartApp = hcStartPlugin.app("start");

/** The terminals, held. */
export type HeldStart = Held<typeof HcStart, readonly ["board"]>;

/** What the owner chose last, kept while the browser's page lives. */
export const LastChoice = plugin(hcStartPlugin.name).pageSlot<{
	readonly machine: string | null;
	readonly space: string | null;
	readonly program: string;
}>("last-choice", { initial: { machine: null, space: null, program: "shell" } });

/**
 * The start that has no answer yet, with its id: also when the form went away with the connection, it can be sent again
 * and starts nothing twice.
 */
export const OpenOrder = plugin(hcStartPlugin.name).pageSlot<StartOrder | null>("open-order", { initial: null });

/** The page of a terminal in the plugin `tenant.hc-terminal`, by its address; `undefined` when this Pi does not have it. */
export function useTerminalPath(): ((address: string) => string) | undefined {
	const app = plugin("tenant.hc-terminal").app("terminal");
	return useRegistry(Apps)?.byId.has(app) ? (address) => homePath(address.split("/"), app) : undefined;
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

/** The id of a new start. `crypto.randomUUID` is missing on a page without TLS, as a phone in the own network has it. */
export function freshOrderId(): string {
	return [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** A call that did nothing. */
export type Refusal = Extract<Changed | Started, { readonly kind: "refused" }>;

/**
 * Whether the person is at the page around `part`. In the window of `tenant.hc-window` the page can be folded, or stand
 * beside a terminal in which they type: that window marks it while it shows and is what the person used last.
 */
export function isInUse(part: Element | null): boolean {
	const panel = part?.closest("[data-hc-beside]");
	return part !== null && (panel == null || panel.hasAttribute("data-hc-beside-used"));
}
