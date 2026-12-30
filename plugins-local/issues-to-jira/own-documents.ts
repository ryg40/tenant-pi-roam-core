// What an owner's page reads and does for the documents of a ticket: files in one repository of their own on this computer,
// which the plugin `tenant.docsite` names and shows.

import {
	arr,
	bool,
	lit,
	method,
	nullable,
	obj,
	oneOf,
	Server,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { FieldEntry } from "./jira-board.ts";
import { Note, Step, TicketKey } from "./own.ts";
import { jiraPlugin } from "./plugin.ts";

/** A document of a ticket. Its file name begins with the key: nothing else pairs the two. */
export const TicketDocument = obj({
	/** Its path from the root of the repository for operations. */
	path: str(),
	title: str(),
	/** The repository that it belongs to, `null` for none. */
	repository: nullable(str()),
	/** Its page in this Pi, from the `/` on. */
	address: str(),
	/** Whether a part of it is not written yet. */
	hasGaps: bool(),
	/** Whether Git has it as it is on the disk. */
	isCommitted: bool(),
});

/** A document of a ticket. */
export type TicketDocument = Static<typeof TicketDocument>;

/** The documents of a ticket, or why there can be none. */
export const Documents = union([
	/** `off`: the plugin that shows them is switched off or not there. `not-set`: it names no repository for them. */
	obj({ kind: oneOf("off", "not-set") }),
	/** It names `named`, and there is no such repository. */
	obj({ kind: lit("not-listed"), named: str() }),
	/** Git can't use the repository `name`; `said`: its words. */
	obj({ kind: lit("unusable"), name: str(), said: str() }),
	obj({
		kind: lit("ready"),
		/** The repository for operations. */
		name: str(),
		/** The repositories that a document can belong to, each with its folder in the one for operations. */
		repositories: arr(obj({ name: str(), folder: str() })),
		/** The folder for a document that belongs to none. */
		noRepository: str(),
		documents: arr(TicketDocument),
	}),
]);

/** The documents of a ticket, or why there can be none. */
export type Documents = Static<typeof Documents>;

/**
 * Why a file or Git did not do it. `outside`: the folder is a link, or a repository of its own; `staged`: Git has a staged
 * version of the file that is not the one on the disk. These are not in `Why` of `own.ts`, because the stored drafts have that one: with one
 * word more there, Chord refuses the store of a Pi that has it.
 */
export type DocumentWhy = "git" | "disk" | "outside" | "staged";

/**
 * A remote for which nobody proves that it is private: a push of the owner would take the documents there. `public`:
 * everyone can read it; `unproved`: `note` says why its tracker does not tell; `elsewhere`: it is a folder or another
 * address without a tracker, so nobody can tell. `remote`: its repository, for `elsewhere` its name.
 */
export const Barred = union([
	obj({ kind: oneOf("public", "elsewhere"), remote: str() }),
	obj({ kind: lit("unproved"), remote: str(), note: Note }),
]);

/** A remote for which nobody proves that it is private. */
export type Barred = Static<typeof Barred>;

/** What the form begins with. */
export const Opened = obj({
	/** Why no document may be saved in the repository for operations, `null` when one may. */
	barred: nullable(Barred),
	/** The file, `null` for a new document. `title`: `null` when it does not begin with one. */
	file: nullable(obj({ title: nullable(str()), text: str(), version: str() })),
});

/** What a press for a document came to. */
export const SavedDocument = union([
	/** Git has it. `link`: what became of its web link in Jira. */
	obj({ kind: lit("saved"), path: str(), link: Step }),
	/** The file is there, and Git refused the commit; `said`: its words. */
	obj({ kind: lit("uncommitted"), path: str(), said: str() }),
	/**
	 * Nothing was written. `changed`: the file is another one than the form showed, or the ticket has a document now;
	 * `away`: the documents can't be reached as when the form opened.
	 */
	obj({ kind: lit("refused"), why: oneOf("changed", "away") }),
	/** Nothing was written and nothing committed. */
	obj({ kind: lit("barred"), by: Barred }),
]);

/** What a press for a document came to. */
export type SavedDocument = Static<typeof SavedDocument>;

/** The longest title and text of a document. The title is that of the ticket at first, and Jira takes 255 characters. */
export const DOCUMENT_TITLE_MAX = 255;
export const DOCUMENT_TEXT_MAX = 200_000;

const Path = str({ min: 1, max: 4096 });

/** A ticket, and where a page of this Pi begins for the person: that goes into Jira when this Pi has no public address. */
const At = {
	site: str({ max: 2000 }),
	ticket: TicketKey,
	origin: str({ max: 300, pattern: "^https?://[^\\s/?#@]+$" }),
};

/**
 * From a ticket to a document, for owners only. `save` and `finish` write one file, commit it and put its web link at the
 * ticket. Nothing is pushed.
 */
export const DocumentDesk = jiraPlugin.remote("to-document", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: {},
	methods: {
		of: method(obj({ ticket: TicketKey }), Documents),
		/** Reads what the form needs; `path`: the document, `null` for a new one. */
		open: method(obj({ ticket: TicketKey, path: nullable(Path) }), Opened),
		save: method(
			obj({
				...At,
				/** `null` only for a file that does not begin with a title. */
				title: nullable(str({ min: 1, max: DOCUMENT_TITLE_MAX, pattern: "\\S" })),
				text: str({ max: DOCUMENT_TEXT_MAX }),
				to: union([
					/** `repository`: the one that it belongs to, `null` for none. */
					obj({ kind: lit("new"), repository: nullable(str({ min: 1, max: 4096 })) }),
					/** `version`: the one that the form showed. */
					obj({ kind: lit("file"), path: Path, version: str({ max: 64 }) }),
				]),
			}),
			SavedDocument,
		),
		/** Commits a document that Git does not have yet, and puts its web link at the ticket. */
		finish: method(obj({ ...At, path: Path }), SavedDocument),
		/** Moves a ticket to "done" when no part of its documents is missing. */
		move: method(obj({ site: At.site, ticket: TicketKey, answers: arr(FieldEntry, { max: 100 }) }), Step),
	},
});
