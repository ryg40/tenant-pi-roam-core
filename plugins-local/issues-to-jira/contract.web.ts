// The ticket card as a component that other plugins place: `plugin("tenant.issues-to-jira").component("ticket-card")`
// with the same props gives it, and `useComponent` says `undefined` while this plugin is not there. A copy of this file
// and of `contract.ts` works in any plugin. They have no version, so each later field in them is optional.

import { plugin } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import type { Ticket } from "./contract.ts";

/** What the card takes. */
export type TicketCardProps = {
	readonly ticket: Ticket;
	/** Set while a person edits: the parts without a value show as missing, and each part can be pressed. */
	readonly editing?: TicketEditing;
};

/** The editing of a card, which its owner does: the card only says what was pressed and places the editor. */
export type TicketEditing = {
	/** The part in the editor (`"summary"` for the summary), and the editor. */
	readonly open: { readonly part: string; readonly editor: ReactNode } | null;
	readonly onOpen: (part: string) => void;
	/** What is wrong with a part, by its id. */
	readonly problems: ReadonlyMap<string, string>;
};

/** The card. */
export const TicketCard = plugin("tenant.issues-to-jira").component<TicketCardProps>("ticket-card");
