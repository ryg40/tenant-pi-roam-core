// The texts of the sheet that brings issues to Jira one after the other, and of the steps after a ticket is there, in
// English and German.

import { type EpochMs, formatTime } from "@earendil-works/pi-roam/v1";
import type { Step, Steps, Why } from "./own.ts";

type Stands = Extract<Step, { kind: "stands" }>["why"];

const SECOND: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "medium" };
const until = (time: number) => formatTime(time as EpochMs, SECOND);

const STANDS_EN: Readonly<Record<Stands, string>> = {
	"no-way": "Jira has no way from there to a status for finished work.",
	ways: "Jira has more than one way from there, and each has its own rules.",
	rights: "The account of the key may not move it.",
	goal: "The project has more than one status for finished work. Choose one in the settings of the Jira board.",
};

const STANDS_DE: Readonly<Record<Stands, string>> = {
	"no-way": "Jira hat von dort keinen Weg in einen Status für fertige Arbeit.",
	ways: "Jira hat von dort mehr als einen Weg, und jeder hat eigene Regeln.",
	rights: "Das Konto des Schlüssels darf es nicht verschieben.",
	goal: "Das Projekt hat mehr als einen Status für fertige Arbeit. Wähle einen in den Einstellungen des Jira-Boards.",
};

/**
 * Whether a step can have happened although it failed: a proxy can answer that the other side has a problem after that
 * side did it. Of any other failure only the try is known: one before it, with a lost answer, can have done it.
 */
const isPerhaps = (why: Why | undefined) => why === "lost" || why === "server";

/** English. */
export const sheetEn = {
	toJiraTitle: "To Jira",
	oneOf: (at: number, count: number) => `Ticket ${at} of ${count}`,
	allThrough: "All through",
	throughCount: (done: number, skipped: number) =>
		`${done === 1 ? "1 ticket is" : `${done} tickets are`} there now. ${skipped} skipped.`,
	forAll: "For all tickets",
	project: "Project",
	epic: "Epic",
	sprint: "Sprint",
	noneOf: "None",
	noEpic: "No epic",
	epicFixed:
		'The settings of the Jira board give each new ticket an epic, so there is no "None" here. You can choose another one.',
	noEpicHere: (type: string) => `In Jira a ${type} has no epic, so this ticket gets none.`,
	alsoFilled: (fields: string) => `The settings of the Jira board also fill in: ${fields}`,
	onlyNew: "The epic and the sprint are for new tickets. This ticket keeps its own.",
	looking: "Looking in Jira for a ticket that is there already…",
	lookFailed: "Jira can't say now whether there is a ticket already. Try again, or choose above what to do.",
	chooseOne: "Choose…",
	noSprint: "No sprint",
	withComment: "With a comment",
	endAs: "New tickets end as",
	endDone: "Done",
	endStay: "Not moved",
	comment: "Write the ticket below the issue as a comment too",
	noPlans: "The epics and sprints can't be read.",
	typeOrLink: "Type, or a ticket that is there",
	newOne: (type: string) => `New: ${type}`,
	otherTicket: "Another ticket…",
	proposedWhy: (key: string) =>
		`${key} is the ticket that Jira has for it: by a web link to the issue, or because the issue names it.`,
	text: "Text",
	skip: "Skip",
	isOpen: "Open",
	openStays: "This issue is open, so its ticket is not moved.",
	notMade: "No ticket was made.",
	isThere: (key: string) => `${key} is there.`,
	skipped: "Skipped",
	madeOne: (key: string) => `${key} was made`,
	linkedOne: (key: string) => `Linked to ${key}`,
	foundOne: (key: string) => `The ticket is there: ${key}. Its steps are still to do.`,
	before: "Before this one",
	finishIt: "Finish it",
	leaveIt: "Leave it, next one",
	lostHere: (time: number) =>
		`Jira gave no answer. The ticket can be there, so nothing more goes out before a look in Jira. Until ${until(time)} a look can find the ticket, but it can't say that there is none. You can close this: the draft stays.`,
	lostElsewhere:
		"The answer for an earlier draft with the same issue or workstream was lost, so go on with that draft: a new ticket here could be a second one.",
	toDrafts: "Open the drafts",
	forMove: "Jira needs this for the move to Done",
	stepFailed: (step: keyof Steps, why: Why | undefined, issue = "an issue") =>
		isPerhaps(why)
			? {
					move: "The ticket is perhaps not moved to Done.",
					link: `The web link to ${issue} is perhaps missing.`,
					comment: `The comment at ${issue} is perhaps missing.`,
				}[step]
			: {
					move: "This try did not move the ticket to Done.",
					link: `This try did not write the web link to ${issue}.`,
					comment: `This try did not write the comment at ${issue}.`,
				}[step],
	notInSprint: (why: Why): string =>
		why === "lost"
			? "The ticket is perhaps not in the sprint. Look in Jira, and put it there."
			: "The ticket is not in the sprint. You can put it there in Jira.",
	stands: (status: string, why: Stands) => `The ticket stands in "${status}". ${STANDS_EN[why]}`,
	needs: (status: string) => `The ticket stands in "${status}". Jira needs an answer for the move.`,
};

