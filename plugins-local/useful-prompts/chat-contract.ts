// The way of a text into the message box of a chat. The declaration is that of `tenant.hc-chat` (`box-contract.ts`), written down
// again: a plugin cannot import from another one. Without that plugin there is no component.

import { plugin } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";

/** What came of a text: whether it stands in the box now, and that in the person's language, with the name of the chat. */
export type PutSaid = { readonly isIn: boolean; readonly words: string };

export type BoxOfChat = {
	/** The name of the chat that the text goes to; `undefined`: no chat was on this page yet. */
	readonly chat: string | undefined;
	/** Puts `text` below what stands in the box, and sends nothing. `onSaid` can come some seconds later. */
	readonly put: (text: string, onSaid: (said: PutSaid) => void) => void;
};

/** Draws `children` with the box; with `undefined` for a person who is not an owner. */
export const ToBox = plugin("tenant.hc-chat").component<{
	readonly children: (box: BoxOfChat | undefined) => ReactNode;
}>("to-box");
