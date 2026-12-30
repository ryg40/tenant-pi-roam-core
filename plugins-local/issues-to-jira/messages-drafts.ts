// The texts of the drafts, of a field and of the ticket card, in English and German.

import { type EpochMs, formatTime } from "@earendil-works/pi-roam/v1";
import type { Problem } from "./check.ts";
import type { Why } from "./own.ts";

const SECOND: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "medium" };
const DAY: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeZone: "UTC" };

/** A day as the reader writes it, and any other text as it is. */
const dayOf = (day: string) => (/^\d{4}-\d{2}-\d{2}$/.test(day) ? formatTime(Date.parse(day) as EpochMs, DAY) : day);

const until = (time: number) => formatTime(time as EpochMs, SECOND);

const PROBLEMS_EN: Readonly<Record<Problem["why"], (detail: string) => string>> = {
	needed: () => "Jira needs this.",
	"no-field": () => "This type of ticket does not have this field.",
	cannot: () => "This page can't fill in this field. Leave it empty, or make the ticket in Jira.",
	"not-allowed": (detail) => `Jira does not take: ${detail}`,
	"one-value": () => "This field takes one value.",
	"not-number": () => "This is not a number.",
	"not-date": () => "Write a day as 2027-01-31.",
	"not-time": () => "Write a day and a time as 2027-01-31T15:00.",
	"not-key": () => "Write the key of a ticket, for example DEMO-12.",
	"no-space": () => "A label has no space in it.",
	"too-long": (detail) => `This is too long. The most is ${detail}.`,
	"no-summary": () => "A ticket needs a title of one line.",
	"no-project": () => "Choose a project and a type.",
	"not-ticked": (detail) => `The project ${detail} is not ticked in the settings of the Jira board.`,
	"no-type": (detail) => `The project does not have this type. It has: ${detail}`,
};

const PROBLEMS_DE: Readonly<Record<Problem["why"], (detail: string) => string>> = {
	needed: () => "Jira braucht das.",
	"no-field": () => "Diese Art von Ticket hat dieses Feld nicht.",
	cannot: () => "Diese Seite kann das Feld nicht ausfüllen. Lass es leer, oder lege das Ticket in Jira an.",
	"not-allowed": (detail) => `Jira nimmt das nicht an: ${detail}`,
	"one-value": () => "Dieses Feld nimmt einen Wert.",
	"not-number": () => "Das ist keine Zahl.",
	"not-date": () => "Schreibe einen Tag so: 2027-01-31.",
	"not-time": () => "Schreibe Tag und Zeit so: 2027-01-31T15:00.",
	"not-key": () => "Schreibe den Schlüssel eines Tickets, zum Beispiel DEMO-12.",
	"no-space": () => "Ein Stichwort hat kein Leerzeichen.",
	"too-long": (detail) => `Das ist zu lang. Erlaubt sind ${detail}.`,
	"no-summary": () => "Ein Ticket braucht einen Titel in einer Zeile.",
	"no-project": () => "Wähle ein Projekt und eine Art.",
	"not-ticked": (detail) => `Das Projekt ${detail} ist in den Einstellungen des Jira-Boards nicht angehakt.`,
	"no-type": (detail) => `Das Projekt hat diese Art nicht. Es hat: ${detail}`,
};

const withName = (name: string, words: string) => (name === "" ? words : `${name}: ${words}`);

/** English. */
export const draftsEn = {
	problem: (why: Problem["why"], detail: string, name: string) => withName(name, PROBLEMS_EN[why](detail)),
	tickUse: "Write a draft for Jira",
	drafts: "Drafts",
	draftCount: (count: number) => `Drafts (${count})`,
	noDrafts: "No draft",
	noDraftsHow: "Choose issues in the list to make some.",
	draft: "Draft",
	missing: "Missing",
	unfold: "Show all",
	fold: "Show less",
	summary: "Title",
	edit: (label: string) => `Edit ${label}`,
	words: "Words with a space between them",
	none: "No value",
	markdown: "Markdown",
	people: "People",
	cannotFill: "This page can't fill in this field.",
	noText: (type: string) => `In Jira a ${type} has no description, so the text stays here.`,
	fromIssue: (number: number) => `From issue ${number}`,
	target: (project: string, type: string) => `${type} in ${project}`,
	targetLabel: "Project and type",
	chooseTarget: "Choose a project and a type",
	done: "Done",
	editDraft: "Edit",
	writeWords: "Let an agent write",
	writeWhat: (fields: string) =>
		`An agent in a private session without tools writes: ${fields}. The model gets the text of the issue.`,
	writing: "An agent writes…",
	sending: "Sending…",
	unknown: "Not known",
	unknownWhat: (time: number) =>
		`Jira gave no answer. The ticket can be there. Nothing is sent again before a look in Jira. Until ${until(time)} a look can find the ticket, but it can't say that there is none. If the look can't tell, look in Jira yourself. If the ticket is there, note its key, press "Remove" here, and then link the issue or the workstream to that key.`,
	triedWhat:
		'Nothing was sent. An earlier answer was lost, so the ticket can be there. Set up the first Jira and account again, or look in Jira yourself. If the ticket is there, note its key, press "Remove", and then link the issue or the workstream to that key.',
	look: "Look in Jira",
	drop: "Remove",
	dropAsk: "Remove this draft?",
	dropUnknownAsk:
		"Remove this draft? Its ticket can be in Jira, and nothing looks for it then: a new draft of the issue can make a second one. Look in Jira yourself first.",
	hide: "Hide",
	copy: "Copy",
	copyFailed: "The browser does not let this page copy. Copy the text from here.",
	copyText: "Draft as text",
	submit: "Send to Jira…",
	submitTitle: "Send to Jira",
	submitTo: "Jira",
	submitWhat: "The ticket gets a link to its issue. The issue gets nothing.",
	withSprint: "For a new ticket, Jira is asked to put it into the chosen sprint.",
	hints: "Jira does not get the hints in [brackets] that nobody filled in, nor a heading with only hints below it.",
	submitNow: "Make this ticket",
	submitting: "Jira makes the ticket. You can close this.",
	noWebLink: (why: Why, issue = "its issue") =>
		why === "lost"
			? `The ticket is there, but perhaps it has no link to ${issue}. You can write the link at the issue.`
			: `The ticket is there, but it has no link to ${issue}. You can write the link at the issue.`,
	field: "Field",
	value: "Value",
	notReady: (count: number) => (count === 1 ? "1 field to correct" : `${count} fields to correct`),
	priority: "Priority",
	day: dayOf,
};

