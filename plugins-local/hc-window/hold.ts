// The page's name and address, its hold of the owners' object, and what it keeps for the person on this device.

import { arr, nullable, num, oneOf, type Schema, str } from "@earendil-works/pi-roam/v1";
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
import { besideOf, besideStart } from "./beside.ts";
import { FIRST_BLOCKS } from "./first-look.ts";
import { HcWindow, HcWindowGit, type SpaceGit } from "./own.ts";
import { hcWindowPlugin } from "./plugin.ts";
import { TEAM_TABS, type TeamTab } from "./team.ts";

/** The window's page. */
export const WindowApp = hcWindowPlugin.app("window");

/**
 * The page's piece of the address: the terminal in use, as hc writes its address, or none. What follows it is the page
 * beside the coordinator (`beside.ts`), and each step of the window hands that on.
 */
export const windowRoute: RouteShape<string | undefined> = {
	parse: (segments) => {
		const at = besideStart(segments);
		const terminal = at < 0 ? segments : segments.slice(0, at);
		const inner = segments.slice(terminal.length);
		if (terminal.length > 2 || (at >= 0 && besideOf(inner) === undefined)) return undefined;
		return { value: terminal.length === 0 ? undefined : terminal.join("/"), inner };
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
		return { value: { space: spaceIn(segments.slice(0, -1)), tab }, inner: [] };
	},
	format: (place) => (place === undefined ? [] : [...spaceSegments(place.space), place.tab]),
};

/** The team page's address for a tab of a space. */
export const teamPath = (place: TeamPlace) => homePath(teamRoute.format(place), TeamApp);

/**
 * The id of a space as pieces of an address that only this plugin reads: the team's and those of Coding. Any program can
 * write the id: an address refuses the names "", "." and "..", and a name with `~` could be a word of the address, such as
 * `~half`.
 */
export function spaceSegments(space: string): readonly string[] {
	return space.split("/").map((part) => (/^(~|\.{0,2}$)/.test(part) ? `~${part}` : part));
}

