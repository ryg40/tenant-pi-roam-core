// The texts of the list of issues, of the place that they come from, and of the sheet of one issue, in English and German.

import { type EpochMs, formatTime } from "@earendil-works/pi-roam/v1";
import type { Looking } from "./hold.ts";
import type { UnderKey } from "./jira-board.ts";
import type { Place } from "./own.ts";

type Away = Exclude<UnderKey["kind"], "ticket">;
type NoPlace = Extract<Place, { kind: "none" }>["why"];

const DAY: Intl.DateTimeFormatOptions = { dateStyle: "medium" };
const DATE: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };

const NO_PLACE_EN: Readonly<Record<NoPlace, string>> = {
	"no-folder": "This folder is not on the computer of the Pi.",
	"no-repository": "This folder is in no Git repository.",
	"no-origin": "The repository of this folder has no origin at a tracker.",
	unreadable: "The Git files of this folder can't be read.",
};

const NO_PLACE_DE: Readonly<Record<NoPlace, string>> = {
	"no-folder": "Diesen Ordner gibt es auf dem Computer des Pi nicht.",
	"no-repository": "Dieser Ordner liegt in keinem Git-Repository.",
	"no-origin": "Das Repository dieses Ordners hat keinen Ursprung bei einem Tracker.",
	unreadable: "Die Git-Dateien dieses Ordners sind nicht lesbar.",
};

/** English. */
export const issuesEn = {
	noTicketYet: "What has no ticket yet",
	repository: "Repository",
	allRepositories: "All repositories",
	noPlace: "No repository yet",
	noPlaceHow:
		"The page shows the repositories of the spaces of your window, and those with a ticket. Name another one.",
	noIssues: "No issue in this time",
	noMatch: "No issue fits these filters",
	cut: "A tracker has more issues. The page shows its newest ones.",
	chooseAll: (count: number) => `Choose all ${count}`,
	ticketFilter: "Ticket",
	ofTicket: (which: Looking["ticket"]) =>
		({ none: "No ticket", has: "Has a ticket", differs: "Not the same state", all: "With and without ticket" })[
			which
		],
	stateFilter: "State",
	ofState: (which: Looking["state"]) => ({ finished: "Finished", open: "Open", both: "Finished and open" })[which],
	daysFilter: "Finished in the last",
	lastDays: (days: number) => `Last ${days} days`,
	// 0: the time is not known.
	finishedOn: (at: EpochMs) => (at === 0 ? "Finished" : `Finished ${formatTime(at, DAY)}`),
	openFor: (days: number) => (days < 1 ? "Opened today" : days === 1 ? "Open for 1 day" : `Open for ${days} days`),
	ticketsUnread: "Jira can't say now which issues have a ticket.",
	inJira: (key: string) => `Jira has ${key} for it`,
	away: (why: Away): string =>
		why === "not-ticked" ? "Its ticket is not in a ticked project" : "Jira does not show its ticket",
	differs: (which: "finished" | "open"): string =>
		which === "finished" ? "The issue is finished, its ticket is not." : "The ticket is done, its issue is open.",
	moveNow: "Move ticket to Done",
	moveWhat: (key: string) => `Move ticket ${key} to Done`,
	ticketDots: "Ticket…",
	ticketFor: (number: number) => `Ticket for issue ${number}`,
	toJira: "To Jira…",
	linkTo: (key: string) => `Link to ${key}`,
	take: (key: string) => `Choose ${key}`,
	issues: "Issues",
	other: "Another folder or repository…",
	otherTitle: "Another folder or repository",
	otherWhat: "A full path on the computer of the Pi, or a repository as host/owner/name",
	open: "Open",
	placeWhy: (why: NoPlace) => NO_PLACE_EN[why],
	filter: "Filter by number, title or label",
	clear: "Clear",
	choose: (number: number, title: string) => `Choose issue ${number}: ${title}`,
	chosen: (count: number) => `${count} chosen`,
	opened: (at: EpochMs) => `Opened ${formatTime(at, DATE)}`,
	makeDrafts: (count: number) => (count === 1 ? "Make a draft" : `Make ${count} drafts`),
	nextIssue: "Next issue",
	previousIssue: "Previous issue",
	nowhere: "This session works in no folder",
	linkTitle: (number: number) => `Ticket for issue ${number}`,
	search: "Search in Jira by key or text",
	likely: "Perhaps the same",
	noLikely: "No ticket has words of this title",
	found: "Found",
	notFound: "No ticket found",
	linkedBy: (by: string, at: EpochMs) => `Linked${by === "" ? "" : ` by ${by}`}, ${formatTime(at, DATE)}`,
	madeBy: (by: string, at: EpochMs) => `Made here${by === "" ? "" : ` by ${by}`}, ${formatTime(at, DATE)}`,
	unlink: "Unlink",
	unlinkAsk: (key: string) => `Unlink ${key}? The ticket and the issue stay.`,
	tellTitle: "Write the link there too",
	tellWhat: "Nothing is written until you press.",
	tellJira: (key: string) => `Link to the issue at ${key}`,
	tellTracker: (number: number) => `Comment at issue ${number}`,
	write: "Write",
	written: "Written",
};

