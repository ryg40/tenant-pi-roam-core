// The names of what a person or an agent can ask of Jira. The server counts by them, and the page reads them.

import { oneOf, type Static } from "@earendil-works/pi-roam/v1";

/** What can be asked for. Stored: a kind that is here once keeps its name. */
export const Kind = oneOf(
	"board",
	"ticket",
	"search",
	"form",
	"person",
	"projects",
	"make",
	"change",
	"move",
	"comment",
	"link",
);

/** What can be asked for. */
export type Kind = Static<typeof Kind>;

/** The kinds that change something in Jira. */
export type WriteKind = Extract<Kind, "make" | "change" | "move" | "comment" | "link">;

/** What a board can be asked for, beside its writes. */
export const BoardSight = oneOf("board", "person");

/** Whose model reads the answer: nobody's, for a press on a page, or that of an agent. */
export const By = oneOf("page", "agent");

/** Whose model reads the answer. */
export type By = Static<typeof By>;
