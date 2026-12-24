// What an owner's page reads of Travelr: the overview, one part at an address of its own, and what a search finds. Every
// number and tree is servr's own (`travelr_page.py`), made on the computer that holds its data.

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
	Server,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { Failure } from "./own.ts";
import { servrPlugin } from "./plugin.ts";

/** What proves an entry: a commit, a merge or a release. `href`: only an http address. */
export const Source = obj({ label: str(), href: nullable(str()) });

/** What proves an entry. */
export type Source = Static<typeof Source>;

/** One coordinator session. */
export const TravelrSession = obj({
	key: str(),
	ended: nullable(EpochMs),
	repo: str(),
	host: str(),
	outcome: str(),
	/** The update of Travelr failed for it. */
	failed: bool(),
	source: nullable(Source),
});

/** One coordinator session. */
export type TravelrSession = Static<typeof TravelrSession>;

/** Why an open issue is stale: its work is merged, nothing happened, or its text no longer fits. */
export const Stale = obj({
	kind: oneOf("merged", "inactive", "drift"),
	days: nullable(int()),
	detail: str(),
	evidence: nullable(Source),
});

/** Why an open issue is stale. */
export type Stale = Static<typeof Stale>;

/** One issue of a tracker. */
export const Issue = obj({
	number: int(),
	title: str(),
	open: bool(),
	labels: arr(str()),
	/** A day, `YYYY-MM-DD`, or `""`. */
	updated: str(),
	comments: int(),
	href: nullable(str()),
	repo: str(),
	/** Only proposed as a part of its workstream. */
	proposed: bool(),
	stale: nullable(Stale),
});

/** One issue of a tracker. */
export type Issue = Static<typeof Issue>;

/** How far a workstream is; the last two are off the track. */
export const Stage = oneOf("idea", "planned", "in progress", "merged", "released", "parked", "dropped");

/** How far a workstream is. */
export type Stage = Static<typeof Stage>;

/** One workstream with its issues. */
export const Workstream = obj({
	id: str(),
	title: str(),
	purpose: str(),
	stage: Stage,
	note: nullable(str()),
	/** The id of its initiative; `unsorted`: none. */
	initiative: str(),
	initiativeName: str(),
	repos: arr(str()),
	milestone: nullable(str()),
	milestoneDate: str(),
	milestoneSource: nullable(Source),
	next: nullable(str()),
	issues: arr(Issue),
});

/** One workstream with its issues. */
export type Workstream = Static<typeof Workstream>;

/** The row of an initiative, or of the workstreams outside of one. */
export const InitiativeHead = obj({
	id: str(),
	name: str(),
	goal: str(),
	unsorted: bool(),
	state: nullable(oneOf("moving", "still", "nearly done", "just started")),
	/** In servr's order of its bar. */
	stages: arr(obj({ stage: Stage, count: int() })),
	total: int(),
	active: int(),
	landed: int(),
	issues: int(),
	stale: int(),
	repos: arr(str()),
	latest: nullable(obj({ title: str(), milestone: nullable(str()), date: str() })),
});

/** The row of an initiative. */
export type InitiativeHead = Static<typeof InitiativeHead>;

/** The row of a repository. */
export const RepoHead = obj({
	name: str(),
	hosts: arr(str()),
	lastSession: nullable(EpochMs),
	failed: bool(),
	quiet: bool(),
	workstreams: int(),
	issues: int(),
	stale: int(),
	unsortedIssues: int(),
	next: nullable(str()),
});

/** The row of a repository. */
export type RepoHead = Static<typeof RepoHead>;

/** One update of a tracker that Travelr proposes. Nothing here sends it. */
export const Proposal = obj({
	id: str(),
	kind: str(),
	repo: str(),
	number: int(),
	href: nullable(str()),
	title: str(),
	reason: str(),
	evidence: nullable(Source),
	draft: str(),
});

/** One proposed update. */
export type Proposal = Static<typeof Proposal>;

/** One initiative with its workstreams. */
export const Initiative = obj({ head: InitiativeHead, workstreams: arr(Workstream) });

/** One initiative with its workstreams. */
export type Initiative = Static<typeof Initiative>;

/** One repository with its workstreams and issues. */
export const Repo = obj({
	head: RepoHead,
	latest: nullable(TravelrSession),
	/** Their issues are those of this repository. */
	workstreams: arr(Workstream),
	unsortedIssues: arr(Issue),
	/** How the last read of its tracker went. */
	read: obj({
		state: nullable(oneOf("ok", "error", "no-token", "no-tracker", "not-read")),
		at: nullable(EpochMs),
		error: nullable(str()),
		errorAt: nullable(EpochMs),
	}),
});

