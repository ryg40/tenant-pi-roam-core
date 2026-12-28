// The page's hold of the list, the page's name, the pages of an agent, and what the person wants to hear in this browser.

import { bool, obj, plugin } from "@earendil-works/pi-roam/v1";
import {
	Apps,
	type Hold,
	homePath,
	PageConnection,
	type Read,
	useHeld,
	useMe,
	usePageSlot,
	useRegistry,
	plugin as webPlugin,
} from "@earendil-works/pi-roam/v1/web";
import { useCallback, useEffect } from "react";
import { HcAgents } from "./own.ts";
import { hcAgentsPlugin } from "./plugin.ts";
import type { Wants } from "./tell.ts";

/** The Agents page. */
export const AgentsApp = hcAgentsPlugin.app("agents");

/** The page of a terminal in the plugin `tenant.hc-terminal`, by its address; `undefined` when this Pi does not have it. */
export function useTerminalPath(): ((address: string) => string) | undefined {
	const app = plugin("tenant.hc-terminal").app("terminal");
	return useRegistry(Apps)?.byId.has(app) ? (address) => homePath(address.split("/"), app) : undefined;
}

/** The page of a chat in the plugin `tenant.hc-chat`, by the address of its terminal; `undefined` when this Pi does not have it. */
export function useChatPath(): ((address: string) => string) | undefined {
	const app = plugin("tenant.hc-chat").app("chat");
	return useRegistry(Apps)?.byId.has(app) ? (address) => homePath(address.split("/"), app) : undefined;
}

/** The start page of the plugin `tenant.hc-start`; `undefined` when this Pi does not have it. */
export function useStartPath(): string | undefined {
	const app = plugin("tenant.hc-start").app("start");
	return useRegistry(Apps)?.byId.has(app) ? homePath([], app) : undefined;
}

const WINDOW = plugin("tenant.hc-window").app("window");

/** Where an agent opens from outside this page: in `tenant.hc-window` when this tab shows that, else its terminal, its chat or the list. */
export function useAgentPath(): (address: string) => string {
	const terminalPath = useTerminalPath();
	const chatPath = useChatPath();
	return (address) => {
		if (new URLSearchParams(location.search).get("app") === WINDOW) return homePath(address.split("/"), WINDOW);
		return (terminalPath ?? chatPath)?.(address) ?? homePath([], AgentsApp);
	};
}

/** What the person wants to hear in this browser. The sound needs no permission, and a notice does. */
const WantsSlot = webPlugin(hcAgentsPlugin.name).pageSlot<Wants>("wants", {
	initial: { sound: true, notice: false },
	stored: { version: 1, schema: obj({ sound: bool(), notice: bool() }) },
});

/**
 * What the person wants in this browser, and a setter for some of it: it leaves the rest as it is at that moment, here
 * and in the other tabs. A page slot does not follow other tabs, and here it must.
 */
export function useWants(): readonly [Wants, (change: Partial<Wants>) => void] {
	const [wants, setWants] = usePageSlot(WantsSlot);
	useEffect(() => {
		const tabs = new BroadcastChannel(WANTS);
		tabs.onmessage = ({ data }: MessageEvent<Partial<Wants>>) => setWants((now) => ({ ...now, ...data }));
		return () => tabs.close();
	}, [setWants]);
	const set = useCallback(
		(change: Partial<Wants>) => {
			setWants((now) => ({ ...now, ...change }));
			const tabs = new BroadcastChannel(WANTS);
			tabs.postMessage(change);
			tabs.close();
		},
		[setWants],
	);
	return [wants, set];
}

const WANTS = hcAgentsPlugin.id("wants");

/** Whether the person is an owner. The server decides who may read; this only keeps others from a refused request. */
export function useOwner(): boolean {
	const me = useMe();
	return me?.kind === "person" && me.owner;
}

/** The list for an owner; loading for anyone else. */
export function useAgents<const R extends Read<typeof HcAgents>>(read: R): Hold<typeof HcAgents, R> {
	return useHeld(HcAgents, useOwner() ? {} : undefined, read);
}

/** Whether the page has its connection to Pi: without it, what the page holds is old. */
export function useOnline(): boolean {
	return useRegistry(PageConnection) === "connected";
}
