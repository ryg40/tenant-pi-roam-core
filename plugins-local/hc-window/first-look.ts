// What the window shows and does for a person who has changed nothing yet,
// in the core edition (docs/branches.md, "Editions").

import type { RailBlock } from "./hold.ts";

/**
 * Whether an owner's first page is the window. "Start app", "Coding" on Home and "Continue" lead there.
 * Opening it starts hc and gives the owner a first terminal when hc never had one.
 */
export const IS_FIRST_PAGE: boolean = true;

/** Only Pi can resume a chat in this edition, and only its chat can be read. */
export const RESUME_PROGRAMS: ReadonlyMap<string, string> = new Map([["pi", "pi"]]);

/** The name at the head of the left rail. */
export const RAIL_NAME = "hc";

/** The blocks of the left rail that show at first: all, also the agents, because fewer plugins have a block here. */
export const FIRST_BLOCKS: readonly RailBlock[] = ["prompts", "quota", "hosts", "agents"];

/** The section of the right rail that has the page of the chats: one of the two lists names it. */
export const CHAT_PAGE = { roam: ["tenant.hc-chat.chat"], servr: [] } as const;