/** One repository. */
export type Repo = Static<typeof Repo>;

/** What says how old the data is. */
const age = {
	/** When Travelr wrote its data. */
	generated: nullable(EpochMs),
	/** From this age on servr calls it old. */
	staleHours: int(),
} as const;

const counts = obj({
	sessions: int(),
	failedSessions: int(),
	workstreams: int(),
	issues: int(),
	proposals: int(),
	stale: int(),
	staleMerged: int(),
	staleQuiet: int(),
	staleDrift: int(),
});

/** All of Travelr's data as servr derives it. It stays on the server: a page gets the part that it shows. */
export const Travelr = obj({
	...age,
	staleDays: int(),
	counts,
	/** How many sessions show at first. */
	recent: int(),
	sessions: arr(TravelrSession),
	initiatives: arr(Initiative),
	repos: arr(Repo),
	stale: arr(Issue),
	proposals: arr(Proposal),
});

/** All of Travelr's data. */
export type Travelr = Static<typeof Travelr>;

/** What servr's program says of the data: nothing new, or all of it. */
export const TravelrRead = union([
	obj({ kind: lit("same") }),
	obj({ kind: lit("read"), revision: str(), read: Travelr }),
]);

/** The first view. */
export const Overview = obj({
	...age,
	counts,
	sessions: arr(TravelrSession),
	/** The workstreams outside of an initiative are the last row. */
	initiatives: arr(InitiativeHead),
	repos: arr(RepoHead),
});

/** The first view. */
export type Overview = Static<typeof Overview>;

/** How the last read went. `failure`: it failed, and what shows is of `at`. */
export const ReadState = union([
	obj({ kind: lit("reading") }),
	obj({ kind: lit("failed"), failure: Failure }),
	obj({ kind: lit("read"), at: EpochMs, failure: nullable(Failure) }),
]);

/** How the last read went. */
export type ReadState = Static<typeof ReadState>;

/** Which part a page shows; `id` names the repository or the initiative, else it is `""`. */
export const PartKind = oneOf("repo", "initiative", "stale", "updates");

/** Which part a page shows. */
export type PartKind = Static<typeof PartKind>;

/** One part. `none`: Travelr has none of this name. */
export const Part = union([
	obj({ kind: lit("none") }),
	obj({ kind: lit("repo"), repo: Repo }),
	obj({ kind: lit("initiative"), initiative: Initiative }),
	obj({ kind: lit("stale"), staleDays: int(), issues: arr(Issue) }),
	obj({ kind: lit("updates"), proposals: arr(Proposal) }),
]);

/** One part. */
export type Part = Static<typeof Part>;

/** Where a found thing shows. */
export const Place = obj({ kind: PartKind, id: str() });

/** One found thing. */
export const Hit = obj({
	kind: oneOf("session", "initiative", "workstream", "issue", "repo", "update"),
	title: str(),
	/** The repository or the initiative that it belongs to. */
	of: str(),
	/** `null`: a session of a repository without a card. */
	place: nullable(Place),
	href: nullable(str()),
});

/** One found thing. */
export type Hit = Static<typeof Hit>;

/** What a search found: the first ones, and how many there are. */
export const Found = obj({ hits: arr(Hit), total: int() });

/** What a search found. */
export type Found = Static<typeof Found>;

/** The most characters of a search. */
export const SEARCH_MAX = 200;

/** Travelr's first view, its older sessions and its search, for owners only. It is read while a page holds this. */
export const TravelrOverview = servrPlugin.remote("travelr", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { read: ReadState, overview: nullable(Overview) },
	methods: {
		/** Reads the data again; the answer comes when the state has it. */
		refresh: method(),
		/** The next sessions after the one with this key, the newest first. */
		older: method(str(), arr(TravelrSession)),
		/** What has all words of this text, in every part. */
		search: method(str({ max: SEARCH_MAX }), Found),
	},
});

/** One part of Travelr, for owners only. It is read while a page holds this. */
export const TravelrPart = servrPlugin.remote("travelr-part", {
	version: 1,
	params: { kind: PartKind, id: str() },
	hostAddress: () => Server(),
	admission: obj({}),
	state: { read: ReadState, age: nullable(obj(age)), part: nullable(Part) },
	methods: { refresh: method() },
});