/** German. */
export const issuesDe: typeof issuesEn = {
	noTicketYet: "Was noch kein Ticket hat",
	repository: "Repository",
	allRepositories: "Alle Repositorys",
	noPlace: "Noch kein Repository",
	noPlaceHow:
		"Die Seite zeigt die Repositorys der Bereiche deines Fensters und die mit einem Ticket. Nenne ein anderes.",
	noIssues: "Kein Issue in dieser Zeit",
	noMatch: "Kein Issue passt zu diesen Filtern",
	cut: "Ein Tracker hat mehr Issues. Die Seite zeigt seine neuesten.",
	chooseAll: (count) => `Alle ${count} wählen`,
	ticketFilter: "Ticket",
	ofTicket: (which) =>
		({ none: "Kein Ticket", has: "Hat ein Ticket", differs: "Nicht derselbe Stand", all: "Mit und ohne Ticket" })[
			which
		],
	stateFilter: "Stand",
	ofState: (which) => ({ finished: "Fertig", open: "Offen", both: "Fertig und offen" })[which],
	daysFilter: "Fertig in den letzten",
	lastDays: (days) => `Letzte ${days} Tage`,
	finishedOn: (at) => (at === 0 ? "Fertig" : `Fertig am ${formatTime(at, DAY)}`),
	openFor: (days) => (days < 1 ? "Heute eröffnet" : days === 1 ? "Seit 1 Tag offen" : `Seit ${days} Tagen offen`),
	ticketsUnread: "Jira kann gerade nicht sagen, welche Issues ein Ticket haben.",
	inJira: (key) => `Jira hat dafür ${key}`,
	away: (why) =>
		why === "not-ticked" ? "Sein Ticket liegt in keinem angehakten Projekt" : "Jira zeigt sein Ticket nicht",
	differs: (which) =>
		which === "finished"
			? "Das Issue ist fertig, sein Ticket nicht."
			: "Das Ticket ist fertig, sein Issue ist offen.",
	moveNow: "Ticket auf fertig setzen",
	moveWhat: (key) => `Ticket ${key} auf fertig setzen`,
	ticketDots: "Ticket…",
	ticketFor: (number) => `Ticket für Issue ${number}`,
	toJira: "Nach Jira…",
	linkTo: (key) => `Mit ${key} verknüpfen`,
	take: (key) => `${key} wählen`,
	issues: "Issues",
	other: "Anderer Ordner oder anderes Repository…",
	otherTitle: "Anderer Ordner oder anderes Repository",
	otherWhat: "Ein ganzer Pfad auf dem Computer des Pi, oder ein Repository als host/besitzer/name",
	open: "Öffnen",
	placeWhy: (why) => NO_PLACE_DE[why],
	filter: "Nach Nummer, Titel oder Stichwort filtern",
	clear: "Leeren",
	choose: (number, title) => `Issue ${number} wählen: ${title}`,
	chosen: (count) => `${count} gewählt`,
	opened: (at) => `Eröffnet ${formatTime(at, DATE)}`,
	makeDrafts: (count) => (count === 1 ? "Entwurf anlegen" : `${count} Entwürfe anlegen`),
	nextIssue: "Nächstes Issue",
	previousIssue: "Voriges Issue",
	nowhere: "Diese Sitzung arbeitet in keinem Ordner",
	linkTitle: (number) => `Ticket für Issue ${number}`,
	search: "In Jira nach Schlüssel oder Text suchen",
	likely: "Vielleicht dasselbe",
	noLikely: "Kein Ticket hat Wörter dieses Titels",
	found: "Gefunden",
	notFound: "Kein Ticket gefunden",
	linkedBy: (by, at) => `Verknüpft${by === "" ? "" : ` von ${by}`}, ${formatTime(at, DATE)}`,
	madeBy: (by, at) => `Hier angelegt${by === "" ? "" : ` von ${by}`}, ${formatTime(at, DATE)}`,
	unlink: "Trennen",
	unlinkAsk: (key) => `${key} trennen? Das Ticket und das Issue bleiben.`,
	tellTitle: "Den Link auch dort schreiben",
	tellWhat: "Es wird nichts geschrieben, bis du drückst.",
	tellJira: (key) => `Link zum Issue bei ${key}`,
	tellTracker: (number) => `Kommentar bei Issue ${number}`,
	write: "Schreiben",
	written: "Geschrieben",
};
