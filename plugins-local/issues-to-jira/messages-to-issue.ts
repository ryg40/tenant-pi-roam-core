// The texts of the part in the panel of a ticket, and of the dialog that makes an issue of it, in English and German.

import { type EpochMs, formatTime } from "@earendil-works/pi-roam/v1";
import type { TicketWords } from "./own.ts";
import type { Proposal } from "./proposal.ts";

const SECOND: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "medium" };

type Stays = Pick<TicketWords, "pictures" | "comments"> & { readonly labels: number };

/** `parts` as "a, b and c". */
const listed = (parts: readonly string[], and: string) =>
	parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} ${and} ${parts.at(-1)}`;

const counted = (count: number, one: string, many: string) =>
	count === 0 ? [] : [count === 1 ? `1 ${one}` : `${count} ${many}`];

/** English. */
export const toIssueEn = {
	inRepository: "In the repository",
	noIssueYet: "No issue yet.",
	issueOpen: "Open",
	issueClosed: "Closed",
	stateUnknown: "State not known",
	makeIssue: "Make an issue…",
	anotherIssue: "Another issue…",
	issueLost: (repository: string) => `Perhaps ${repository} has a new issue of this ticket. Nobody knows yet.`,
	lookDots: "Look for it…",
	issueMade: (issue: string, ticket: string) => `${issue} is made, and ${ticket} has a link to it.`,
	becomesIssue: (ticket: string) => `${ticket} becomes an issue`,
	hasIssue: (ticket: string, issues: readonly string[]) => `${ticket} has an issue already: ${issues.join(", ")}.`,
	chooseRepository: "Choose a repository",
	onlyPrivate: "Only a private repository can be chosen.",
	noPrivate:
		"No private repository to choose. The list has the repositories of the spaces of your window, and those that have an issue with a ticket.",
	isPrivate: "Private",
	isPublic: "Public: everyone on the internet can read it, so it can't be chosen",
	isUnproved: (why: string) => `Can't be chosen, because its tracker does not say that it is private. ${why}`,
	proposed: ({ because }: Proposal, name: string, project: string) =>
		because.kind === "pairs"
			? `Proposed: ${because.count} of ${because.all} issues with a ticket in ${project} are in ${name}.`
			: `Proposed: the ${{ label: "label", title: "title", text: "text" }[because.kind]} of the ticket names ${name}.`,
	proposedAway: ({ because }: Proposal, name: string) =>
		because.kind === "pairs"
			? `Most issues of this project are in ${name}, but it can't be chosen.`
			: `The ticket names ${name}, but it can't be chosen.`,
	notProposed: "Nothing in this ticket says where it belongs. Please choose.",
	whoReads: (repository: string) => `Everyone who can open ${repository} can read this issue.`,
	issueTitle: "Title",
	issueText: "Text",
	issueStays: ({ labels, pictures, comments }: Stays) =>
		`The issue gets the address of the ticket, and Jira gets a link to the issue. These stay in Jira: ${listed(
			[
				"mentions of people",
				"email addresses",
				...counted(labels, "label", "labels"),
				...counted(pictures, "picture or file", "pictures or files"),
				...counted(comments, "comment", "comments"),
			],
			"and",
		)}.`,
	makeThisIssue: "Make this issue",
	works: "Works…",
	noIssueMade: "No issue was made.",
	notKnown: "Not known",
	lostIssue: (host: string) =>
		`${host} gave no clear answer. Perhaps the issue is there, perhaps not. Nothing is sent again. You can close this and look later.`,
	issueOut: "Another page makes an issue of this ticket at this moment.",
	lookIn: (repository: string) => `Look in ${repository}`,
	issueEarly: (until: EpochMs) =>
		`It is not there yet, but it can still come. Look again after ${formatTime(until, SECOND)}.`,
	issueNone: "There is no such issue. You can make it now.",
	issueThere: (issue: string) => `${issue} is there.`,
};

/** German. */
export const toIssueDe: typeof toIssueEn = {
	inRepository: "Im Repository",
	noIssueYet: "Noch kein Issue.",
	issueOpen: "Offen",
	issueClosed: "Geschlossen",
	stateUnknown: "Stand nicht bekannt",
	makeIssue: "Issue anlegen…",
	anotherIssue: "Noch ein Issue…",
	issueLost: (repository) => `Vielleicht hat ${repository} ein neues Issue zu diesem Ticket. Noch weiß das niemand.`,
	lookDots: "Danach sehen…",
	issueMade: (issue, ticket) => `${issue} ist angelegt, und ${ticket} hat einen Link dorthin.`,
	becomesIssue: (ticket) => `${ticket} wird ein Issue`,
	hasIssue: (ticket, issues) => `${ticket} hat schon ein Issue: ${issues.join(", ")}.`,
	chooseRepository: "Repository wählen",
	onlyPrivate: "Nur ein privates Repository ist wählbar.",
	noPrivate:
		"Kein privates Repository zur Wahl. Die Liste hat die Repositorys der Bereiche deines Fensters und die, die ein Issue mit einem Ticket haben.",
	isPrivate: "Privat",
	isPublic: "Öffentlich: Jeder im Internet kann es lesen, darum ist es nicht wählbar",
	isUnproved: (why) => `Nicht wählbar, weil sein Tracker nicht sagt, dass es privat ist. ${why}`,
	proposed: ({ because }, name, project) =>
		because.kind === "pairs"
			? `Vorschlag: ${because.count} von ${because.all} Issues mit einem Ticket in ${project} liegen in ${name}.`
			: `Vorschlag: ${{ label: "Ein Stichwort", title: "Der Titel", text: "Der Text" }[because.kind]} des Tickets nennt ${name}.`,
	proposedAway: ({ because }, name) =>
		because.kind === "pairs"
			? `Die meisten Issues dieses Projekts liegen in ${name}, aber das ist nicht wählbar.`
			: `Das Ticket nennt ${name}, aber das ist nicht wählbar.`,
	notProposed: "Nichts in diesem Ticket sagt, wohin es gehört. Bitte wähle.",
	whoReads: (repository) => `Jeder, der ${repository} öffnen kann, kann dieses Issue lesen.`,
	issueTitle: "Titel",
	issueText: "Text",
	issueStays: ({ labels, pictures, comments }) =>
		`Das Issue bekommt die Adresse des Tickets, und Jira bekommt einen Link zum Issue. Das bleibt in Jira: ${listed(
			[
				"Erwähnungen von Personen",
				"E-Mail-Adressen",
				...counted(labels, "Stichwort", "Stichwörter"),
				...counted(pictures, "Bild oder Datei", "Bilder oder Dateien"),
				...counted(comments, "Kommentar", "Kommentare"),
			],
			"und",
		)}.`,
	makeThisIssue: "Dieses Issue anlegen",
	works: "Läuft…",
	noIssueMade: "Es wurde kein Issue angelegt.",
	notKnown: "Nicht bekannt",
	lostIssue: (host) =>
		`${host} hat nicht klar geantwortet. Vielleicht ist das Issue da, vielleicht nicht. Es wird nichts noch einmal gesendet. Du kannst das hier schließen und später nachsehen.`,
	issueOut: "Eine andere Seite legt gerade ein Issue zu diesem Ticket an.",
	lookIn: (repository) => `In ${repository} nachsehen`,
	issueEarly: (until) =>
		`Es ist noch nicht da, kann aber noch kommen. Sieh nach ${formatTime(until, SECOND)} wieder nach.`,
	issueNone: "Es gibt kein solches Issue. Du kannst es jetzt anlegen.",
	issueThere: (issue) => `${issue} ist da.`,
};
