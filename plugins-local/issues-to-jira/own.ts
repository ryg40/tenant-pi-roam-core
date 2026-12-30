// What an owner's page reads and does: the setup, the issues of a repository, their Jira tickets, and the drafts.

import {
	arr,
	type Brand,
	bool,
	EpochMs,
	int,
	listOf,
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
import { FieldEntry, FoundTicket, JiraField, Person, Project, TicketForm, UnderKey } from "./jira-board.ts";
import { jiraPlugin } from "./plugin.ts";
import { Initiative } from "./travelr.ts";

const NAME = "(?!\\.\\.?(?:/|$))[A-Za-z0-9._-]+";

/** A repository, `<host of its origin>/<owner>/<name>`. */
export const Repository = str({ max: 300, pattern: `^${NAME}(?::[0-9]+)?/${NAME}/${NAME}$` });

/** Whether `text` names a repository. */
export const isRepository = (text: string) =>
	text.length <= 300 && new RegExp(`^${NAME}(?::[0-9]+)?/${NAME}/${NAME}$`).test(text);

/** An issue. Its text stays on the server. */
export const Issue = obj({
	number: int({ min: 1 }),
	title: str(),
	url: str(),
	labels: arr(str()),
	at: EpochMs,
	/** When it was finished; `null`: it is open. */
	closed: nullable(EpochMs),
	/** What looks like the key of a ticket in its title and its text. */
	keys: arr(str()),
});

/** An issue. */
export type Issue = Static<typeof Issue>;

/** The open issues and the newly finished ones, and when they were read. `cut`: the tracker has more. */
export const Issues = obj({ issues: arr(Issue), cut: bool(), at: EpochMs });

/** The issues of a repository. */
export type Issues = Static<typeof Issues>;

/** How many days back a finished issue counts. */
export const DAYS = [7, 14, 30] as const;

/** How many days back a finished issue counts. */
export type Days = (typeof DAYS)[number];

/** The key of a Jira ticket. */
export const TicketKey = str({ max: 100, pattern: "^[A-Z][A-Z0-9_]*-[1-9][0-9]*$" });

/** An issue with its ticket. */
export const Link = obj({
	/** The address of the issue. */
	issue: str(),
	repository: str(),
	number: int(),
	title: str(),
	ticket: str(),
	url: str(),
	summary: str(),
	/** The name of the person who linked them. */
	by: str(),
	at: EpochMs,
	/** Whether the ticket was made here. */
	made: bool(),
});

/** An issue with its ticket. */
export type Link = Static<typeof Link>;

/** A field of a draft. Without a row a field has the value of the settings, and with an empty one it goes out empty. */
export const DraftField = obj({
	/** Its id in Jira; in a draft of before it can be its name. */
	field: str(),
	label: str(),
	/** What an agent writes here on a press; `""`: nothing. */
	write: str(),
	/** Texts, and of a choice or a person the names. */
	values: arr(str()),
	/** The ids of the chosen values. A draft of before has only their names, and Jira's data gives the ids. */
	ids: opt(arr(str())),
});

/** A field of a draft. */
export type DraftField = Static<typeof DraftField>;

/** Why something can't be read or done; each has its words in `messages.ts`. */
export const Why = oneOf(
	"board-off",
	"no-jira",
	"no-key",
	"no-tracker",
	"not-sent",
	"lost",
	"redirect",
	"sign-in",
	"rights",
	"gone",
	"busy",
	"refused",
	"server",
	"unreadable",
	"no-way",
	"no-project",
	"not-ticked",
	"no-type",
	"other-project",
	"person",
	"fields",
	"changed",
	"not-now",
	"absent",
	"early",
	"unsure",
	"other-site",
	"other-account",
	"many",
	"no-write",
	"no-model",
	"answer",
	"stopped",
	"full",
	"linked",
	"no-work",
);

/** Why something can't be read or done. */
export type Why = Static<typeof Why>;

/** What went wrong with a draft last, in the words of `why` and the few words of the other side. */
export const Note = obj({ why: Why, detail: str() });

/** What went wrong with a draft last. */
export type Note = Static<typeof Note>;

/** What went wrong with a step. `issue`: the one that it was for, as `shop#31`; left out for a step of the ticket alone. */
const StepNote = obj({ why: Why, detail: str(), issue: opt(str()) });

/** One way of a draft to Jira: who sent it, where to and when. Only the same account can say that nothing came of it. */
export const Attempt = obj({
	id: str(),
	since: EpochMs,
	site: str(),
	/** The mark of the account, as `account` of the Jira board gives it. */
	account: str(),
});

/** One way of a draft to Jira. */
export type Attempt = Static<typeof Attempt>;

/**
 * How long after a lost answer Jira can still make the ticket or miss it in a search, which lags "a few seconds to
 * minutes" (https://developer.atlassian.com/cloud/jira/platform/search-and-reconcile/).
 */
export const SETTLE_MS = 10 * 60_000;

/** Where a draft is. Only an `open` one can be edited and sent. `store.ts` has the table of the changes. */
export const DraftState = union([
	obj({ kind: lit("open"), note: nullable(Note) }),
	/** An agent fills the fields that need words. */
	obj({ kind: lit("writing"), attempt: str() }),
	obj({ kind: lit("sending"), attempt: Attempt }),
	/** Jira gave no answer: the ticket can be there. `lost`: when that was certain. */
	obj({ kind: lit("unknown"), attempt: Attempt, lost: EpochMs, note: Note }),
	obj({ kind: lit("done"), key: str(), url: str() }),
]);

/** Where a draft is. */
export type DraftState = Static<typeof DraftState>;

/** A draft's id, which goes along to Jira. */
export type DraftId = Brand<string, "tenant.issues-to-jira.draft">;
export const DraftId = str<DraftId>({ min: 1, max: 64, pattern: "^[0-9a-f-]+$" });

/** The issue of a draft. */
export const DraftIssue = obj({ number: int(), title: str(), url: str() });

/** The finished workstream of Travelr that a draft is for, and the issues that get their pair with its ticket. */
export const DraftWork = obj({
	id: str(),
	issues: arr(obj({ repository: str(), number: int(), title: str(), url: str() })),
});

/** The draft of a ticket. */
export const Draft = obj({
	id: DraftId,
	/** `""` for a workstream. */
	repository: str(),
	/** For a workstream only its title: number 0, without an address. */
	issue: DraftIssue,
	work: opt(DraftWork),
	/** The text of its type that it began with, `""` for none. A draft of before has the name of its template here. */
	template: str(),
	/** The key of its project and the name of its type; `""`: the person has not chosen them yet. */
	project: str(),
	type: str(),
	/** The id of the sprint that it goes into, `""` for none. */
	sprint: str(),
	/** Rises with each change of the fields, and with a lost answer. */
	version: int(),
	fields: arr(DraftField),
	state: DraftState,
	/**
	 * The first attempt with a lost answer: each look goes back to there, and only its account at its site sends the
	 * draft again. Stays until the draft goes. `null`: no answer was lost.
	 */
	tried: nullable(Attempt),
	by: str(),
	at: EpochMs,
});

/** The draft of a ticket. */
export type Draft = Static<typeof Draft>;

/** Whether an answer for the draft was lost, and its ticket is not found: a new one can be the second, also after a look. */
export const isUnsettled = ({ state, tried }: Draft) => tried !== null && state.kind !== "done";

/** The issues that get their pair with the ticket of a draft. */
export const issuesOf = ({ repository, issue, work }: Pick<Draft, "repository" | "issue" | "work">) =>
	work === undefined ? [{ repository, ...issue }] : work.issues;

/** Whether a draft is for the workstream `work`, or for one of the issues with these addresses: they share a ticket. */
export const isFor = (draft: Draft, work: string | undefined, issues: readonly string[]) =>
	(work !== undefined && draft.work?.id === work) || issuesOf(draft).some(({ url }) => issues.includes(url));

/** The story of a workstream at one Jira. */
export const Story = obj({ workstream: str(), site: str(), ticket: str() });

/** The story of a workstream at one Jira. */
export type Story = Static<typeof Story>;

/** Where a press for an issue is. `store.ts` has the table of the changes. */
export const TryState = union([
	obj({ kind: lit("sending") }),
	/** The tracker gave no answer that says it: the issue can be there. `lost`: when that was certain. */
	obj({ kind: lit("unknown"), lost: EpochMs }),
	/** `issue`: its address, `""` when there is none. */
	obj({ kind: lit("ended"), issue: str() }),
]);

/**
 * One press that makes an issue of a ticket. Its id stands in the text of the issue as a mark that no reader sees, and
 * goes out one time only.
 */
export const Try = obj({
	id: DraftId,
	/** The Jira of the ticket, its key and its title. */
	site: str(),
	ticket: str(),
	summary: str(),
	repository: str(),
	by: str(),
	at: EpochMs,
	state: TryState,
});

/** One press that makes an issue of a ticket. */
export type Try = Static<typeof Try>;

/** What Jira takes for the project and the type of a draft. */
export const Aim = union([
	obj({ kind: lit("form"), project: Project, form: TicketForm }),
	/** `detail`: what was asked for, or the types that the project has. */
	obj({ kind: lit("none"), why: oneOf("no-project", "not-ticked", "no-type"), detail: str() }),
]);

/** What Jira takes for the project and the type of a draft. */
export type Aim = Static<typeof Aim>;

/** What a new ticket of an issue begins with: its title and text, and what Jira takes. */
export const Plan = obj({ title: str(), text: str(), aim: Aim });

/** What a new ticket of an issue begins with. */
export type Plan = Static<typeof Plan>;

/** What a step after the ticket came to. Each one can run again. */
export const Step = union([
	/** `off`: nobody asked for it. */
	obj({ kind: oneOf("off", "done") }),
	/** The ticket is not in a "done" status, and nothing here brings it there. */
	obj({ kind: lit("stands"), status: str(), why: oneOf("no-way", "ways", "rights", "goal") }),
	/** The move waits for the values of these fields. */
	obj({ kind: lit("needs"), status: str(), fields: arr(JiraField) }),
	obj({ kind: lit("failed"), note: StepNote }),
]);

/** What a step after the ticket came to. */
export type Step = Static<typeof Step>;

/** The steps after a ticket is there. */
export const Steps = obj({ move: Step, link: Step, comment: Step });

/** The steps after a ticket is there. */
export type Steps = Static<typeof Steps>;

/** What the ticket of a draft lacks: why it is not in its sprint and has no web link, `null` where nothing is wrong. */
export const Lacks = obj({ sprint: nullable(Note), link: nullable(StepNote) });

/** What the ticket of a draft lacks. */
export type Lacks = Static<typeof Lacks>;

/** What one press for a new ticket came to. */
export const Made = union([
	/** `sprint`: why the ticket is not in the sprint that was asked for. */
	obj({ kind: lit("made"), ticket: str(), sprint: nullable(Note), steps: Steps }),
	/** Jira made none, and nothing of it is kept here. */
	obj({ kind: lit("refused"), note: Note }),
	/** Nobody knows. The draft stays with its id, and only a look says what became of it. */
	obj({ kind: lit("unknown") }),
]);

/** What one press for a new ticket came to. */
export type Made = Static<typeof Made>;

/** What the plugin "Jira board" says of Jira. */
export const JiraSetup = union([
	/** `reading`: not known yet; `off`: that plugin is switched off or not there. */
	obj({ kind: oneOf("reading", "off", "missing", "unreadable") }),
	/** Its configuration names a variable that the server does not have. */
	obj({ kind: lit("no-key"), variable: str(), site: str() }),
	/** `site`: the address of Jira, `""` in the demo. */
	obj({ kind: lit("ready"), way: oneOf("cloud", "data-center", "demo"), site: str() }),
]);

/** What the plugin "Jira board" says of Jira. */
export type JiraSetup = Static<typeof JiraSetup>;

/** What the page knows of the settings. */
export const Setup = obj({
	jira: JiraSetup,
	/** Whether the configuration of this plugin can't be read: then no tracker of it counts. */
	broken: bool(),
	/** The parts of it that nothing reads any more. */
	unused: arr(oneOf("jira", "templates")),
});

/** What the page knows of the settings. */
export type Setup = Static<typeof Setup>;

/** The repository of a folder, or why there is none. */
export const Place = union([
	obj({ kind: lit("repository"), repository: str() }),
	obj({ kind: lit("none"), why: oneOf("no-folder", "no-repository", "no-origin", "unreadable") }),
]);

/** The repository of a folder. */
export type Place = Static<typeof Place>;

/** A finished workstream, with the addresses of the issues that go into its story. */
const WorkSubject = obj({
	kind: lit("work"),
	work: str({ max: 200 }),
	issues: arr(str({ max: 2000 }), { max: 200 }),
});

/** What a new ticket is for: an issue, or a finished workstream. */
export const Subject = union([
	obj({ kind: lit("issue"), repository: Repository, number: int({ min: 1 }) }),
	WorkSubject,
]);

/** What a new ticket is for. */
export type Subject = Static<typeof Subject>;

/**
 * What has a ticket: the issue with this address, or a workstream with the issues that the page named at the press. The
 * steps touch these issues only: others can have the same ticket.
 */
export const Owner = union([obj({ kind: lit("issue"), issue: str({ max: 2000 }) }), WorkSubject]);

/** What has a ticket. */
export type Owner = Static<typeof Owner>;

/** What has the ticket of a draft. */
export const ownerOfDraft = ({ issue, work }: Pick<Draft, "issue" | "work">): Owner =>
	work === undefined
		? { kind: "issue", issue: issue.url }
		: { kind: "work", work: work.id, issues: work.issues.map(({ url }) => url) };

/** A draft as the page showed it. */
const seen = { id: DraftId, version: int() };
const Seen = obj(seen);

/** The most drafts that are kept. */
export const DRAFTS_MAX = 200;

/** The most characters of one value of a field. */
export const VALUE_MAX = 30_000;

const Site = str({ max: 2000 });
const Target = { project: str({ max: 100 }), type: str({ max: 200 }) };
const Pair = { issue: str({ max: 2000 }), ticket: str({ max: 100 }) };
const Answers = arr(FieldEntry, { max: 100 });

const EnteredField = {
	field: str({ min: 1, max: 200 }),
	label: str({ max: 1000 }),
	values: arr(str({ max: VALUE_MAX }), { max: 100 }),
	ids: opt(arr(str({ max: 255 }), { max: 100 })),
};

/**
 * The issues and their tickets, for owners only. Nothing goes to Jira or a tracker but by `submit`, `ticket`, `steps`,
 * `tell`, and by `look` for the web link of a ticket that it finds: each is one press for one ticket. A write names the
 * `site` that the page showed, and does nothing at another one.
 */
export const Desk = jiraPlugin.remote("desk", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { setup: Setup, links: listOf(Link), drafts: listOf(Draft) },
	methods: {
		/** The repository of a folder on the computer of the Pi. */
		placeOf: method(obj({ folder: str({ min: 1, max: 4096 }) }), Place),
		/** The open issues of a repository, and those that were finished in the last `days`. */
		issues: method(obj({ repository: Repository, days: int({ min: 1, max: 90 }), fresh: bool() }), Issues),
		/** Some issues as their trackers have them now. One that can't be read is left out. */
		issuesNow: method(
			obj({ issues: arr(obj({ repository: Repository, number: int({ min: 1 }) }), { max: 200 }) }),
			arr(Issue),
		),
		/** The tickets that Jira has for issues: by its web links to them, and what stands under each of `keys`. */
		known: method(
			obj({ issues: arr(str({ max: 2000 }), { max: 100 }), keys: arr(TicketKey, { max: 100 }) }),
			obj({ linked: arr(obj({ issue: str(), ticket: FoundTicket })), tickets: arr(UnderKey) }),
		),
		/** The projects that are ticked in the settings of the Jira board. */
		projects: method(undefined, arr(Project)),
		/** What Jira takes for a type of a project. */
		aim: method(obj(Target), Aim),
		/** The persons of a project whose names match. */
		people: method(obj({ project: str({ max: 100 }), text: str({ max: 200 }) }), arr(Person)),
		/** The epics of a project that are not done, and its sprints that are not over. */
		plans: method(
			obj({ project: str({ max: 100 }) }),
			obj({ epics: arr(obj({ key: str(), name: str() })), sprints: arr(obj({ id: str(), name: str() })) }),
		),
		/** Tickets with a key or words. */
		search: method(obj({ text: str({ max: 500 }) }), arr(FoundTicket)),
		/** Tickets whose title has words of `title`, the nearest first. */
		likely: method(obj({ title: str({ max: 1000 }) }), arr(FoundTicket)),
		/**
		 * Counts for the savings report of the Jira board that the person got what they opened: the form of a ticket, or the
		 * first answer to a search. The page reads much more by itself, and that does not count.
		 */
		seen: method(obj({ what: oneOf("form", "person", "search") })),
		/** Pairs an issue, or a workstream with its issues, with a ticket, and answers the key that the ticket has now. */
		link: method(obj({ site: Site, of: Subject, ticket: TicketKey }), str()),
		unlink: method(obj(Pair)),
		/** Makes a draft of each issue. */
		make: method(
			obj({
				repository: Repository,
				...Target,
				issues: arr(obj({ id: DraftId, number: int({ min: 1 }) }), { max: 50 }),
			}),
		),
		/** Gives a draft another project and type. Its text stays when a person or an agent wrote in it. */
		retarget: method(obj({ ...seen, ...Target })),
		/** Gives a field new values. Refused when the draft is another one than the page showed. */
		edit: method(
			obj({
				...seen,
				...EnteredField,
			}),
		),
		/** Lets an agent write the text of the type. */
		write: method(Seen),
		drop: method(Seen),
		/**
		 * Makes the ticket of one draft, and puts a web link to its issue at it. What became of the ticket is in the draft;
		 * the answer is what the ticket lacks, nothing when there is none.
		 */
		submit: method(obj({ site: Site, ...seen }), Lacks),
		/** Looks in Jira for the ticket of a draft whose answer was lost. A found one gets its web link as by `submit`. */
		look: method(obj({ id: DraftId }), Lacks),
		/** What a new ticket begins with. */
		plan: method(obj({ of: Subject, ...Target }), Plan),
		/**
		 * Makes one ticket of one issue or of one workstream, and then does its steps. The draft `id` is stored first, and stays only while nobody
		 * knows what became of it. The same `id` again, after a look that found no ticket, sends it again.
		 */
		ticket: method(
			obj({
				site: Site,
				id: DraftId,
				of: Subject,
				...Target,
				sprint: str({ max: 20 }),
				fields: arr(obj(EnteredField), { max: 100 }),
				move: bool(),
				comment: bool(),
				answers: Answers,
			}),
			Made,
		),
		/** Does the chosen steps for a ticket, with the links and comments of the issues in `of`. It makes no ticket. */
		steps: method(
			obj({
				site: Site,
				of: Owner,
				ticket: Pair.ticket,
				...{ move: bool(), link: bool(), comment: bool(), answers: Answers },
			}),
			Steps,
		),
		/** Writes the pair at the other side too: a web link in Jira, or a comment in the tracker. Once each. */
		tell: method(obj({ site: Site, ...Pair, where: oneOf("jira", "tracker") })),
	},
});

