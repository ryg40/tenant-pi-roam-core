// The page's hold of the role models, its name and address, and the address of a terminal's own page.

import { checkValue } from "@earendil-works/pi-roam/v1";
import {
	Apps,
	type Held,
	homePath,
	PageConnection,
	plugin,
	type RouteShape,
	useMe,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { type HcRoles, SpaceId } from "./own.ts";
import { hcRolesPlugin } from "./plugin.ts";

/** The page of the role models. */
export const RolesApp = hcRolesPlugin.app("roles");

/** What the list reads, and what the chosen space does. */
export const READ = { spaces: ["board", "told"], chosen: ["told", "sets", "runs", "favorites"] } as const;

/** The object as the list holds it, and as the chosen space does. */
export type HeldSpaces = Held<typeof HcRoles, typeof READ.spaces>;
export type HeldModels = Held<typeof HcRoles, typeof READ.chosen>;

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
