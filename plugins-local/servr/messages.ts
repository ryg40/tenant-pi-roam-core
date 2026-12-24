// The texts of both pages, and how they write a time.

import { formatTime } from "@earendil-works/pi-roam/v1";
import type { Why } from "./own.ts";
import { servrPlugin } from "./plugin.ts";
import type { Hit, InitiativeHead, Stage, Stale } from "./travelr-own.ts";
import type { Decision, Item, Mode, Outcome, WalkrRow } from "./walkr-own.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const DATE: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };

const WHY: Readonly<Record<Why, string>> = {
	config: "The configuration of servr can't be read.",
	"no-program": "A program is missing:",
	timeout: "The computer that holds the data of servr did not answer in time.",
	connection: "No connection to the computer that holds the data of servr.",
	failed: "The program that asks servr ended with an error.",
	unreadable: "The answer is not one that this plugin can read.",
	"too-large": "The answer is too large.",
	"no-servr":
		"servr is not on the computer that holds its data. If it is, name its folder in tenant.servr.json (key servr).",
	"old-servr": "The version of servr or Walkr there does not fit this plugin.",
	"no-data": "Travelr has no data yet: no session is processed.",
	"bad-data": "servr can't read the data of Travelr.",
	"no-walkr": "Walkr or Node is not on the computer that holds the data of servr.",
	"walkr-closed": "The live server of Walkr does not answer.",
	refused: "Walkr refused this.",
	gone: "Walkr does not have this session or page.",
	busy: "An answer to this session is on its way.",
};

const STAGE: Readonly<Record<Stage, string>> = {
	idea: "Idea",
	planned: "Planned",
	"in progress": "In progress",
	merged: "Merged",
	released: "Released",
	parked: "Parked",
	dropped: "Dropped",
};

const STATE: Readonly<Record<NonNullable<InitiativeHead["state"]>, string>> = {
	moving: "Moving",
	still: "Still",
	"nearly done": "Nearly done",
	"just started": "Just started",
};

const HIT: Readonly<Record<Hit["kind"], string>> = {
	session: "Session",
	initiative: "Initiative",
	workstream: "Workstream",
	issue: "Issue",
	repo: "Repository",
	update: "Proposed update",
};

const NOT_READ: Readonly<Record<"no-token" | "no-tracker" | "not-read", string>> = {
	"no-token": "The issues are not read: no token.",
	"no-tracker": "The issues are not read: no tracker is set.",
	"not-read": "The issues are not read yet.",
};

const PHASE: Readonly<Record<WalkrRow["phase"], string>> = {
	waiting: "Waiting for you",
	agent: "Waiting for the agent",
	unreadable: "Not readable",
	closed: "Closed",
};

const DECISION: Readonly<Record<Decision, string>> = {
	accept: "Accept",
	submit: "Submit",
	"another-round": "Another round",
};

const ANSWERED: Readonly<Record<Decision, string>> = {
	accept: "You accepted it",
	submit: "You submitted it",
	"another-round": "You asked for another round",
};

const KIND: Readonly<Record<Item["kind"], string>> = { component: "Component", decision: "Decision", grill: "Grill" };

const TOLD: Readonly<Record<Exclude<Outcome, "saved">, string>> = {
	other: "Another answer was there first. Walkr keeps that one.",
	"not-held":
		"The answer of Walkr got lost, and Walkr does not have what you sent. It can still arrive. If nothing changes here in a minute, send it again.",
	unknown:
		"The answer of Walkr got lost, and Walkr can't be asked now. This page shows what it holds after the next read.",
};

const HOLDS: Readonly<Record<"yours" | "other" | "none", string>> = {
	yours: "your answer.",
	other: "another answer.",
	none: "no answer. Yours is still here.",
};

/** `count` with its word. */
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** How long, in the largest unit. */
function age(ms: number): string {
	if (ms < MINUTE) return "<1m";
	if (ms < HOUR) return `${Math.floor(ms / MINUTE)}m`;
	if (ms < 2 * DAY) return `${Math.floor(ms / HOUR)}h`;
	return `${Math.floor(ms / DAY)}d`;
}

const time = (at: number) => formatTime(at, DATE);

