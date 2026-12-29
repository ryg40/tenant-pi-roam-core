// The page's holds, the page's address, and what the page keeps of the person's choices.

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
import { Boards, OneBoard, OneTicket } from "./own.ts";
import { jiraBoardPlugin } from "./plugin.ts";

/** The page. */
export const JiraBoardApp = jiraBoardPlugin.app("board");

/** What the page shows: a board (`null`: the first one) and the ticket that is open beside it. */
export type Shown = { readonly board: string | null; readonly ticket: string | null };

/** The page's piece of the address: `[<board>[/<ticket>]]`. */
export const shownRoute: RouteShape<Shown> = {
	parse: ([board, ticket, ...rest]) => {
		// Anyone can write an address.
		if (rest.length > 0 || (board !== undefined && !/^[0-9]+$/.test(board))) return undefined;
		if (ticket !== undefined && !/^[A-Z][A-Z0-9_]*-[0-9]+$/.test(ticket)) return undefined;
		return { value: { board: board ?? null, ticket: ticket ?? null }, inner: [] };
	},
	format: ({ board, ticket }) => (board === null ? [] : [board, ...(ticket === null ? [] : [ticket])]),
};

/** The address of `shown`. */
export const pathTo = (shown: Shown) => homePath(shownRoute.format(shown), JiraBoardApp);

/** The page's slots are made from here. */
export const slots = plugin(jiraBoardPlugin.name);

const BOARDS = ["setup", "list"] as const;
const NOW = ["now"] as const;

/** One board as a component holds it. */
export type HeldBoard = Held<typeof OneBoard, typeof NOW>;

/** One ticket as a component holds it. */
export type HeldTicket = Held<typeof OneTicket, typeof NOW>;

/** Whether the person is an owner. The server decides who may read; this only keeps others from a refused request. */
export function useOwner(): boolean {
	const me = useMe();
	return me?.kind === "person" && me.owner;
}

/** The setup and the boards for an owner; loading for anyone else. */
export function useBoards(): Hold<typeof Boards, typeof BOARDS> {
	return useHeld(Boards, useOwner() ? {} : undefined, BOARDS);
}

/** One board; loading while there is no id. */
export function useBoard(board: string | null): Hold<typeof OneBoard, typeof NOW> {
	return useHeld(OneBoard, board === null ? undefined : { board }, NOW);
}

/** The details of one ticket; loading while there is no key. */
export function useTicket(board: string, key: string | null): Hold<typeof OneTicket, typeof NOW> {
	return useHeld(OneTicket, key === null ? undefined : { board, key }, NOW);
}

/** Whether the page has its connection to Pi: without it, what the page holds is old. */
export function useOnline(): boolean {
	return useRegistry(PageConnection) === "connected";
}

/**
 * Whether the person is at the page around `part`. In the window of `tenant.hc-window` the page can be folded, or stand
 * beside a terminal in which they type: that window marks it while it shows and is what the person used last.
 */
export function isInUse(part: Element | null): boolean {
	const panel = part?.closest("[data-hc-beside]");
	return part !== null && (panel == null || panel.hasAttribute("data-hc-beside-used"));
}