/** German. */
export const sheetDe: typeof sheetEn = {
	toJiraTitle: "Nach Jira",
	oneOf: (at, count) => `Ticket ${at} von ${count}`,
	allThrough: "Alle durch",
	throughCount: (done, skipped) =>
		`${done === 1 ? "1 Ticket ist" : `${done} Tickets sind`} jetzt da. ${skipped} übersprungen.`,
	forAll: "Für alle Tickets",
	project: "Projekt",
	epic: "Epic",
	sprint: "Sprint",
	noneOf: "Ohne",
	noEpic: "Ohne Epic",
	epicFixed:
		"Die Einstellungen des Jira-Boards geben jedem neuen Ticket ein Epic, darum steht „Ohne“ hier nicht. Du kannst ein anderes wählen.",
	noEpicHere: (type) => `In Jira hat ein Ticket der Art ${type} kein Epic. Dieses Ticket bekommt also keines.`,
	alsoFilled: (fields) => `Die Einstellungen des Jira-Boards füllen auch aus: ${fields}`,
	onlyNew: "Das Epic und der Sprint gelten für neue Tickets. Dieses Ticket behält seine eigenen.",
	looking: "In Jira wird nach einem Ticket gesucht, das schon da ist…",
	lookFailed:
		"Jira kann gerade nicht sagen, ob es schon ein Ticket gibt. Versuche es noch einmal, oder wähle oben, was geschehen soll.",
	chooseOne: "Wählen…",
	noSprint: "Ohne Sprint",
	withComment: "Mit Kommentar",
	endAs: "Neue Tickets enden als",
	endDone: "Fertig",
	endStay: "Nicht verschoben",
	comment: "Das Ticket auch als Kommentar unter das Issue schreiben",
	noPlans: "Die Epics und Sprints sind nicht lesbar.",
	typeOrLink: "Art, oder ein Ticket, das schon da ist",
	newOne: (type) => `Neu: ${type}`,
	otherTicket: "Anderes Ticket…",
	proposedWhy: (key) =>
		`${key} ist das Ticket, das Jira dafür hat: durch einen Weblink zum Issue, oder weil das Issue es nennt.`,
	text: "Text",
	skip: "Überspringen",
	isOpen: "Offen",
	openStays: "Dieses Issue ist offen, darum wird sein Ticket nicht verschoben.",
	notMade: "Es wurde kein Ticket angelegt.",
	isThere: (key) => `${key} ist da.`,
	skipped: "Übersprungen",
	madeOne: (key) => `${key} wurde angelegt`,
	linkedOne: (key) => `Mit ${key} verknüpft`,
	foundOne: (key) => `Das Ticket ist da: ${key}. Seine Schritte fehlen noch.`,
	before: "Vor diesem",
	finishIt: "Fertig machen",
	leaveIt: "So lassen, weiter",
	lostHere: (time) =>
		`Jira hat nicht geantwortet. Das Ticket kann da sein, darum geht vor einem Blick in Jira nichts mehr hinaus. Bis ${until(time)} kann ein Blick das Ticket finden, aber nicht sagen, dass es keines gibt. Du kannst das hier schließen: Der Entwurf bleibt.`,
	lostElsewhere:
		"Zu einem früheren Entwurf mit demselben Issue oder Arbeitsstrang ging die Antwort verloren, also mach mit ihm weiter: Ein neues Ticket hier könnte ein zweites sein.",
	toDrafts: "Entwürfe öffnen",
	forMove: "Das braucht Jira, um auf fertig zu setzen",
	stepFailed: (step, why, issue = "einem Issue") =>
		isPerhaps(why)
			? {
					move: "Das Ticket ist vielleicht nicht auf fertig gesetzt.",
					link: `Der Weblink zu ${issue} fehlt vielleicht.`,
					comment: `Der Kommentar bei ${issue} fehlt vielleicht.`,
				}[step]
			: {
					move: "Dieser Versuch hat das Ticket nicht auf fertig gesetzt.",
					link: `Dieser Versuch hat den Weblink zu ${issue} nicht geschrieben.`,
					comment: `Dieser Versuch hat den Kommentar bei ${issue} nicht geschrieben.`,
				}[step],
	notInSprint: (why) =>
		why === "lost"
			? "Das Ticket ist vielleicht nicht im Sprint. Sieh in Jira nach, und lege es dort hinein."
			: "Das Ticket ist nicht im Sprint. Du kannst es in Jira hineinlegen.",
	stands: (status, why) => `Das Ticket steht in „${status}“. ${STANDS_DE[why]}`,
	needs: (status) => `Das Ticket steht in „${status}“. Jira braucht für den Wechsel eine Antwort.`,
};
