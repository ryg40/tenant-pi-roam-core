// The desk of one board, as the other objects of this server ask it: the page's board, a ticket, the form and the chat.

import { arr, bool, int, lit, map, method, obj, opt, str, union } from "@earendil-works/pi-roam/v1";
import { BoardSight, By } from "./kinds.ts";
import {
	Audience,
	BoardHome,
	BoardNow,
	Details,
	Edit,
	Fresh,
	Key,
	Move,
	Outcome,
	Person,
	Site,
	Trouble,
} from "./own.ts";
import { jiraBoardPlugin } from "./plugin.ts";

/** The details of a ticket, or why there are none. */
export const DetailsRead = union([
	/** `place` and `home`: the Jira that they were read from, for its rows in the table, and the project of the board. */
	obj({ kind: lit("details"), place: str(), home: BoardHome, details: Details }),
	obj({ kind: lit("failed"), trouble: Trouble }),
]);

/** The desk of one board. Chord ends it with its last page, so nothing is read for a board that nobody looks at. */
export const Reader = jiraBoardPlugin.local("reader", {
	version: 1,
	params: { board: str() },
	members: {
		now: BoardNow,
		/** When a ticket that is no card of the board was written here last, by its key: its details have no other sign. */
		outside: map(int()),
		/** Another text after each change of the ticks and the choices: the details of a ticket hang on them. */
		choices: str(),
		again: method(undefined, bool()),
		move: method(obj({ site: Site, move: Move }), Outcome),
		edit: method(obj({ site: Site, key: Key, edit: Edit }), Outcome),
		comment: method(obj({ site: Site, key: Key, text: str(), audience: opt(Audience) }), Outcome),
		/** Whether a write to the ticket is on its way to Jira. */
		isWriting: method(Key, bool()),
		/** Says that something else than this desk wrote to the ticket: its details are read again. */
		wrote: method(Key),
		create: method(Fresh, Outcome),
		people: method(str(), arr(Person)),
		details: method(Key, DetailsRead),
		/** Counts what somebody has seen of this board, or a ticket (`id`: its key). */
		seen: method(obj({ kind: union([BoardSight, lit("form"), lit("ticket")]), id: str(), by: By })),
	},
});
