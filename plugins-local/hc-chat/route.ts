// The page's addresses: the inbox at `/?app=tenant.hc-chat.chat`, the thread of the terminal `t7` at
// `/-/t7?app=tenant.hc-chat.chat` and of one on another machine at `/-/laptop/t7?app=tenant.hc-chat.chat`.

import { plugin } from "@earendil-works/pi-roam/v1";
import { Apps, homePath, type RouteShape, useRegistry } from "@earendil-works/pi-roam/v1/web";
import { isAddress } from "./own.ts";
import { hcChatPlugin } from "./plugin.ts";

/** The Chat page. */
export const ChatApp = hcChatPlugin.app("chat");

/** The page's own part of its address: the address of the open thread, or `null` for the inbox alone. */
export const chatRoute: RouteShape<string | null> = {
	parse: (segments) => {
		if (segments.length === 0) return { value: null, inner: [] };
		const address = segments.join("/");
		return isAddress(address) ? { value: address, inner: [] } : undefined;
	},
	format: (address) => (address === null ? [] : address.split("/")),
};

/** The path of the inbox (`null`), or of the thread of `address`. */
export const chatPath = (address: string | null) => homePath(chatRoute.format(address), ChatApp);

/** The page of a terminal in the plugin `tenant.hc-terminal`, by its address; `undefined` when this Pi does not have it. */
export function useTerminalPath(): ((address: string) => string) | undefined {
	const app = plugin("tenant.hc-terminal").app("terminal");
	return useRegistry(Apps)?.byId.has(app) ? (address) => homePath(address.split("/"), app) : undefined;
}
