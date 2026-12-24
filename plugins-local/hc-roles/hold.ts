// The page's hold of the role models, its name and address, and the address of a terminal's own page.

import { bool, checkValue, nullable } from "@earendil-works/pi-roam/v1";
import {
	Apps,
	type Held,
	homePath,
	PageConnection,
	plugin,
	type RouteShape,
	useMe,
	usePageSlot,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { useSyncExternalStore } from "react";
import { type HcNext, type HcRoles, SpaceId } from "./own.ts";
import { hcRolesPlugin } from "./plugin.ts";

/** The page of the role models. */
export const RolesApp = hcRolesPlugin.app("roles");

/**
 * What the list reads and what the chosen space does, what the parts in the rail of `tenant.hc-window` do, and the
 * preview of a space.
 */
export const READ = {
	spaces: ["board", "told"],
	chosen: ["told", "sets", "runs", "favorites"],
	board: ["board"],
	set: ["told", "sets", "favorites"],
	start: ["runs"],
	next: ["next"],
} as const;

/** The object as the list holds it, as the set of a space does, and as its start does. */
export type HeldSpaces = Held<typeof HcRoles, typeof READ.spaces>;
export type HeldSet = Held<typeof HcRoles, typeof READ.set>;
export type HeldStart = Held<typeof HcRoles, typeof READ.start>;

/** What a start in a space would do, as a page holds it. */
export type HeldNext = Held<typeof HcNext, typeof READ.next>;

/** Whether "Set" opened the panel "Role models" of the rail, for this person on this device; `null`: never pressed. */
const PanelOpen = plugin(hcRolesPlugin.name).pageSlot<boolean | null>("rail-panel-open", {
	initial: null,
	stored: { version: 1, schema: nullable(bool()) },
});

/** A window of this height has room for the panel below the spaces, as in Herdr. */
const HIGH = "(height >= 56rem)";

/** Whether the panel is open, and a setter for it. Until the first press on "Set", a high window opens it. */
export function usePanelOpen(): readonly [boolean, (open: boolean) => void] {
	const [chosen, choose] = usePageSlot(PanelOpen);
	const isHigh = useSyncExternalStore(onHeight, () => matchMedia(HIGH).matches);
	return [chosen ?? isHigh, choose];
}

function onHeight(changed: () => void): () => void {
	const list = matchMedia(HIGH);
	list.addEventListener("change", changed);
	return () => list.removeEventListener("change", changed);
}

/** The page's piece of the address: a space, with its machine before it when it is not this one, or none for the list. */
export const rolesRoute: RouteShape<string | undefined> = {
	parse: (parts) => {
		if (parts.length === 0) return { value: undefined, inner: [] };
		const space = parts.join("/");
		return checkValue(SpaceId, space) === undefined ? { value: space, inner: [] } : undefined;
	},
	format: (space) => (space === undefined ? [] : space.split("/")),
};

/** The page's address for a space; none: the list's. */
export const rolesPath = (space?: string) => homePath(rolesRoute.format(space), RolesApp);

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
