// What the window shows and does for a person who has changed nothing yet,
// in the core edition (docs/branches.md, "Editions").

import type { RailBlock } from "./hold.ts";

/**
 * Whether the window is an owner's first page: "Start app" names it, its link leads to Home while it shows, and who opens
 * it starts hc, and gets a first terminal when hc never had one.
 */
export const IS_FIRST_PAGE: boolean = true;

/** The name at the head of the left rail. */
export const RAIL_NAME = "hc";

/** The blocks of the left rail that show at first: all, also the agents, because fewer plugins have a block here. */
export const FIRST_BLOCKS: readonly RailBlock[] = ["prompts", "quota", "hosts", "agents"];

/** The section of the right rail that has the page of the chats: one of the two lists names it. */
export const CHAT_PAGE = { roam: ["tenant.hc-chat.chat"], servr: [] } as const;
