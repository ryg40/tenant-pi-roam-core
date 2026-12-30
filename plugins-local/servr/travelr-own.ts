// What an owner's page reads of Travelr, matching the fields servr's Travelr pages display (`packages/servr/app/src/lib/client/travelr.ts`
// and `server/travelr_page.py`). Every number, tree and card is derived by servr on the computer that holds its data.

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

/** Where a workstream stands. */
export const TravelrStage = oneOf("idea", "planned", "in progress", "merged", "released", "parked", "dropped");
const TravelrColor = oneOf("teal", "indigo", "ochre", "rose", "sage", "none");
const TravelrInitiativeState = oneOf("moving", "still", "nearly done", "just started");
const TravelrIssuesState = oneOf("ok", "error", "no-token", "no-tracker", "not-read");

/** What proves an entry: a commit, a merge, a session or a release. `href`: http(s) or `""`. */
const TravelrSource = obj({ kind: str(), label: str(), href: str() });

const TravelrStale = obj({
	kind: oneOf("merged", "inactive", "drift"),
	reason: str(),
	days: nullable(int()),
	detail: str(),
	evidence: nullable(TravelrSource),
});

const TravelrIssue = obj({
	number: int(),
	title: str(),
	state: oneOf("open", "closed"),
	labels: arr(str()),
	updatedAt: str(),
	comments: int(),
	href: str(),
	repo: str(),
	stale: nullable(TravelrStale),
	proposedLink: bool(),
});

const TravelrSession = obj({
	sessionKey: str(),
	endedAt: str(),
	repo: str(),
	host: str(),
	outcome: str(),
	state: oneOf("ok", "update failed"),
	source: nullable(TravelrSource),
});
export type TravelrSession = Static<typeof TravelrSession>;

const TravelrStageCount = obj({ stage: TravelrStage, count: int() });

const TravelrLatestWorkstream = obj({
	title: str(),
	milestone: nullable(str()),
	milestoneDate: nullable(str()),
	milestoneSource: nullable(TravelrSource),
	updatedAt: str(),
});

const TravelrInitiative = obj({
	id: str(),
	name: str(),
	goal: str(),
	color: TravelrColor,
	isUnsorted: bool(),
	stateWord: nullable(TravelrInitiativeState),
	stages: arr(TravelrStageCount),
	total: int(),
	activeTotal: int(),
	landed: int(),
	issueTotal: int(),
	staleTotal: int(),
	dimTotal: int(),
	repos: arr(str()),
	latest: nullable(TravelrLatestWorkstream),
});

const TravelrCounts = obj({
	sessions: int(),
	failedSessions: int(),
	initiatives: int(),
	repos: int(),
	workstreams: int(),
	issues: int(),
	staleIssues: int(),
	proposals: int(),
});

const TravelrRepoHead = obj({
	name: str(),
	hosts: arr(str()),
	lastSessionAt: str(),
	isFailed: bool(),
	isQuiet: bool(),
	workstreamCount: int(),
	issueCount: int(),
	staleCount: int(),
	unsortedIssueCount: int(),
	nextStep: str(),
});

const TravelrSummary = obj({
	generatedAt: str(),
	pageStale: bool(),
	staleIssueDays: int(),
	counts: TravelrCounts,
	initiatives: arr(TravelrInitiative),
	repos: arr(TravelrRepoHead),
	sessions: arr(TravelrSession),
	sessionsNext: nullable(str()),
});
export type TravelrSummary = Static<typeof TravelrSummary>;

const TravelrSessionPage = obj({
	items: arr(TravelrSession),
	next: nullable(str()),
});
export type TravelrSessionPage = Static<typeof TravelrSessionPage>;