/** The id that `spaceSegments` wrote. */
function spaceIn(segments: readonly string[]): string {
	return segments.map((part) => (part.startsWith("~") ? part.slice(1) : part)).join("/");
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

/** The terminals that the person switched to the chat. */
export const Chats = slots.pageSlot<readonly string[]>("chats", {
	initial: [],
	stored: { version: 1, schema: Texts },
});

/** The terminals that the person switched to the terminal. */
export const NoChats = slots.pageSlot<readonly string[]>("no-chats", {
	initial: [],
	stored: { version: 1, schema: Texts },
});

/** The coordinators that opened as a chat by themselves. Not stored: a write could undo a choice made in another tab. */
export const StartedChats = slots.pageSlot<readonly string[]>("started-chats", { initial: [] });

/** The terminals used last, the newest first: where a space, a tab, a stack and the page open again. */
export const Recent = slots.pageSlot<readonly string[]>("recent", {
	initial: [],
	stored: { version: 1, schema: Texts },
});

/** The spaces in the rail whose terminals show below them, by id. */
export const OpenSpaces = slots.pageSlot<readonly string[]>("open-spaces", {
	initial: [],
	stored: { version: 1, schema: Texts },
});

/** The machines in the rail whose spaces do not show, by name; `""` is this computer. */
export const FoldedMachines = slots.pageSlot<readonly string[]>("folded-machines", {
	initial: [],
	stored: { version: 1, schema: Texts },
});

/** The blocks of the rail that a switch shows and hides. */
export const RAIL_BLOCKS = ["prompts", "quota", "hosts", "agents"] as const;

/** One of these blocks. */
export type RailBlock = (typeof RAIL_BLOCKS)[number];

/** The blocks that show. */
export const ShownBlocks = slots.pageSlot<readonly RailBlock[]>("rail-blocks", {
	initial: FIRST_BLOCKS,
	stored: { version: 1, schema: arr(oneOf(...RAIL_BLOCKS)) },
});

/** The width of an artifact beside the coordinator in px, as the person set it; `null`: two thirds. */
export const ArtifactWidth = slots.pageSlot<number | null>("artifact-width", {
	initial: null,
	stored: { version: 1, schema: nullable(num()) },
});

/** The width of the panel beside the terminals in px, as the person set it; `null`: half. */
export const BesideWidth = slots.pageSlot<number | null>("beside-width", {
	initial: null,
	stored: { version: 1, schema: nullable(num()) },
});

/** The width of a page from the right rail in px, as the person set it; `null`: half of the screen. */
export const HalfWidth = slots.pageSlot<number | null>("half-width", {
	initial: null,
	stored: { version: 1, schema: nullable(num()) },
});

/** The width of a page beside a chat in Coding in px, as the person set it; `null`: half of the screen. */
export const CodingHalfWidth = slots.pageSlot<number | null>("coding-half-width", {
	initial: null,
	stored: { version: 1, schema: nullable(num()) },
});

/** The width of the left rail in px, as the person set it; `null`: the first one (`panel-width.ts`). */
export const RailWidth = slots.pageSlot<number | null>("rail-width", {
	initial: null,
	stored: { version: 1, schema: nullable(num()) },
});

/** The width of the right rail in px, as the person set it; `null`: the first one (`panel-width.ts`). */
export const RightRailWidth = slots.pageSlot<number | null>("right-rail-width", {
	initial: null,
	stored: { version: 1, schema: nullable(num()) },
});

/**
 * The id of the app whose page shows in the panel beside the terminals; `null`: none shows. The address names the page
 * also while the panel is away, so the plugins of these pages read this for the mark of their link: change them together.
 */
export const BesideShown = slots.pageSlot<string | null>("beside-shown", { initial: null });

/** Whether the person hid the rail on a wide page. */
export const RailHidden = slots.pageSlot<"shown" | "hidden">("rail", {
	initial: "shown",
	stored: { version: 1, schema: oneOf("shown", "hidden") },
});

/** Whether the person folded the right rail, on a page with room for it. */
export const RightRailHidden = slots.pageSlot<"shown" | "hidden">("right-rail", {
	initial: "shown",
	stored: { version: 1, schema: oneOf("shown", "hidden") },
});

/** The sections of the right rail that the person folded: "team", "roam", "servr", "other". */
export const RightRailFolds = slots.pageSlot<readonly string[]>("right-rail-folds", {
	initial: [],
	stored: { version: 1, schema: Texts },
});

/** Whether the right rail is there, with the list of all pages. `tenant.bar` reads it: change them together. */
export const PagesInRail = slots.pageSlot<boolean>("pages-in-rail", { initial: false });

/** The number of new things on a page, by the id of the page. `label`: the number in words, for a screen reader. */
export type PageCount = { readonly count: number; readonly label: string };

/**
 * Live item counts for pages in the right rail, keyed by page app id (`data-hc-page`). Other plugins declare this slot
 * under `tenant.hc-window` and update only their own key.
 */
export const PageCounts = slots.pageSlot<Readonly<Record<string, PageCount>>>("page-counts", { initial: {} });

/**
 * The pages that have nothing to show here, by the id of the app: the window leaves them out of its lists. Other plugins
 * declare this slot under `tenant.hc-window` and change only their own keys.
 */
export const PagesWithoutEntry = slots.pageSlot<Readonly<Record<string, true>>>("pages-without-entry", { initial: {} });

/**
 * Why no terminal has the keyboard, for a window that Pi Roam mounts anew because a plugin changed: the text that the
 * person types on must reach no terminal. `released`: none has it, or something outside of the terminals, also a
 * dialog or a menu, had the focus last; a return from another page ends that. `dialog`: a dialog of a menu was asked for, did not close by itself, and no
 * terminal got the keyboard since. `no`: one has it.
 */
export const KeyboardHeld = slots.pageSlot<"no" | "released" | "dialog">("keyboard-held", { initial: "no" });

/** What did not happen that the person asked for, until the next time that they ask for something. */
export const NotDone = slots.pageSlot<string | null>("not-done", { initial: null });

/** Whether the person is an owner. The server decides who may read; this only keeps others from a refused request. */
export function useOwner(): boolean {
	const me = useMe();
	return me?.kind === "person" && me.owner;
}

/** Whether `Me` has answered and says the caller is not an owner. */
export function isKnownNonOwner(me: ReturnType<typeof useMe>): boolean {
	return me !== undefined && (me.kind !== "person" || !me.owner);
}

const OVERVIEW = ["overview"] as const;

/** The owners' object as a page holds it. */
export type HeldWindow = Held<typeof HcWindow, typeof OVERVIEW>;

/**
 * The spaces and terminals: held in Wave 1 without waiting for `Me` because the server checks `admitOwner` anyway.
 * Drops the hold if `Me` answers that the caller is not an owner.
 */
export function useWindow(): Hold<typeof HcWindow, typeof OVERVIEW> {
	const me = useMe();
	return useHeld(HcWindow, isKnownNonOwner(me) ? undefined : {}, OVERVIEW);
}

const GIT = ["git"] as const;

const NO_GIT: readonly SpaceGit[] = [];

/** The Git facts of the spaces, read while `enabled` and for an owner; none while deferred or unknown. */
export function useSpaceGit(enabled = true): readonly SpaceGit[] {
	const me = useMe();
	const hold = useHeld(HcWindowGit, enabled && !isKnownNonOwner(me) ? {} : undefined, GIT);
	return hold.kind === "ready" ? hold.held.data.git : NO_GIT;
}

/** Whether the page has its connection to Pi: without it, what the page holds is old. */
export function useOnline(): boolean {
	return useRegistry(PageConnection) === "connected";
}