/** The plugin's texts. */
export const messages = servrPlugin.messages({
	en: {
		travelr: "Travelr",
		walkr: "Walkr",
		walkrWaiting: (count: number | null) =>
			count === null
				? "Walkr: not known how many sessions wait for you"
				: `Walkr: ${plural(count, "session")} ${count === 1 ? "waits" : "wait"} for you`,
		sections: "Sections",
		reading: "Reading the data of servr…",
		offline: "No connection to Pi. The page comes back with the connection.",
		notRead: "The data can't be read",
		old: (at: number) => `The last read failed. This is of ${time(at)}.`,
		failure: (why: Why, detail: string) => (detail === "" ? WHY[why] : `${WHY[why]} ${detail}`),
		retry: "Try again",
		refresh: "Read again",
		readAt: (at: number) => `Read ${formatTime(at)}`,
		noTime: "no time",
		time,
		ago: (ms: number) => `${age(ms)} ago`,
		untitled: "No title",
		noSignIn: "Sign in to see this page.",

		dataOf: "Data of",
		dataOld: (at: number) => `This data is old: servr wrote it on ${time(at)} and nothing since then.`,
		dataNoTime: "This data does not say when servr wrote it.",
		listMoved: "The list of sessions changed. Open the page again.",
		search: "Search all of Travelr",
		clear: "Clear the search",
		searching: "Searching…",
		noneFound: "Nothing found",
		found: (total: number, shown: number) =>
			total > shown ? `${total} found, the first ${shown} show` : `${total} found`,
		hit: (kind: Hit["kind"]) => HIT[kind],
		source: "Source",
		sessions: "Sessions",
		failedCount: (count: number) => `${plural(count, "update")} failed`,
		workstreams: "Workstreams",
		issueCount: (count: number) => plural(count, "issue"),
		staleIssues: "Stale issues",
		staleCount: (merged: number, quiet: number, drift: number) =>
			`${merged} merged, ${quiet} quiet, ${drift} with old text`,
		updates: "Proposed updates",
		readOnly: "Only to read",
		initiatives: "Initiatives",
		initiativeState: (state: NonNullable<InitiativeHead["state"]>) => STATE[state],
		repos: (count: number) => plural(count, "repository", "repositories"),
		noRepos: "Travelr has no repository yet.",
		lastSessions: "Last sessions",
		lastSession: "Last session",
		noSessionsYet: "Travelr has no session yet.",
		older: (count: number) => `Show older sessions (${count})`,
		sessionFailed: "The update of this session failed.",
		noOutcome: "No outcome recorded.",
		updateFailed: "Update failed",
		lastFailed: (outcome: string) => `The update of the last session failed. ${outcome}`,
		noSessionSince: (at: number) => `No coordinator session since ${time(at)}.`,
		quiet: "Quiet",
		active: "Active",
		workCount: (count: number) => plural(count, "workstream"),
		noWork: "No workstreams yet.",
		offTrack: (count: number) => `Parked and dropped (${count})`,
		stage: (stage: Stage) => STAGE[stage],
		stageCount: (stage: Stage, count: number) => `${count} ${STAGE[stage].toLowerCase()}`,
		landed: (landed: number, active: number) => `${landed} of ${active} landed`,
		latest: (title: string) => `Last: ${title}.`,
		milestone: "Milestone",
		noMilestone: "none recorded",
		next: "Next",
		issues: (count: number, stale: number) => plural(count, "issue") + (stale === 0 ? "" : `, ${stale} stale`),
		unsortedIssues: "Issues of no workstream",
		issueOpen: "Open",
		issueClosed: "Closed",
		changed: (day: string) => `Changed ${day}`,
		comments: (count: number) => plural(count, "comment"),
		proposedLink: "Proposed link",
		stale: (kind: Stale["kind"], days: number | null) => {
			switch (kind) {
				case "merged":
					return "Stale: merged";
				case "drift":
					return "Stale: old text";
				case "inactive":
					return days === null ? "Stale: quiet" : `Stale: quiet for ${days}d`;
			}
		},
		staleKind: (kind: Stale["kind"], count: number, days: number) => {
			switch (kind) {
				case "merged":
					return `Open, but the work is merged (${count})`;
				case "drift":
					return `The text no longer fits (${count})`;
				case "inactive":
					return `Quiet for ${days} days or more (${count})`;
			}
		},
		noStale: "No stale issue",
		issuesNotRead: (state: "no-token" | "no-tracker" | "not-read") => NOT_READ[state],
		issuesFailed: (error: string, at: number | null) =>
			`The last read of the issues failed${at === null ? "" : ` on ${time(at)}`}. ${error}`,
		issuesAt: (at: number) => `The issues are of ${time(at)}.`,
		issuesReadAgo: "Issues read",
		updatesNote: "Travelr proposes these updates of a tracker. This page sends none of them.",
		updateKind: (kind: string) => kind.slice(0, 1).toUpperCase() + kind.slice(1),
		noUpdates: "No proposed update",

		listed: "Sessions",
		archive: "Archive",
		restore: "Restore",
		archiveAsk: "Archive a session that is not closed?",
		noSessions: "No sessions. An agent starts one.",
		noArchived: "The archive is empty",
		phase: (phase: WalkrRow["phase"], count: number) => `${PHASE[phase]} (${count})`,
		more: (count: number) => `Show more (${count})`,
		new: "New",
		mode: (mode: Mode) => (mode === "compare" ? "Compare" : "Feedback"),
		round: (round: number) => `Round ${round}`,
		roundBefore: "The round before",
		answeredOf: (answered: number, asked: number) => `${answered} of ${asked} answered`,
		opening: "Opening…",
		left: "This page went away from its content.",
		cut: "The text is cut here.",
		zoom: "Size of the pages",
		clarifications: (count: number) => `Cleared up before (${count})`,
		layout: "How the options show",
		sideBySide: "Side by side",
		oneAtATime: "One at a time",
		recommended: "Recommended",
		pick: "Pick",
		picked: "Picked",
		pickedOption: (label: string) => `Picked: ${label}`,
		nothingPicked: "Nothing is picked.",
		noOptionFits: "No option fits",
		noneNeedsWords: "Write a note or a comment on what is missing.",
		commentOn: (label: string) => `Comment on ${label}`,
		comment: "Comment",
		ownAnswer: "Comment, or an answer of your own",
		note: "Note",
		noteTogether: "Note for all of them",
		yourAnswer: "Your answer",
		answerAt: (at: number | null) => (at === null ? "Your answer" : `Your answer of ${time(at)}`),
		nextRoundFrom: "A next round starts from",
		fromFeedback: "My pick and my comments",
		preview: "Preview",
		submit: "Submit",
		nextRound: "Next round",
		final: "The first answer is final.",
		notNow: "You can submit after the next good read.",
		askedRound: (from: string) => `You asked for a next round from: ${from}`,
		laterRound: (round: number) => `Open round ${round}`,
		noRoundYet: "The agent has not made the next round yet.",
		marks: (count: number) => `${plural(count, "mark")} on parts: only the page of servr shows them.`,
		agentWaiting: "Waiting for the agent to read your answer.",
		agentReceived: (at: number) => `The agent received your answer at ${time(at)}.`,
		agentOutcome: "What the agent did:",
		savedReading: "Walkr has your answer. The page reads it now.",
		unsent: "Not sent: Walkr does not hold these words of yours.",
		copy: (label: string) => `Copy: ${label}`,
		copied: "Copied",
		drop: "Delete these words",
		dropAsk: "Delete the words that Walkr does not hold?",
		pickOf: "Pick",
		groupHolds: "What Walkr holds of what you sent:",
		itemHolds: (title: string, holds: "yours" | "other" | "none") => `${title}: ${HOLDS[holds]}`,
		told: (outcome: Exclude<Outcome, "saved">) => TOLD[outcome],
		openItems: (open: number, all: number) => `${open} of ${plural(all, "item")} open`,
		itemKind: (kind: Item["kind"]) => KIND[kind],
		itemStatus: (status: "settled" | "skipped") => (status === "settled" ? "Settled" : "Skipped"),
		settled: "Settled:",
		under: (title: string) => `Under ${title}`,
		waitsForYou: "Waits for you",
		waitsForAgent: "Waits for the agent",
		answered: "Answered",
		answeredWith: (decision: Decision, at: number | null) =>
			at === null ? `${ANSWERED[decision]}.` : `${ANSWERED[decision]} at ${time(at)}.`,
		decision: (decision: Decision) => DECISION[decision],
		withOthers: "Send with the others",
		submitTogether: (count: number) => `Submit together (${count})`,
		expand: "Expand",
		expanding: "The agent writes more of this.",
		earlierRound: (round: number) => `Round ${round}, answered`,
	},
});
