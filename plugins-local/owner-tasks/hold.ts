// The page's hold of the tasks, the addresses it links to, and what the owner typed.

import {
	Apps,
	type Hold,
	homePath,
	PageConnection,
	plugin,
	type Read,
	useHeld,
	useMe,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { OwnerTasks } from "./own.ts";
import { ownerTasksPlugin } from "./plugin.ts";

/** The page of the tasks. */
export const TasksApp = ownerTasksPlugin.app("tasks");

/** The own answers that are typed and not used yet, by task: a redraw or a lost link keeps them. */
export const Typed = plugin(ownerTasksPlugin.name).pageSlot<string>("typed", { initial: "" });

/** Whether the person is an owner. The server decides who may read; this only keeps others from a refused request. */
export function useOwner(): boolean {
	const me = useMe();
	return me?.kind === "person" && me.owner;
}

/** The tasks for an owner; loading for anyone else. */
export function useTasks<const R extends Read<typeof OwnerTasks>>(read: R): Hold<typeof OwnerTasks, R> {
	return useHeld(OwnerTasks, useOwner() ? {} : undefined, read);
}

/** Whether the page has its connection to Pi: without it, what the page holds is old. */
export function useOnline(): boolean {
	return useRegistry(PageConnection) === "connected";
}

/** The page of a chat in the plugin `tenant.hc-chat`, by the address of its terminal; `undefined` when this Pi does not have it. */
export function useChatPath(): ((address: string) => string) | undefined {
	const app = plugin("tenant.hc-chat").app("chat");
	return useRegistry(Apps)?.byId.has(app) ? (address) => homePath(address.split("/"), app) : undefined;
}

/** The page of a terminal in the plugin `tenant.hc-terminal`, by its address; `undefined` when this Pi does not have it. */
export function useTerminalPath(): ((address: string) => string) | undefined {
	const app = plugin("tenant.hc-terminal").app("terminal");
	return useRegistry(Apps)?.byId.has(app) ? (address) => homePath(address.split("/"), app) : undefined;
}
