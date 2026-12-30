// The page's holds, the page's address, and what the page keeps of the person's choices.

import type { Context } from "@earendil-works/pi-roam/v1";
import {
	type Held,
	type Hold,
	homePath,
	PageConnection,
	plugin,
	type RouteShape,
	useAction,
	useHeld,
	useMe,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef } from "react";
import { Boards, type CardPart, JiraSettings, OneBoard, OneTicket, type ProjectRef, ProjectSettings } from "./own.ts";
import { Chat, ChatSettings } from "./own-chat.ts";
import { Rewrite } from "./own-rewrite.ts";
import { jiraBoardPlugin } from "./plugin.ts";
import { Savings } from "./savings-own.ts";

/** The page. */
export const JiraBoardApp = jiraBoardPlugin.app("board");

/** What the page shows: its settings, the savings report, or a board (`null`: the first one) and the ticket that is open beside it. */
export type Shown =
	| { readonly kind: "settings" }
	| { readonly kind: "savings" }
	| { readonly kind: "board"; readonly board: string | null; readonly ticket: string | null };

const SETTINGS = "settings";
const SAVINGS = "savings";

/** The page's piece of the address: `settings`, `savings`, or `[<board>[/<ticket>]]`. */
export const shownRoute: RouteShape<Shown> = {
	parse: ([board, ticket, ...rest]) => {
		if (board === SETTINGS && ticket === undefined) return { value: { kind: "settings" }, inner: [] };
		if (board === SAVINGS && ticket === undefined) return { value: { kind: "savings" }, inner: [] };
		// Anyone can write an address.
		if (rest.length > 0 || (board !== undefined && !/^[0-9]+$/.test(board))) return undefined;
		if (ticket !== undefined && !/^[A-Z][A-Z0-9_]*-[0-9]+$/.test(ticket)) return undefined;
		return { value: { kind: "board", board: board ?? null, ticket: ticket ?? null }, inner: [] };
	},
	format: (shown) => {
		if (shown.kind === "settings") return [SETTINGS];
		if (shown.kind === "savings") return [SAVINGS];
		const { board, ticket } = shown;
		return board === null ? [] : [board, ...(ticket === null ? [] : [ticket])];
	},
};

/** The address of `shown`. */
export const pathTo = (shown: Shown) => homePath(shownRoute.format(shown), JiraBoardApp);

/** The page's slots are made from here. */
export const slots = plugin(jiraBoardPlugin.name);

const BOARDS = ["setup", "list"] as const;
const NOW = ["now"] as const;
const SAVINGS_PARTS = ["months", "began", "compare"] as const;
const CHAT_PARTS = ["model", "last"] as const;
const MODEL_ONLY = ["model"] as const;
const SETTINGS_PARTS = ["key", "projects", "templates"] as const;

/** The setup and the boards as a component holds them. */
export type HeldBoards = Held<typeof Boards, typeof BOARDS>;

/** One board as a component holds it. */
export type HeldBoard = Held<typeof OneBoard, typeof NOW>;

/** One ticket as a component holds it. */
export type HeldTicket = Held<typeof OneTicket, typeof NOW>;

/** The settings as a component holds them. */
export type HeldSettings = Held<typeof JiraSettings, typeof SETTINGS_PARTS>;

/** The settings of one project as a component holds them. */
export type HeldProject = Held<typeof ProjectSettings, typeof NOW>;

/** The counts of the savings report as a component holds them. */
export type HeldSavings = Held<typeof Savings, typeof SAVINGS_PARTS>;

/** The chat of a board as a component holds it. */
export type HeldChat = Held<typeof Chat, typeof CHAT_PARTS>;

/** The prompt "Rewrite" as a component holds it. */
export type HeldRewrite = Held<typeof Rewrite, typeof MODEL_ONLY>;

/** The model of the chat as a component holds it. */
export type HeldChatSettings = Held<typeof ChatSettings, typeof MODEL_ONLY>;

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

/** The projects to tick and the texts of new tickets. */
export function useJiraSettings(): Hold<typeof JiraSettings, typeof SETTINGS_PARTS> {
	return useHeld(JiraSettings, {}, SETTINGS_PARTS);
}

/** The settings of one ticked project. */
export function useProjectSettings({ site, id }: ProjectRef): Hold<typeof ProjectSettings, typeof NOW> {
	return useHeld(ProjectSettings, { site, project: id }, NOW);
}

/** The chat under a board. */
export function useChat(board: string): Hold<typeof Chat, typeof CHAT_PARTS> {
	return useHeld(Chat, { board }, CHAT_PARTS);
}

/** The prompt "Rewrite" for a ticket. */
export function useRewrite(board: string, key: string): Hold<typeof Rewrite, typeof MODEL_ONLY> {
	return useHeld(Rewrite, { board, key }, MODEL_ONLY);
}

/** The model of the chat. */
export function useChatSettings(): Hold<typeof ChatSettings, typeof MODEL_ONLY> {
	return useHeld(ChatSettings, {}, MODEL_ONLY);
}

/** The counts of the savings report, and what it compares with. */
export function useSavings(): Hold<typeof Savings, typeof SAVINGS_PARTS> {
	return useHeld(Savings, {}, SAVINGS_PARTS);
}

/**
 * Tells with `tell` that the person sees `what`, which they opened (`null`: they left it): one time, whatever is read
 * after that. The answer is for a press on "Read again": it reads with `again`, which says whether it got an answer, and a
 * newer answer is told once more.
 * `readAt`: when the one that shows came; `null`: none shows, or it is an old one. It has to stand where no change of the
 * settings file takes it off the page, else what comes back counts as opened again.
 */
export function useSeen(
	what: string | null,
	readAt: number | null,
	tell: (ctx: Context) => Promise<unknown>,
	again?: (ctx: Context) => Promise<boolean>,
): (ctx: Context) => Promise<void> {
	const { overlap } = useAction();
	/** What they opened last. Only an answer after `until` is told. */
	const told = useRef<{ readonly what: string | null; readonly until: number }>({ what: null, until: -1 });
	useEffect(() => {
		// Also when no answer about it ever comes: then the way back to the one before opens that one again.
		if (told.current.what !== what) told.current = { what, until: -1 };
		if (what === null || readAt === null || readAt <= told.current.until) return;
		told.current = { what, until: Number.POSITIVE_INFINITY };
		void overlap(tell);
	});
	return async (ctx) => {
		const before = told.current;
		const pressed = { ...before, until: readAt ?? -1 };
		told.current = pressed;
		let isRead = false;
		try {
			isRead = (await again?.(ctx)) ?? false;
		} finally {
			// The press got nothing, so what a later read by itself brings is no answer to it.
			if (!isRead && told.current === pressed) told.current = before;
		}
	};
}

type Hides = { readonly card: readonly CardPart[]; readonly ticket: readonly CardPart[] };

const NOTHING_HIDDEN: Hides = { card: [], ticket: [] };

/** What the settings of its project switch off on the cards and in the ticket of the board `held`. */
export function hidesOf(held: HeldBoard): Hides {
	const { now } = held.data;
	return now.kind === "board" ? now.hides : NOTHING_HIDDEN;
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
