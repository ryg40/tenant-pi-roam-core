// The texts of the list "By work" and of the story of a workstream, in English and German.

import { type EpochMs, formatTime } from "@earendil-works/pi-roam/v1";
import type { OutOfStory } from "./issue-rows.ts";
import type { Workstream } from "./travelr.ts";

type Stage = Workstream["stage"];

const DATE: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };

const STAGE_EN: Readonly<Record<Stage, string>> = {
	idea: "Idea",
	planned: "Planned",
	"in progress": "In progress",
	merged: "Merged",
	released: "Released",
	parked: "Parked",
	dropped: "Dropped",
};

const STAGE_DE: Readonly<Record<Stage, string>> = {
	idea: "Idee",
	planned: "Geplant",
	"in progress": "In Arbeit",
	merged: "Zusammengeführt",
	released: "Veröffentlicht",
	parked: "Zurückgestellt",
	dropped: "Verworfen",
};

/** English. */
export const workEn = {
	listedBy: (by: "repository" | "work"): string => (by === "work" ? "By work" : "By repository"),
	workOld: (at: EpochMs) => `This list of Travelr is old: it is from ${formatTime(at, DATE)}.`,
	workStage: (stage: Stage) => STAGE_EN[stage],
	withoutStory: (count: number) =>
		count === 0 ? "No finished work without a story" : `${count} finished without a story`,
	oneStory: "One story…",
	storyFor: (title: string) => `One story for ${title}`,
	storyOf: (title: string) => `Story for: ${title}`,
	storyIssues: (count: number) =>
		count === 0
			? "No issue goes into this story"
			: count === 1
				? "1 finished issue goes into this story"
				: `${count} finished issues go into this story`,
	storyOut: "Stays out",
	outWhy: (why: OutOfStory["why"], ticket: string): string =>
		({ open: "still open", pair: `keeps its ticket ${ticket}`, jira: `Jira has ${ticket} for it` })[why],
	submitStory: (issues: readonly string[]) =>
		issues.length === 0
			? "No issue goes into this story."
			: `The ticket gets a link to each of its issues: ${issues.join(", ")}. The issues get nothing.`,
	unstoryAsk: (key: string) => `Unlink ${key}? The ticket stays, and its issues keep it.`,
};

/** German. */
export const workDe: typeof workEn = {
	listedBy: (by) => (by === "work" ? "Nach Arbeit" : "Nach Repository"),
	workOld: (at) => `Diese Liste von Travelr ist alt: Sie ist vom ${formatTime(at, DATE)}.`,
	workStage: (stage) => STAGE_DE[stage],
	withoutStory: (count) => (count === 0 ? "Keine fertige Arbeit ohne Story" : `${count} fertig ohne Story`),
	oneStory: "Eine Story…",
	storyFor: (title) => `Eine Story für ${title}`,
	storyOf: (title) => `Story für: ${title}`,
	storyIssues: (count) =>
		count === 0
			? "In diese Story kommt kein Issue"
			: count === 1
				? "In diese Story kommt 1 fertiges Issue"
				: `In diese Story kommen ${count} fertige Issues`,
	storyOut: "Bleibt draußen",
	outWhy: (why, ticket) =>
		({ open: "noch offen", pair: `behält sein Ticket ${ticket}`, jira: `Jira hat dafür ${ticket}` })[why],
	submitStory: (issues) =>
		issues.length === 0
			? "In diese Story kommt kein Issue."
			: `Das Ticket bekommt einen Link zu jedem seiner Issues: ${issues.join(", ")}. Die Issues bekommen nichts.`,
	unstoryAsk: (key) => `${key} trennen? Das Ticket bleibt, und seine Issues behalten es.`,
};
