// The place in the panel of a ticket that another plugin can fill: it contributes a component with this name. Without
// one the panel has nothing there. The props have no version, so each later one is optional.

import type { Context } from "@earendil-works/pi-roam/v1";
import { plugin } from "@earendil-works/pi-roam/v1/web";
import { jiraBoardPlugin } from "./plugin.ts";

/** What the place says of the ticket that is open. */
export type TicketPlaceProps = {
	/** The address of the Jira that the ticket was read from, `""` in the demo: each write names it. */
	readonly site: string;
	readonly ticketKey: string;
	/** The name of its status, and whether that is one for finished work. */
	readonly status: string;
	readonly isDone: boolean;
	/** Reads the ticket and the board again, after a press that changed the ticket. */
	readonly readAgain: (ctx: Context) => Promise<void>;
};

/** The place, below the status of the ticket. */
export const TicketPlace = plugin(jiraBoardPlugin.name).component<TicketPlaceProps>("ticket-place");
