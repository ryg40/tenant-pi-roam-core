// The place in the panel of a ticket of the plugin `tenant.jira-board` that this plugin fills, as `contract.web.ts` of that
// plugin has it. A change there needs the same change here.

import type { Context } from "@earendil-works/pi-roam/v1";
import { plugin } from "@earendil-works/pi-roam/v1/web";

/** What the place says of the ticket that is open. */
export type TicketPlaceProps = {
	readonly site: string;
	readonly ticketKey: string;
	readonly status: string;
	readonly isDone: boolean;
	readonly readAgain: (ctx: Context) => Promise<void>;
};

/** The place, below the status of the ticket. */
export const TicketPlace = plugin("tenant.jira-board").component<TicketPlaceProps>("ticket-place");
