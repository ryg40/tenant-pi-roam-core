// What the page and the server say to each other about the prompt "Rewrite". The new text goes to Jira as an `Edit` of
// the board, and the questions as a comment: no call here writes to Jira.

import { arr, int, lit, method, obj, Server, type Static, str, union } from "@earendil-works/pi-roam/v1";
import { Block, Key, NumberId, Site } from "./own.ts";
import { ChatModel } from "./own-chat.ts";
import { PromptWhy } from "./own-prompts.ts";
import { jiraBoardPlugin } from "./plugin.ts";

/** A new title and text for a ticket, with what the ticket leaves open. Keys and emails have a name in their place. */
export const Draft = obj({
	/** What Jira has. `mark`: for the `Edit`. */
	was: obj({ title: str(), text: str(), mark: str() }),
	now: obj({ title: str(), text: str() }),
	/** The blocks that stay in Jira below the new text. */
	stays: arr(Block),
	/** How many keys and emails have a name in their place. */
	hidden: int(),
	/** What the ticket does not say, as questions. */
	missing: arr(str()),
	/** What the model left out of the old text, and why. */
	leftOut: arr(obj({ words: str(), why: str() })),
	/** One sentence of the model about what it changed. */
	note: str(),
});

/** A new title and text for a ticket. */
export type Draft = Static<typeof Draft>;

/** What became of a rewrite. */
export const Rewritten = union([
	obj({ kind: lit("draft"), draft: Draft }),
	/** There is nothing that a new text could take the place of. */
	obj({ kind: lit("empty") }),
	/** Jira has the ticket under the key `key` by now. */
	obj({ kind: lit("moved"), key: Key }),
	/** The text is too long for the model. */
	obj({ kind: lit("long") }),
	obj({ kind: lit("failed"), why: PromptWhy }),
]);

/** What became of a rewrite. */
export type Rewritten = Static<typeof Rewritten>;

/** The prompt "Rewrite" for one ticket, for owners only. */
export const Rewrite = jiraBoardPlugin.remote("rewrite", {
	version: 1,
	params: { board: NumberId, key: Key },
	hostAddress: () => Server(),
	admission: obj({}),
	/** The model that writes. */
	state: { model: ChatModel },
	methods: {
		/** Reads the ticket and writes it anew. It ends with the call. `site`: the one of the board that the page shows. */
		write: method(obj({ site: Site }), Rewritten),
	},
});
