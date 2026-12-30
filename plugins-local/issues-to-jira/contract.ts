// The data of the ticket card: what another plugin gives to show a ticket as this one does. It needs no import from
// here: a plugin knows a contract by its shape, so a copy of this file is enough (README, "The card for other plugins").

import { arr, nullable, obj, oneOf, type Static, str } from "@earendil-works/pi-roam/v1";

/** What a part of a ticket is, which decides how the card draws it. */
export const PartKind = oneOf("priority", "person", "points", "labels", "date", "parent", "text", "other");

/** What a part of a ticket is. */
export type PartKind = Static<typeof PartKind>;

/** One part below the summary. Without a value the card leaves it out, except while a person edits it. */
export const TicketPart = obj({
	/** Unique in the ticket. */
	id: str(),
	kind: PartKind,
	label: str(),
	/** A `date` is `2027-01-04`, a `text` is Markdown; labels are one value each. */
	values: arr(str()),
});

/** One part below the summary. */
export type TicketPart = Static<typeof TicketPart>;

/** A ticket, or the draft of one. A text that is not known is `""`. */
export const Ticket = obj({
	/** `null`: a draft. */
	key: nullable(str()),
	/** The page of the ticket. The card links it only when it is `http` or `https`. */
	url: nullable(str()),
	type: str(),
	summary: str(),
	status: str(),
	parts: arr(TicketPart),
});

/** A ticket, or the draft of one. */
export type Ticket = Static<typeof Ticket>;
