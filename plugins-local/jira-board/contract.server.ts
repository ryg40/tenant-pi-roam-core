// What this plugin does with Jira for the server parts of other plugins of the same Pi: they ask here and need no way to
// Jira and no key of their own. A plugin of another folder writes this contract down again, in the same form.
//
// It asks nobody who they are: whoever serves a page or a command over it admits the caller first, and calls a write only
// for a press of a person.
//
// It refuses:
//   - an id, a key or an address in another form than the schema has: Chord rejects the call, and nothing runs;
//   - a project that is not ticked in the settings at that moment, also when it holds the epic or the ticket that is
//     named: `not-ticked`. A ticket that moved counts for the project where it is now;
//   - a `site` that is not the one of the settings: `other-site`;
//   - a new ticket whose draft was stored for another account than the one that would send it: `other-account`;
//   - each call while `setup` is not `ready`: `no-key`.
//
// Each write is sent at most one time, and says one of: `done`, `needs`, `refused`, `unknown`. After `unknown` nobody
// knows whether Jira did it, and nothing here sends it again. `create` is the only one that makes a second thing when it
// is called again: ask `made` first. No answer holds a key of an account or an email.

import {
	arr,
	EpochMs,
	int,
	lit,
	method,
	nullable,
	obj,
	oneOf,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { By } from "./kinds.ts";
import {
	Description,
	DraftId,
	FieldEntry,
	JiraField,
	Key,
	NumberId,
	Person,
	ProjectRef,
	Setup,
	Site,
	Status,
	TicketForm,
	TicketType,
	Title,
	Trouble,
} from "./own.ts";
import { jiraBoardPlugin } from "./plugin.ts";

const Failed = obj({ kind: lit("failed"), trouble: Trouble });

/** A ticked project. */
export const Project = obj({ site: str(), id: str(), key: str(), name: str(), types: arr(TicketType) });

/** A ticked project. */
export type Project = Static<typeof Project>;

/** A ticket of a ticked project. */
export const FoundTicket = obj({
	/** Its key now: a ticket that moved has another one than before. */
	key: str(),
	/** Its page in Jira, `""` in the demo. */
	href: str(),
	title: str(),
	type: TicketType,
	status: Status,
	/** The name of its priority, `""`: none. */
	priority: str(),
});

/** A ticket of a ticked project. */
export type FoundTicket = Static<typeof FoundTicket>;

/** What stands under a key that was asked for. */
export const UnderKey = union([
	obj({ kind: lit("ticket"), asked: str(), ticket: FoundTicket }),
	/** It is there, and nothing more is told of it. */
	obj({ kind: lit("not-ticked"), asked: str() }),
	/** Jira does not have it, or does not show it to the account. */
	obj({ kind: lit("gone"), asked: str() }),
]);

/** What stands under a key that was asked for. */
export type UnderKey = Static<typeof UnderKey>;

/** The words of one ticket. */
export const TicketText = union([
	obj({
		kind: lit("text"),
		/** Its key now. */
		key: str(),
		title: str(),
		/** Markdown. A mention of a person is "[a person]", an email "…", here and in the title. A picture is left out. */
		description: str(),
		labels: arr(str()),
		/** What stays in Jira: only how many there are. */
		pictures: int(),
		comments: int(),
	}),
	Failed,
]);

/** The words of one ticket. */
export type TicketText = Static<typeof TicketText>;

/**
 * The name of a draft in Jira: the new ticket gets the id of the draft as its property `property`. That is the name of
 * the plugin that asks, and stays the same for ever: the ticket is found by it. It goes into addresses.
 */
export const Draft = obj({
	property: str({ max: 100, pattern: "^[a-z][a-z0-9-]*(?:\\.[a-z][a-z0-9-]*)+$" }),
	id: DraftId,
});

/** The id of a web link, which its plugin makes from the address: the same id is the same link. It goes into searches. */
export const LinkId = str({ min: 1, max: 255, pattern: "^[A-Za-z0-9._:/-]+$" });

/** The ticket that a draft became, or what is known of it. */
export const MadeTicket = union([
	/** It is there. In a project that is not ticked it has only its key. */
	obj({ kind: lit("found"), key: str(), href: str() }),
	/** There is none, and none can come any more: the draft may be sent again. */
	obj({ kind: lit("none") }),
	/** None is found yet, and before `until` that proves nothing: a search of Jira can be minutes late. */
	obj({ kind: lit("early"), until: EpochMs }),
	/** The look proves nothing: the account is another one now, or it made too many tickets since then. */
	obj({ kind: lit("unsure") }),
	Failed,
]);

/** The ticket that a draft became, or what is known of it. */
export type MadeTicket = Static<typeof MadeTicket>;

/** A new ticket. */
export const NewTicket = obj({
	project: ProjectRef,
	draft: Draft,
	/** The mark of `account` that is stored with the draft. Only that account can say later that there is no ticket. */
	account: str({ max: 200 }),
	/** The `id` of its type. */
	type: NumberId,
	title: Title,
	/** Markdown. Hints of the template that are still in it do not go to Jira, nor do parts that hold nothing else. */
	description: Description,
	epic: nullable(Key),
	/** The `id` of one of `sprints`; `null`: none. */
	sprint: nullable(NumberId),
	/** What a person set. A field that is not here gets the value of the settings. */
	fields: arr(FieldEntry, { max: 100 }),
});

/** A new ticket. */
export type NewTicket = Static<typeof NewTicket>;

/** What became of `create`. */
export const Created = union([
	/** The ticket is there. `sprint`: why it is not in the sprint that was asked for; `null`: it is, or none was. */
	obj({ kind: lit("done"), key: str(), href: str(), sprint: nullable(Trouble) }),
	/**
	 * Nothing was sent: Jira wants these fields, and neither the caller nor the settings have a value. The description is
	 * among them with the id `description`: its value goes into `description`, and the one of the epic field into `epic`.
	 */
	obj({ kind: lit("needs"), fields: arr(JiraField) }),
	/** There is no ticket. */
	obj({ kind: lit("refused"), trouble: Trouble }),
	obj({ kind: lit("unknown") }),
]);

/** What became of `create`. */
export type Created = Static<typeof Created>;

/** What became of `finish`. It can have moved the ticket a part of the way, whatever it says. */
export const Finished = union([
	/** It has a status of the stage "done", also when it had one before. */
	obj({ kind: lit("done"), status: Status }),
	/**
	 * It stays in `status`. `no-way`: the workflow has no way on; `ways`: several lead to one status; `rights`: the account
	 * may not move it; `goal`: the project has several "done" statuses, and the settings name none.
	 */
	obj({ kind: lit("stands"), status: Status, why: oneOf("no-way", "ways", "rights", "goal") }),
	/** It stays in `status` until `finish` comes again with values for these fields. */
	obj({ kind: lit("needs"), status: Status, fields: arr(JiraField) }),
	obj({ kind: lit("refused"), trouble: Trouble }),
	obj({ kind: lit("unknown") }),
]);

/** What became of `finish`. */
export type Finished = Static<typeof Finished>;

/** What became of `link`. It never needs a field. */
export const Linked = union([
	obj({ kind: lit("done") }),
	obj({ kind: lit("refused"), trouble: Trouble }),
	obj({ kind: lit("unknown") }),
]);

/** What became of `link`. */
export type Linked = Static<typeof Linked>;

/** Jira for other plugins, once per server. */
export const Jira = jiraBoardPlugin.local("jira", {
	version: 1,
	params: {},
	members: {
		/** Whether Jira can be used, and why not: the same that the page of this plugin shows. */
		setup: Setup,
		/** The ticked projects. */
		projects: method(undefined, union([obj({ kind: lit("projects"), projects: arr(Project) }), Failed])),
		/** The form of a new ticket of one type. */
		form: method(
			obj({ project: ProjectRef, type: NumberId }),
			union([obj({ kind: lit("form"), form: TicketForm }), Failed]),
		),
		/** The persons who can have a ticket of the project, by a part of their name; `""`: the first ones. */
		people: method(
			obj({ project: ProjectRef, text: str({ max: 200 }) }),
			union([obj({ kind: lit("people"), people: arr(Person) }), Failed]),
		),
		/** The epics of the project that are not done, by a part of their name; `""`: the first ones. */
		epics: method(
			obj({ project: ProjectRef, text: str({ max: 200 }) }),
			union([obj({ kind: lit("epics"), epics: arr(obj({ key: str(), name: str() })) }), Failed]),
		),
		/** The sprints of the project that are not closed. */
		sprints: method(
			ProjectRef,
			union([
				obj({
					kind: lit("sprints"),
					sprints: arr(obj({ id: str(), name: str(), state: oneOf("active", "future") })),
				}),
				Failed,
			]),
		),
		/** The tickets with these keys as they are now, one answer for each key. Not by a search: that can be late. */
		tickets: method(
			obj({ site: Site, keys: arr(Key, { max: 100 }) }),
			union([obj({ kind: lit("tickets"), tickets: arr(UnderKey) }), Failed]),
		),
		/** The words of one ticket, to use them outside of Jira. */
		text: method(obj({ site: Site, key: Key }), TicketText),
		/** At most 20 tickets with all words of `text`, or with any of them in the title. The newest change comes first. */
		search: method(
			obj({ site: Site, text: str({ max: 1000 }), match: oneOf("all", "any") }),
			union([obj({ kind: lit("tickets"), tickets: arr(FoundTicket) }), Failed]),
		),
		/** The tickets that have one of these web links. One link can be at several tickets, and one ticket can have several. */
		linked: method(
			obj({ site: Site, links: arr(LinkId, { max: 100 }) }),
			union([obj({ kind: lit("pairs"), pairs: arr(obj({ link: LinkId, ticket: FoundTicket })) }), Failed]),
		),
		/** A mark of the account at Jira, without its name. Store it with the draft before `create`: `made` wants it. */
		account: method(Site, union([obj({ kind: lit("account"), account: str() }), Failed])),
		/**
		 * Looks for the ticket of a draft whose answer was lost. `account` is the one that sent it, `since` the time before
		 * it was sent first, and `lost` the time when the last answer was given up.
		 */
		made: method(
			obj({ site: Site, draft: Draft, account: str({ max: 200 }), since: EpochMs, lost: EpochMs }),
			MadeTicket,
		),
		/** Makes a ticket. The caller has stored the draft with its id and `account` before. */
		create: method(NewTicket, Created),
		/**
		 * Moves a ticket to the status for finished work, step by step and never back. It reads the status first, so it can
		 * run again. `fields` answers a `needs`.
		 */
		finish: method(obj({ site: Site, key: Key, fields: arr(FieldEntry, { max: 100 }) }), Finished),
		/** Puts a web link at a ticket. The same `id` again changes that link and makes no second one. */
		link: method(
			obj({
				site: Site,
				key: Key,
				id: LinkId,
				title: str({ min: 1, max: 255 }),
				url: str({ max: 2000, pattern: "^https?://[^\\s]+$" }),
			}),
			Linked,
		),
		/**
		 * Counts for the savings report that a person (`page`) or an agent got what they asked for. A read counts nothing by
		 * itself, so tell it one time for each thing that they opened, once its answer is there. A write counts by itself.
		 */
		seen: method(obj({ what: oneOf("projects", "form", "person", "ticket", "search"), by: By })),
	},
});