/**
 * Why no issue was made of a ticket. Its own reasons are not in `Why`, because the stored drafts have that one: with
 * one word more there, Chord refuses the store of a Pi that has it.
 */
export const IssueWhy = union([Why, oneOf("public", "unproved", "issue-out")]);

/** Why no issue was made of a ticket. */
export type IssueWhy = Static<typeof IssueWhy>;

/** What went wrong with an issue of a ticket. */
export const IssueNote = obj({ why: IssueWhy, detail: str() });

/** What went wrong with an issue of a ticket. */
export type IssueNote = Static<typeof IssueNote>;

/** Whether an issue of a ticket may go into a repository. `note`: why nobody can say that it is private. */
export const Offer = union([
	obj({ kind: oneOf("private", "public"), repository: str() }),
	obj({ kind: lit("unproved"), repository: str(), note: Note }),
]);

/** Whether an issue of a ticket may go into a repository. */
export type Offer = Static<typeof Offer>;

/** The words of a ticket for an issue, and how much of it stays in Jira. */
export const TicketWords = obj({ title: str(), text: str(), labels: arr(str()), pictures: int(), comments: int() });

/** The words of a ticket for an issue. */
export type TicketWords = Static<typeof TicketWords>;

/** What a press for a new issue came to, or a look for one whose answer was lost. */
export const MadeIssue = union([
	/** The issue is there and has its pair. `link`: what became of its web link in Jira. */
	obj({ kind: lit("made"), pair: Link, link: Step }),
	/** The tracker made none. */
	obj({ kind: lit("refused"), note: IssueNote }),
	/** Nobody knows. Only a look says what became of it. */
	obj({ kind: lit("unknown") }),
	/** The look found none, and before `until` that proves nothing. */
	obj({ kind: lit("early"), until: EpochMs }),
	/** There is none, and a new press can make one. */
	obj({ kind: lit("none") }),
]);

