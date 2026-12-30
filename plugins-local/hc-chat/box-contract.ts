// What another plugin takes to put a text into the message box of a chat, by its own copy of this contract
// (docs/for-plugins.md, "Put a text into a box"). It draws its button itself.

import { plugin } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import { hcChatPlugin } from "./plugin.ts";

/** What came of a text: whether it stands in the box now, and that in the person's language, with the name of the chat. */
export type PutSaid = { readonly isIn: boolean; readonly words: string };

export type BoxOfChat = {
	/** The name of the chat that the text goes to; `undefined`: no chat was on this page yet. */
	readonly chat: string | undefined;
	/** Puts `text` below what stands in the box. `onSaid` can come some seconds later: a chat that is gone is asked for. */
	readonly put: (text: string, onSaid: (said: PutSaid) => void) => void;
};

/**
 * Draws `children` with the box; with `undefined` for a person who is not an owner. `address`: only the box of the chat
 * of this agent. Without it, that of the chat that the owner sees; when none shows, of the one used last.
 */
export const ToBox = plugin(hcChatPlugin.name).component<{
	readonly address?: string;
	readonly children: (box: BoxOfChat | undefined) => ReactNode;
}>("to-box");
