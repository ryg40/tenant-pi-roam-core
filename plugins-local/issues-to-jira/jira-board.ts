// What this plugin takes from the plugin `tenant.jira-board`: Jira itself. That plugin has the key, asks Jira and sends to
// it, and refuses a project that is not ticked there. Pi Roam knows the contract by name and shape, so it is the same here
// as in `contract.server.ts` and `own.ts` of that plugin, where each member is explained. A change there needs the same
// change here; `scripts/plugin-contracts.test.mjs` compares the two.
//
// The issues, the pairs and the drafts work without that plugin. While it is off, what is held of `Jira` waits
// (`not_served`), so read the state of the reference and never wait for a value (`board.ts`).

import {
	arr,
	bool,
	EpochMs,
	int,
	lit,
	method,
	nullable,
	obj,
	oneOf,
	plugin,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";

/** A failure, with a few words of Jira. */
export const Trouble = obj({
	why: oneOf(
		"sign-in",
		"rights",
		"gone",
		"refused",
		"busy",
		"server",
		"not-sent",
		"lost",
		"unreadable",
		"redirect",
		"no-key",
		"no-way",
		"not-ticked",
		"other-site",
		"other-project",
		"other-account",
	),
	detail: str(),
});

/** A failure, with a few words of Jira. */
export type Trouble = Static<typeof Trouble>;

const Setup = union([
	obj({ kind: lit("missing") }),
	obj({ kind: lit("unreadable"), at: str() }),
	obj({ kind: lit("no-key"), variable: str(), site: str() }),
	obj({ kind: lit("ready"), way: oneOf("cloud", "data-center", "demo"), site: str() }),
]);

/** A status of Jira. */
export const Status = obj({ id: str(), name: str(), stage: oneOf("new", "doing", "done") });

/** A type of ticket. */
export const TicketType = obj({
	id: str(),
	name: str(),
	mark: oneOf("epic", "feature", "story", "task", "bug", "subtask", "other"),
});

/** A person of Jira. */
export const Person = obj({ id: str(), name: str() });

const Key = str({ max: 100, pattern: "^[A-Z][A-Z0-9_]*-[0-9]+$" });
const NumberId = str({ max: 20, pattern: "^[0-9]+$" });
const Site = str({ max: 2000 });
const ProjectRef = obj({ site: Site, id: NumberId });

const Choice = obj({ id: str({ min: 1, max: 255 }), name: str({ max: 1000 }) });

const FieldValue = union([
	obj({ kind: lit("text"), text: str({ min: 1, max: 32_767 }) }),
	obj({ kind: lit("words"), words: arr(str({ min: 1, max: 255, pattern: "^\\S+$" }), { min: 1, max: 50 }) }),
	obj({ kind: lit("picked"), picked: arr(Choice, { min: 1, max: 50 }) }),
]);

/** The value of a field. */
export type FieldValue = Static<typeof FieldValue>;

/** The value of one field for Jira. */
export const FieldEntry = obj({
	id: str({ min: 1, max: 100, pattern: "^[A-Za-z][A-Za-z0-9_]*$" }),
	value: nullable(FieldValue),
});

/** The value of one field for Jira. */
export type FieldEntry = Static<typeof FieldEntry>;

const field = {
	id: str(),
	name: str(),
	kind: oneOf("line", "text", "number", "date", "time", "choice", "choices", "words", "person", "ticket", "other"),
	required: bool(),
	choices: nullable(arr(Choice)),
};

/** A field as Jira describes it. */
export const JiraField = obj(field);

/** A field as Jira describes it. */
export type JiraField = Static<typeof JiraField>;

/** A field of the form, with the value of the settings. */
export const FormField = obj({ ...field, shown: bool(), value: nullable(FieldValue) });

/** A field of the form, with the value of the settings. */
export type FormField = Static<typeof FormField>;

/** The form of a new ticket of one type. */
export const TicketForm = obj({
	type: TicketType,
	template: nullable(obj({ required: bool(), hint: str(), text: str() })),
	epic: nullable(FormField),
	fields: arr(FormField),
});

/** The form of a new ticket of one type. */
export type TicketForm = Static<typeof TicketForm>;

const Failed = obj({ kind: lit("failed"), trouble: Trouble });

/** A ticked project. */
export const Project = obj({ site: str(), id: str(), key: str(), name: str(), types: arr(TicketType) });

/** A ticked project. */
export type Project = Static<typeof Project>;

/** A ticket of a ticked project. */
export const FoundTicket = obj({
	key: str(),
	href: str(),
	title: str(),
	type: TicketType,
	status: Status,
	priority: str(),
});

/** A ticket of a ticked project. */
export type FoundTicket = Static<typeof FoundTicket>;

/** What stands under a key that was asked for. */
export const UnderKey = union([
	obj({ kind: lit("ticket"), asked: str(), ticket: FoundTicket }),
	obj({ kind: lit("not-ticked"), asked: str() }),
	obj({ kind: lit("gone"), asked: str() }),
]);

/** What stands under a key that was asked for. */
export type UnderKey = Static<typeof UnderKey>;

const TicketText = union([
	obj({
		kind: lit("text"),
		key: str(),
		title: str(),
		description: str(),
		labels: arr(str()),
		pictures: int(),
		comments: int(),
	}),
	Failed,
]);

const Draft = obj({
	property: str({ max: 100, pattern: "^[a-z][a-z0-9-]*(?:\\.[a-z][a-z0-9-]*)+$" }),
	id: str({ min: 1, max: 64, pattern: "^[0-9a-f-]+$" }),
});

const LinkId = str({ min: 1, max: 255, pattern: "^[A-Za-z0-9._:/-]+$" });

const MadeTicket = union([
	obj({ kind: lit("found"), key: str(), href: str() }),
	obj({ kind: lit("none") }),
	obj({ kind: lit("early"), until: EpochMs }),
	obj({ kind: lit("unsure") }),
	Failed,
]);

/** The ticket that a draft became, or what is known of it. */
export type MadeTicket = Static<typeof MadeTicket>;

const NewTicket = obj({
	project: ProjectRef,
	draft: Draft,
	account: str({ max: 200 }),
	type: NumberId,
	title: str({ min: 1, max: 255 }),
	description: str({ max: 32_767 }),
	epic: nullable(Key),
	sprint: nullable(NumberId),
	fields: arr(FieldEntry, { max: 100 }),
});

/** A new ticket. */
export type NewTicket = Static<typeof NewTicket>;

const Created = union([
	obj({ kind: lit("done"), key: str(), href: str(), sprint: nullable(Trouble) }),
	obj({ kind: lit("needs"), fields: arr(JiraField) }),
	obj({ kind: lit("refused"), trouble: Trouble }),
	obj({ kind: lit("unknown") }),
]);

/** What became of `create`. */
export type Created = Static<typeof Created>;

const Finished = union([
	obj({ kind: lit("done"), status: Status }),
	obj({ kind: lit("stands"), status: Status, why: oneOf("no-way", "ways", "rights", "goal") }),
	obj({ kind: lit("needs"), status: Status, fields: arr(JiraField) }),
	obj({ kind: lit("refused"), trouble: Trouble }),
	obj({ kind: lit("unknown") }),
]);

/** What became of `finish`. */
export type Finished = Static<typeof Finished>;

const Linked = union([
	obj({ kind: lit("done") }),
	obj({ kind: lit("refused"), trouble: Trouble }),
	obj({ kind: lit("unknown") }),
]);

/** What became of `link`. */
export type Linked = Static<typeof Linked>;

/** Jira, as `tenant.jira-board` serves it. */
export const Jira = plugin("tenant.jira-board").local("jira", {
	version: 1,
	params: {},
	members: {
		setup: Setup,
		projects: method(undefined, union([obj({ kind: lit("projects"), projects: arr(Project) }), Failed])),
		form: method(
			obj({ project: ProjectRef, type: NumberId }),
			union([obj({ kind: lit("form"), form: TicketForm }), Failed]),
		),
		people: method(
			obj({ project: ProjectRef, text: str({ max: 200 }) }),
			union([obj({ kind: lit("people"), people: arr(Person) }), Failed]),
		),
		epics: method(
			obj({ project: ProjectRef, text: str({ max: 200 }) }),
			union([obj({ kind: lit("epics"), epics: arr(obj({ key: str(), name: str() })) }), Failed]),
		),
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
		tickets: method(
			obj({ site: Site, keys: arr(Key, { max: 100 }) }),
			union([obj({ kind: lit("tickets"), tickets: arr(UnderKey) }), Failed]),
		),
		text: method(obj({ site: Site, key: Key }), TicketText),
		search: method(
			obj({ site: Site, text: str({ max: 1000 }), match: oneOf("all", "any") }),
			union([obj({ kind: lit("tickets"), tickets: arr(FoundTicket) }), Failed]),
		),
		linked: method(
			obj({ site: Site, links: arr(LinkId, { max: 100 }) }),
			union([obj({ kind: lit("pairs"), pairs: arr(obj({ link: LinkId, ticket: FoundTicket })) }), Failed]),
		),
		account: method(Site, union([obj({ kind: lit("account"), account: str() }), Failed])),
		made: method(
			obj({ site: Site, draft: Draft, account: str({ max: 200 }), since: EpochMs, lost: EpochMs }),
			MadeTicket,
		),
		create: method(NewTicket, Created),
		finish: method(obj({ site: Site, key: Key, fields: arr(FieldEntry, { max: 100 }) }), Finished),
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
		seen: method(obj({ what: oneOf("projects", "form", "person", "ticket", "search"), by: oneOf("page", "agent") })),
	},
});