/** What a press for a new issue came to, or a look for one. */
export type MadeIssue = Static<typeof MadeIssue>;

/** The longest title and text of a new issue. */
export const ISSUE_TITLE_MAX = 255;
export const ISSUE_TEXT_MAX = 60_000;

/** From a ticket to an issue, for owners only. Nothing goes to a tracker but by `make`: one press for one issue. */
export const IssueDesk = jiraPlugin.remote("to-issue", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	/** The presses: those without an end, and the ended ones of the last day. */
	state: { tries: listOf(Try) },
	methods: {
		words: method(obj({ site: Site, ticket: TicketKey }), TicketWords),
		/** Asks the tracker of each repository whether it is private. */
		offers: method(obj({ repositories: arr(Repository, { max: 200 }) }), arr(Offer)),
		/**
		 * Makes one issue, stores its pair, and puts a web link to it at the ticket. The repository is read again right
		 * before: when it is not private now, nothing goes out.
		 */
		make: method(
			obj({
				...{ site: Site, id: DraftId, ticket: TicketKey, repository: Repository },
				title: str({ min: 1, max: ISSUE_TITLE_MAX, pattern: "\\S" }),
				text: str({ max: ISSUE_TEXT_MAX }),
			}),
			MadeIssue,
		),
		/** Looks in the repository for the issue of a press whose answer was lost. A found one gets its pair as by `make`. */
		look: method(obj({ id: DraftId }), MadeIssue),
	},
});

/**
 * The work of Travelr and the stories of its workstreams, for owners only. Travelr is read as long as a page holds this,
 * so only the list "By work" and the choice of it do.
 */
export const WorkDesk = jiraPlugin.remote("work", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	/**
	 * `initiatives`: `null` while the plugin with Travelr is off or has nothing. `oldSince`: the time of which they are,
	 * when that is not now.
	 */
	state: { initiatives: nullable(arr(Initiative)), oldSince: nullable(EpochMs), stories: listOf(Story) },
	methods: {
		/** Takes the story off its workstream. The pairs of its issues stay. */
		unlink: method(Story),
	},
});
