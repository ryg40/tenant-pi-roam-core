// What the page and the server say to each other about the first prompt for the agent of a teammate. Only `put` writes to
// Jira, and it takes the text that the server has checked, never one of the page.

import {
	arr,
	bool,
	int,
	lit,
	method,
	nullable,
	obj,
	oneOf,
	opt,
	Server,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { Location, ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { Key, NumberId, Site, Trouble } from "./own.ts";
import { CommentState, PromptWhy } from "./own-prompts.ts";
import { jiraBoardPlugin } from "./plugin.ts";

/** Where the search looks: documents of the repository, notes of agents, and what was said in sessions. */
export const Kind = oneOf("document", "note", "said");

/** Where the search looks. */
export type Kind = Static<typeof Kind>;

/** One thing that the prompt says, with the words that prove it. */
export const Fact = obj({
	/** The passage that it comes from. */
	id: str(),
	say: str(),
	quote: str(),
	/** How to find out whether it is still true; `""` for a fact of a document. */
	check: str(),
	kind: Kind,
	/** The path of a document, the name of a note, `""` for a session. */
	path: str(),
	heading: str(),
	date: str(),
	/** Whether a teammate has the document with the same words. Then its place is enough. */
	isShared: bool(),
});

/** One thing that the prompt says. */
export type Fact = Static<typeof Fact>;

/** A first prompt, checked against the passages and the ticket. */
export const FirstPromptText = obj({
	task: str(),
	start: arr(str()),
	facts: arr(Fact),
	/** Only a note or a session says these. */
	unconfirmed: arr(Fact),
	done: arr(str()),
	ask: arr(str()),
	/** What the check took out: a quote that does not stand in its source, or a file that no source names. */
	wrong: arr(obj({ kind: oneOf("quote", "path"), text: str() })),
});

/** A first prompt, checked. */
export type FirstPromptText = Static<typeof FirstPromptText>;

/** What a search brought. */
const Searched = obj({
	words: arr(str()),
	found: int(),
	/** The passages that stayed here, for something private in them. */
	held: int(),
});

/** The folder of the Jira project where the ticket is now. It is known once Jira gave the ticket. */
const Where = union([
	obj({ kind: lit("reading") }),
	obj({ kind: lit("failed"), trouble: Trouble }),
	/** Jira has the ticket under the key `key` by now. */
	obj({ kind: lit("moved"), key: Key }),
	/** `null`: nobody chose one. */
	obj({ kind: lit("known"), repository: nullable(Location) }),
]);

/** How far the first prompt is. */
export const FirstPromptNow = union([
	obj({ kind: lit("idle") }),
	/** `step`: it looks for words, reads one kind of source, or writes. `searched`: once the search is over. */
	obj({
		kind: lit("working"),
		step: oneOf("words", "document", "note", "said", "writes"),
		words: arr(str()),
		searched: nullable(Searched),
	}),
	obj({ kind: lit("stopped") }),
	/**
	 * `no-repository`: the folder is in none, or not on this computer. `other-repository`: not the one that the person saw
	 * counts now. `late`: the search took too long.
	 */
	obj({
		kind: lit("failed"),
		why: union([PromptWhy, oneOf("no-repository", "other-repository", "late", "broken")]),
	}),
	obj({ kind: lit("unread"), trouble: Trouble }),
	obj({
		kind: lit("written"),
		/** Another one after each writing: `put` names the one that the person saw. */
		id: str(),
		prompt: FirstPromptText,
		/** The whole text as Markdown, as it goes to Jira. */
		text: str(),
		/** Whether it is short enough for the description. */
		fits: bool(),
		searched: nullable(Searched),
		/** The day of the first prompt that the ticket has; `null`: none. */
		old: nullable(str()),
		/** How far the text is as a comment; `null`: none went. */
		comment: nullable(CommentState),
	}),
]);

/** How far the first prompt is. */
export type FirstPromptNow = Static<typeof FirstPromptNow>;

/** What became of a press on "Put it into the ticket". After all but `done` and `unknown` nothing was written. */
export const PutOutcome = union([
	/** `isPublic` and `isNote`: as in `Outcome`. */
	obj({ kind: lit("done"), isPublic: opt(bool()) }),
	obj({ kind: lit("refused"), trouble: Trouble, isNote: opt(bool()) }),
	/** The answer was lost: nobody knows whether Jira did it. */
	obj({ kind: lit("unknown") }),
	/** The first prompt in the ticket has other words now than when this one was written, or the ticket moved. */
	obj({ kind: lit("changed") }),
	/** Somebody changed the edges of the part in Jira, so nobody can say where it ends. */
	obj({ kind: lit("unclear") }),
	/** With it, the description would be longer than Jira allows. */
	obj({ kind: lit("full") }),
]);

/** What became of a press on "Put it into the ticket". */
export type PutOutcome = Static<typeof PutOutcome>;

/** The first prompt for one ticket, for owners only. */
export const FirstPrompt = jiraBoardPlugin.remote("first-prompt", {
	version: 1,
	params: { board: NumberId, key: Key },
	hostAddress: () => Server(),
	admission: obj({}),
	state: {
		/** Where this Pi can look. */
		sources: arr(Kind),
		where: Where,
		now: FirstPromptNow,
	},
	methods: {
		/** `null`: only the ticket. */
		choose: method(obj({ repository: nullable(Location) })),
		/** Searches and writes. It ends with the call. `repository`: the one that the page showed; for another one it refuses. */
		write: method(obj({ site: Site, repository: nullable(Location), model: ModelChoice })),
		/** Writes `id` again, with the model that wrote it. That one does not see the passages `without` any more. */
		again: method(obj({ id: str(), without: arr(str(), { min: 1 }) })),
		stop: method(),
		/** A text goes out as one comment. `isAgain`: the person saw that it is not known whether the last try did it. */
		put: method(obj({ site: Site, id: str(), as: oneOf("description", "comment"), isAgain: bool() }), PutOutcome),
	},
});
