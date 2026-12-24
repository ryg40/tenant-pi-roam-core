// The page's addresses: Commandr at `/?app=tenant.hc-chat.chat`, the inbox at `/-/~list?app=tenant.hc-chat.chat`, the
// thread of the terminal `t7` at `/-/t7?app=tenant.hc-chat.chat` and of one on another machine at
// `/-/laptop/t7?app=tenant.hc-chat.chat`.

import { plugin } from "@earendil-works/pi-roam/v1";
import { Apps, homePath, type RouteShape, useRegistry } from "@earendil-works/pi-roam/v1/web";
import { isAddress } from "./own.ts";
import { hcChatPlugin } from "./plugin.ts";

/** The page. */
export const ChatApp = hcChatPlugin.app("chat");

/** What the page shows: Commandr (`home`), the inbox alone, or the thread of a terminal. */
export type ChatRoute =
	| { readonly kind: "home" }
	| { readonly kind: "list" }
	| { readonly kind: "thread"; readonly address: string };

/** The piece of the address that names the inbox. No terminal has this name (`isAddress`). */
const LIST = "~list";

/** The page's own part of its address. */
export const chatRoute: RouteShape<ChatRoute> = {
	parse: (segments) => {
		if (segments.length === 0) return { value: { kind: "home" }, inner: [] };
		const address = segments.join("/");
		if (address === LIST) return { value: { kind: "list" }, inner: [] };
		return isAddress(address) ? { value: { kind: "thread", address }, inner: [] } : undefined;
	},
	format: (at) => {
		switch (at.kind) {
			case "home":
				return [];
			case "list":
				return [LIST];
			case "thread":
				return at.address.split("/");
		}
	},
};

/** The path of the start address, which shows Commandr. */
export const homeChatPath = () => homePath(chatRoute.format({ kind: "home" }), ChatApp);

/** The path of the inbox: the way back from each thread, also from the one of Commandr. */
export const listPath = () => homePath(chatRoute.format({ kind: "list" }), ChatApp);

/** The path of the thread of `address`. */
export const chatPath = (address: string) => homePath(chatRoute.format({ kind: "thread", address }), ChatApp);

/** The page of a terminal in the plugin `tenant.hc-terminal`, by its address; `undefined` when this Pi does not have it. */
export function useTerminalPath(): ((address: string) => string) | undefined {
	const app = plugin("tenant.hc-terminal").app("terminal");
	return useRegistry(Apps)?.byId.has(app) ? (address) => homePath(address.split("/"), app) : undefined;
}
