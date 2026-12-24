// The page's name and address, its hold of the owners' object, and what it keeps for the person on this device.

import { arr, nullable, type Schema, str } from "@earendil-works/pi-roam/v1";
import {
	type Held,
	type Hold,
	homePath,
	PageConnection,
	plugin,
	type RouteShape,
	useHeld,
	useMe,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { HcWindow } from "./own.ts";
import { hcWindowPlugin } from "./plugin.ts";
import { TEAM_TABS, type TeamTab } from "./team.ts";

/** The window's page. */
export const WindowApp = hcWindowPlugin.app("window");

/** The page's piece of the address: the terminal in use, as hc writes its address, or none. */
export const windowRoute: RouteShape<string | undefined> = {
	parse: (segments) => {
		if (segments.length > 2) return undefined;
		return { value: segments.length === 0 ? undefined : segments.join("/"), inner: [] };
	},
	format: (address) => address?.split("/") ?? [],
};

/** The page's address with the terminal at `address` in use; none: the one used last. */
export const windowPath = (address?: string) => homePath(windowRoute.format(address), WindowApp);

/** The team's page. */
export const TeamApp = hcWindowPlugin.app("team");

/** A tab of the team of a space, by the space's id. */
export type TeamPlace = { readonly space: string; readonly tab: TeamTab };

/** The team page's piece of the address: the space, with its machine before it when it has one, and the tab; or none. */
export const teamRoute: RouteShape<TeamPlace | undefined> = {
	parse: (segments) => {
		if (segments.length === 0) return { value: undefined, inner: [] };
		const tab = TEAM_TABS.find((one) => one === segments.at(-1));
		if (tab === undefined || segments.length === 1) return undefined;
		return { value: { space: segments.slice(0, -1).join("/"), tab }, inner: [] };
	},
	format: (place) => (place === undefined ? [] : [...spaceSegments(place.space), place.tab]),
};

/** The team page's address for a tab of a space. */
export const teamPath = (place: TeamPlace) => homePath(teamRoute.format(place), TeamApp);

/** The id of a space as pieces of an address. Any program can write the id, and an address refuses some names. */
export function spaceSegments(space: string): readonly string[] {
	return space.split("/").map((part) => (part === "" || part === "." || part === ".." ? `~${part}` : part));
}

const slots = plugin(hcWindowPlugin.name);

/** The view that is made large in a tab, a part for each tab (its id): each page has its own. */
export const Zoomed = slots.pageSlot<string | null>("zoomed", {
	initial: null,
	stored: { version: 1, schema: nullable(str()) },
});

/** How many terminals the page remembers as used or as chats. */
export const REMEMBERED = 200;

const Texts: Schema<readonly string[]> = arr(str());

/** The terminals that show as a chat. */
export const Chats = slots.pageSlot<readonly string[]>("chats", {
	initial: [],
	stored: { version: 1, schema: Texts },
});

/** The terminals used last, the newest first: where a space, a tab, a stack and the page open again. */
export const Recent = slots.pageSlot<readonly string[]>("recent", {
	initial: [],
	stored: { version: 1, schema: Texts },
});

/** The spaces in the rail whose fold is not the first one: open for a space, closed for the terminals in no space. */
export const Folds = slots.pageSlot<readonly string[]>("folds", {
	initial: [],
	stored: { version: 1, schema: Texts },
});

/** Whether the person hid the rail on a wide page. */
export const RailHidden = slots.pageSlot<"shown" | "hidden">("rail", { initial: "shown" });

/**
 * Why no terminal has the keyboard, for a window that Pi Roam mounts anew because a plugin changed: the text that the
 * person types on must reach no terminal. `released`: none has it; a return from another page ends that. `dialog`: a
 * dialog of a menu was asked for, did not close by itself, and no terminal got the keyboard since. `no`: one has it.
 */
export const KeyboardHeld = slots.pageSlot<"no" | "released" | "dialog">("keyboard-held", { initial: "no" });

/** What did not happen that the person asked for, until the next time that they ask for something. */
export const NotDone = slots.pageSlot<string | null>("not-done", { initial: null });

/** Whether the person is an owner. The server decides who may read; this only keeps others from a refused request. */
export function useOwner(): boolean {
	const me = useMe();
	return me?.kind === "person" && me.owner;
}

const OVERVIEW = ["overview"] as const;

/** The owners' object as a page holds it. */
export type HeldWindow = Held<typeof HcWindow, typeof OVERVIEW>;

/** The spaces and terminals for an owner; loading for anyone else. */
export function useWindow(): Hold<typeof HcWindow, typeof OVERVIEW> {
	return useHeld(HcWindow, useOwner() ? {} : undefined, OVERVIEW);
}

/** Whether the page has its connection to Pi: without it, what the page holds is old. */
export function useOnline(): boolean {
	return useRegistry(PageConnection) === "connected";
}
