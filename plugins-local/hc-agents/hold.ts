// The page's hold of the list, the page's name, the pages of an agent, and what the person wants to hear in this browser.

import { bool, obj, plugin, type ViewId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import {
	Apps,
	type Hold,
	homePath,
	PageConnection,
	type Read,
	useComponent,
	useHeld,
	useMe,
	usePageSlot,
	useRegistry,
	plugin as webPlugin,
} from "@earendil-works/pi-roam/v1/web";
import { CodingScreen } from "@earendil-works/pi-roam/v1/web/coding";
import { useCallback, useEffect } from "react";
import { HcAgents } from "./own.ts";
import { hcAgentsPlugin } from "./plugin.ts";
import type { Wants } from "./tell.ts";

/** The Agents page. */
export const AgentsApp = hcAgentsPlugin.app("agents");

const TERMINAL = plugin("tenant.hc-terminal").app("terminal");
const CHAT = plugin("tenant.hc-chat").app("chat");
const WINDOW = plugin("tenant.hc-window").app("window");

/** A link by terminal address, only when this Pi has the app. */
function usePath(app: ViewId) {
	return useRegistry(Apps)?.byId.has(app) ? (address: string) => homePath(address.split("/"), app) : undefined;
}

/** Links to the terminal itself. */
export const useTerminalPath = () => usePath(TERMINAL);

/** Links to the chat of the agent in the terminal. */
export const useChatPath = () => usePath(CHAT);

/** The start page of the plugin `tenant.hc-start`; `undefined` when this Pi does not have it. */
export function useStartPath(): string | undefined {
	const app = plugin("tenant.hc-start").app("start");
	return useRegistry(Apps)?.byId.has(app) ? homePath([], app) : undefined;
}

/** A notice follows the app in this tab at the click, not the one that was there when the notice came. */
export function useAgentPath(): (address: string) => string {
	const screen = useComponent(CodingScreen);
	const terminalPath = useTerminalPath();
	const chatPath = useChatPath();
	return (address) => {
		const app = new URLSearchParams(location.search).get("app");
		if (app === CodingApp && screen !== undefined) return homePath(["~hc", "t", ...address.split("/")], CodingApp);
		if (app === WINDOW) return homePath(address.split("/"), WINDOW);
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