const TravelrWorkstream = obj({
	id: str(),
	title: str(),
	purpose: str(),
	stage: TravelrStage,
	stageNote: nullable(str()),
	initiative: str(),
	initiativeName: str(),
	initiativeColor: TravelrColor,
	repos: arr(str()),
	primaryRepo: str(),
	milestone: nullable(str()),
	milestoneDate: nullable(str()),
	milestoneSource: nullable(TravelrSource),
	nextStep: str(),
	updatedAt: str(),
	issues: arr(TravelrIssue),
});

const TravelrIssuesRead = obj({
	state: nullable(TravelrIssuesState),
	readAt: nullable(str()),
});

const TravelrRepoCard = obj({
	repo: TravelrRepoHead,
	latestSession: nullable(TravelrSession),
	workstreams: arr(TravelrWorkstream),
	unsortedIssues: arr(TravelrIssue),
	issuesRead: TravelrIssuesRead,
});
export type TravelrRepoCard = Static<typeof TravelrRepoCard>;

const TravelrInitiativeTree = obj({
	initiative: TravelrInitiative,
	workstreams: arr(TravelrWorkstream),
});
export type TravelrInitiativeTree = Static<typeof TravelrInitiativeTree>;

const TravelrStaleCounts = obj({ merged: int(), inactive: int(), drift: int() });

const TravelrStaleIssues = obj({
	staleIssueDays: int(),
	counts: TravelrStaleCounts,
	items: arr(TravelrIssue),
});
export type TravelrStaleIssues = Static<typeof TravelrStaleIssues>;

const TravelrProposal = obj({
	id: str(),
	kind: str(),
	repo: str(),
	issueNumber: int(),
	issueHref: str(),
	issueTitle: str(),
	staleReason: str(),
	evidence: nullable(TravelrSource),
	draftLines: str(),
});

const TravelrProposals = obj({
	items: arr(TravelrProposal),
});
export type TravelrProposals = Static<typeof TravelrProposals>;

/** All of Travelr's data as servr derives it. It stays on the server: a page gets the part that it asks for. */
export const Travelr = obj({
	summary: TravelrSummary,
	sessions: arr(TravelrSession),
	initiatives: arr(TravelrInitiativeTree),
	repos: arr(TravelrRepoCard),
	stale: TravelrStaleIssues,
	proposals: TravelrProposals,
});
export type Travelr = Static<typeof Travelr>;

/** What servr's program says of the data: nothing new, or all of it. */
export const TravelrRead = union([
	obj({ kind: lit("same") }),
	obj({ kind: lit("read"), revision: str(), read: Travelr }),
]);

/** How the last read went. `failure`: it failed, and what shows is of `at`. */
export const ReadState = union([
	obj({ kind: lit("reading") }),
	obj({ kind: lit("failed"), failure: Failure }),
	obj({ kind: lit("read"), at: EpochMs, failure: nullable(Failure) }),
]);
export type ReadState = Static<typeof ReadState>;

/** Everything the Travelr overview needs on its first paint, sent in one hold answer. */
const TravelrFirstView = obj({
	summary: TravelrSummary,
	stale: TravelrStaleIssues,
	proposals: TravelrProposals,
	leadInitiative: nullable(TravelrInitiativeTree),
});
export type TravelrFirstView = Static<typeof TravelrFirstView>;

/** Travelr's first-view state and on-demand reads, for owners only. Read while a page holds this. */
export const TravelrOverview = servrPlugin.remote("travelr", {
	version: 2,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { read: ReadState, overview: nullable(TravelrFirstView) },
	methods: {
		/** Reads the data again; the answer comes when the state has it. */
		refresh: method(),
		/** One page of sessions after `cursor` (or from the start), matching `/api/v1/travelr/sessions`. */
		sessions: method(nullable(str()), nullable(TravelrSessionPage)),
		/** One repository card, or `null` when absent. */
		repo: method(str(), nullable(TravelrRepoCard)),
		/** One initiative path tree, or `null` when absent. */
		initiative: method(str(), nullable(TravelrInitiativeTree)),
	},
});
