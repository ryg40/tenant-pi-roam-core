// The way of a text to a coordinator, as one message. The declaration is that of `tenant.hc-chat`, written down again: a
// plugin cannot import from another one. Without that plugin there is no component.

import { plugin } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";

/** A coordinator that runs now. */
export type Coordinator = {
	readonly address: string;
	readonly name: string;
	readonly space: string;
	/** Why it takes no message now, in the person's language; `undefined`: it takes one. */
	readonly shut: string | undefined;
};
/** What came of a message. `unknown`: it can have arrived, so nobody sends it again without looking. */
export type SentSaid = { readonly kind: "sent" | "refused" | "unknown"; readonly words: string };
export type ToCoordinators = {
	readonly all: readonly Coordinator[];
	/** Where a text goes when the person chose none: the chat that shows on this page, else the one used last, else the only one. */
	readonly usual: string | undefined;
	/** Sends `text` as one message of the person, exactly as it is. Only a press calls it. `onSaid` comes one time. */
	readonly send: (address: string, text: string, onSaid: (said: SentSaid) => void) => void;
};
export const ToCoordinator = plugin("tenant.hc-chat").component<{
	readonly children: (to: ToCoordinators | undefined) => ReactNode;
}>("to-coordinator");