/** German. */
export const draftsDe: typeof draftsEn = {
	problem: (why, detail, name) => withName(name, PROBLEMS_DE[why](detail)),
	tickUse: "Einen Entwurf für Jira schreiben",
	drafts: "Entwürfe",
	draftCount: (count) => `Entwürfe (${count})`,
	noDrafts: "Kein Entwurf",
	noDraftsHow: "Wähle in der Liste Issues, um welche anzulegen.",
	draft: "Entwurf",
	missing: "Fehlt",
	unfold: "Alles zeigen",
	fold: "Weniger zeigen",
	summary: "Titel",
	edit: (label) => `${label} ändern`,
	words: "Wörter mit Leerzeichen dazwischen",
	none: "Kein Wert",
	markdown: "Markdown",
	people: "Personen",
	cannotFill: "Diese Seite kann das Feld nicht ausfüllen.",
	noText: (type) => `In Jira hat ein Ticket der Art ${type} keine Beschreibung. Der Text bleibt also hier.`,
	fromIssue: (number) => `Aus Issue ${number}`,
	target: (project, type) => `${type} in ${project}`,
	targetLabel: "Projekt und Art",
	chooseTarget: "Projekt und Art wählen",
	done: "Fertig",
	editDraft: "Ändern",
	writeWords: "Einen Agenten schreiben lassen",
	writeWhat: (fields) =>
		`Ein Agent in einer privaten Sitzung ohne Werkzeuge schreibt: ${fields}. Das Modell bekommt den Text des Issues.`,
	writing: "Ein Agent schreibt…",
	sending: "Wird gesendet…",
	unknown: "Nicht bekannt",
	unknownWhat: (time) =>
		`Jira hat nicht geantwortet. Das Ticket kann da sein. Vor einem Blick in Jira wird nichts noch einmal gesendet. Bis ${until(time)} kann ein Blick das Ticket finden, aber nicht sagen, dass es keines gibt. Wenn der Blick es nicht klären kann, sieh selbst in Jira nach. Ist das Ticket da, notiere seinen Schlüssel, drücke hier „Entfernen“, und verknüpfe dann das Issue oder den Arbeitsstrang mit diesem Schlüssel.`,
	triedWhat:
		"Es wurde nichts gesendet. Eine frühere Antwort ging verloren, das Ticket kann also da sein. Richte wieder das erste Jira und Konto ein, oder sieh selbst in Jira nach. Ist das Ticket da, notiere seinen Schlüssel, drücke „Entfernen“, und verknüpfe dann das Issue oder den Arbeitsstrang mit diesem Schlüssel.",
	look: "In Jira nachsehen",
	drop: "Entfernen",
	dropAsk: "Diesen Entwurf entfernen?",
	dropUnknownAsk:
		"Diesen Entwurf entfernen? Sein Ticket kann in Jira sein, und dann sucht niemand mehr danach: Ein neuer Entwurf des Issues kann ein zweites anlegen. Sieh zuerst selbst in Jira nach.",
	hide: "Ausblenden",
	copy: "Kopieren",
	copyFailed: "Der Browser lässt diese Seite nicht kopieren. Kopiere den Text von hier.",
	copyText: "Entwurf als Text",
	submit: "An Jira senden…",
	submitTitle: "An Jira senden",
	submitTo: "Jira",
	submitWhat: "Das Ticket bekommt einen Link zu seinem Issue. Das Issue bekommt nichts.",
	withSprint: "Ein neues Ticket soll Jira in den gewählten Sprint legen.",
	hints: "Hinweise in [Klammern], die niemand ausgefüllt hat, bekommt Jira nicht, auch keine Überschrift mit nur Hinweisen darunter.",
	submitNow: "Dieses Ticket anlegen",
	submitting: "Jira legt das Ticket an. Du kannst das hier schließen.",
	noWebLink: (why, issue = "seinem Issue") =>
		why === "lost"
			? `Das Ticket ist da, hat aber vielleicht keinen Link zu ${issue}. Du kannst den Link beim Issue schreiben.`
			: `Das Ticket ist da, hat aber keinen Link zu ${issue}. Du kannst den Link beim Issue schreiben.`,
	field: "Feld",
	value: "Wert",
	notReady: (count) => (count === 1 ? "1 Feld ist zu berichtigen" : `${count} Felder sind zu berichtigen`),
	priority: "Priorität",
	day: dayOf,
};
