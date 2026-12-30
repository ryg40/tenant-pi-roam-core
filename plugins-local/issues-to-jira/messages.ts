// The texts that people read, in English and German: here those that the whole plugin shares.

import { type EpochMs, formatTime } from "@earendil-works/pi-roam/v1";
import { draftsDe, draftsEn } from "./messages-drafts.ts";
import { issuesDe, issuesEn } from "./messages-issues.ts";
import { sheetDe, sheetEn } from "./messages-sheet.ts";
import { toDocumentDe, toDocumentEn } from "./messages-to-document.ts";
import { toIssueDe, toIssueEn } from "./messages-to-issue.ts";
import { workDe, workEn } from "./messages-work.ts";
import type { IssueWhy } from "./own.ts";
import { jiraPlugin } from "./plugin.ts";

const DATE: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };
const SECOND: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "medium" };

const WHY_EN: Readonly<Record<IssueWhy, string>> = {
	"board-off": 'The plugin "Jira board" is switched off.',
	"no-jira": "No Jira is set up.",
	"no-key": "The server does not have the variable with the key.",
	"no-tracker": "The file tenant.issues-to-jira.json names no tracker for this host.",
	"not-sent": "No connection. Nothing was sent.",
	lost: "The answer was lost. Nobody knows what the other side did.",
	redirect: "The address leads to another one. The key was not sent there.",
	"sign-in": "The key was refused. It ended, or it lacks a right.",
	rights: "The account of the key may not do this.",
	gone: "It is not there, or the account of the key may not see it.",
	busy: "There were too many requests. Wait a little.",
	refused: "It was refused.",
	server: "The other side has a problem now.",
	unreadable: "This plugin can't read the answer.",
	"no-way": "Jira has no way into this status.",
	"no-project": "Choose a project and a type.",
	"not-ticked": "This project is not ticked in the settings of the Jira board.",
	"no-type": "The project does not have this type of ticket.",
	"other-project": "It belongs to another project now.",
	person: "Jira does not know exactly one person with this name.",
	fields: "Jira would refuse this field, or needs it.",
	changed: "It changed since the page showed it. Look at it again.",
	"not-now":
		"Something works on this draft now, or another draft of the same issue is on its way or has a lost answer.",
	absent: "Jira has no ticket of this draft. You can send it again.",
	early: "It is not in Jira yet. It can still come.",
	unsure: 'The look can\'t tell if the ticket is there. Look in Jira yourself, then press "Remove" at the draft.',
	"other-account":
		"Another account is set up now, or an older version sent this. Only the same account can say that there is no ticket.",
	"other-site": "This belongs to another Jira than the one that is set up now.",
	many: "There are more entries than this plugin reads.",
	"no-write": "This draft has no text for an agent to fill in.",
	"no-model": "No agent answered. Set a default model in Settings, Session defaults, or write the text yourself.",
	answer: "The answer of the agent does not fit, so nothing changed.",
	stopped: "Pi Roam was stopped in the middle of it.",
	full: "There are too many drafts that are not finished. Remove some of them first.",
	linked: "The issue, or one that goes into this story, has a ticket.",
	"no-work":
		'The work of Travelr could not be read, so nothing was sent. Look if the plugin "Travelr and Walkr" is on and shows its data, then try again.',
	public: "The repository is public now, so nothing was sent.",
	unproved: "The tracker does not say that the repository is private, so nothing was sent.",
	"issue-out": "Another issue of this ticket is on its way, or nobody knows yet whether it is there.",
};

const WHY_DE: Readonly<Record<IssueWhy, string>> = {
	"board-off": "Das Plugin „Jira-Board“ ist ausgeschaltet.",
	"no-jira": "Es ist kein Jira eingerichtet.",
	"no-key": "Der Server hat die Variable mit dem Schlüssel nicht.",
	"no-tracker": "Die Datei tenant.issues-to-jira.json nennt keinen Tracker für diesen Host.",
	"not-sent": "Keine Verbindung. Es wurde nichts gesendet.",
	lost: "Die Antwort ging verloren. Niemand weiß, was die andere Seite getan hat.",
	redirect: "Die Adresse führt zu einer anderen. Der Schlüssel ging nicht dorthin.",
	"sign-in": "Der Schlüssel wurde abgelehnt. Er ist abgelaufen, oder ihm fehlt ein Recht.",
	rights: "Das Konto des Schlüssels darf das nicht.",
	gone: "Es ist nicht da, oder das Konto des Schlüssels darf es nicht sehen.",
	busy: "Es waren zu viele Anfragen. Warte ein wenig.",
	refused: "Es wurde abgelehnt.",
	server: "Die andere Seite hat gerade ein Problem.",
	unreadable: "Dieses Plugin kann die Antwort nicht lesen.",
	"no-way": "Jira hat keinen Weg in diesen Status.",
	"no-project": "Wähle ein Projekt und eine Art.",
	"not-ticked": "Dieses Projekt ist in den Einstellungen des Jira-Boards nicht angehakt.",
	"no-type": "Das Projekt hat diese Art von Ticket nicht.",
	"other-project": "Es gehört jetzt zu einem anderen Projekt.",
	person: "Jira kennt nicht genau eine Person mit diesem Namen.",
	fields: "Jira würde dieses Feld ablehnen, oder braucht es.",
	changed: "Es hat sich geändert, seit die Seite es gezeigt hat. Sieh es dir noch einmal an.",
	"not-now":
		"An diesem Entwurf wird gerade gearbeitet, oder ein anderer desselben Issues ist unterwegs oder hat eine verlorene Antwort.",
	absent: "Jira hat kein Ticket zu diesem Entwurf. Du kannst ihn noch einmal senden.",
	early: "Es ist noch nicht in Jira. Es kann noch kommen.",
	unsure:
		"Der Blick kann nicht klären, ob das Ticket da ist. Sieh selbst in Jira nach, und drücke dann beim Entwurf „Entfernen“.",
	"other-account":
		"Es ist jetzt ein anderes Konto eingerichtet, oder eine ältere Version hat das gesendet. Nur dasselbe Konto kann sagen, dass es kein Ticket gibt.",
	"other-site": "Das gehört zu einem anderen Jira als dem, das jetzt eingerichtet ist.",
	many: "Es gibt mehr Einträge, als dieses Plugin liest.",
	"no-write": "Dieser Entwurf hat keinen Text, den ein Agent ausfüllen könnte.",
	"no-model":
		"Kein Agent hat geantwortet. Lege in den Einstellungen unter „Session defaults“ ein Modell fest, oder schreibe den Text selbst.",
	answer: "Die Antwort des Agenten passt nicht. Es hat sich nichts geändert.",
	stopped: "Pi Roam wurde mittendrin angehalten.",
	full: "Es gibt zu viele Entwürfe, die nicht fertig sind. Entferne zuerst einige.",
	linked: "Das Issue, oder eines für diese Story, hat schon ein Ticket.",
	"no-work":
		"Die Arbeit von Travelr war nicht lesbar, darum wurde nichts gesendet. Sieh nach, ob das Plugin „Travelr and Walkr“ an ist und seine Daten zeigt, und versuche es dann noch einmal.",
	public: "Das Repository ist jetzt öffentlich, darum wurde nichts gesendet.",
	unproved: "Der Tracker sagt nicht, dass das Repository privat ist, darum wurde nichts gesendet.",
	"issue-out": "Ein anderes Issue zu diesem Ticket ist unterwegs, oder noch weiß niemand, ob es da ist.",
};

const withDetail = (words: string, detail: string) => (detail === "" ? words : `${words} (${detail})`);

/** Whether the tracker refused it, not Jira: `good` in `request.ts` puts its name first. */
const isOfTracker = (detail: string) => detail.startsWith("tracker ");

const second = (detail: string) => formatTime(Number(detail) as EpochMs, SECOND);

/** The plugin's texts. */
export const messages = jiraPlugin.messages({
	en: {
		title: "Issues to Jira",
		// The detail of `early` is the time from which a look counts.
		failure: (why: IssueWhy, detail: string) => {
			if (why === "early") return `${WHY_EN.early} Look again after ${second(detail)}.`;
			const hint =
				why === "gone" && isOfTracker(detail)
					? " For a private repository, tenant.issues-to-jira.json needs the name of the variable with the key."
					: "";
			return withDetail(`${WHY_EN[why]}${hint}`, detail);
		},
		offline: "No connection to Pi.",
		offlineOld: "No connection to Pi. What you see can be old.",
		reading: "Reading…",
		retry: "Try again",
		refresh: "Read again",
		readAt: (at: EpochMs) => `Read ${formatTime(at)}`,
		stale: (at: EpochMs) => `It can't be read now. This is from ${formatTime(at, DATE)}.`,
		cancel: "Cancel",
		save: "Save",
		close: "Close",
		demo: "Demo, no real Jira",
		boardOff: 'Switch on the plugin "Jira board" to send tickets. Until then you can make drafts and copy them.',
		boardMissing: "Set up Jira in the Jira board to send tickets. Until then you can make drafts and copy them.",
		boardUnreadable: "The configuration of the Jira board has a mistake. Correct it to send tickets.",
		boardNoKey: (variable: string) =>
			`The server does not have the variable ${variable} with the key of Jira. Set it to send tickets.`,
		boardNoProject: "Tick a project in the settings of the Jira board to send tickets.",
		boardSettings: "Open the settings of the Jira board",
		plugins: "Open the plugins",
		badSetup:
			"There is a mistake in tenant.issues-to-jira.json, so its trackers are not used. The command pi-roam config check names the place.",
		unused: "Your file tenant.issues-to-jira.json has parts that are not used any more",
		unusedJira:
			'"jira": the way to Jira belongs to the Jira board now. Set it up in tenant.jira-board.json, with the name of the variable that has the key. The way over an MCP server is gone.',
		unusedTemplates:
			'"templates" (with "write"): the text of a ticket now comes from the settings of the Jira board, and so do the values of its fields. Copy there what you want to keep.',
		unusedEnd: "Then take these parts out of the file. Your drafts and links stay.",
		...issuesEn,
		...draftsEn,
		...sheetEn,
		...workEn,
		...toIssueEn,
		...toDocumentEn,
	},
	de: {
		title: "Issues nach Jira",
		failure: (why: IssueWhy, detail: string) => {
			if (why === "early") return `${WHY_DE.early} Sieh nach ${second(detail)} wieder nach.`;
			const hint =
				why === "gone" && isOfTracker(detail)
					? " Für ein privates Repository braucht tenant.issues-to-jira.json den Namen der Variable mit dem Schlüssel."
					: "";
			return withDetail(`${WHY_DE[why]}${hint}`, detail);
		},
		offline: "Keine Verbindung zu Pi.",
		offlineOld: "Keine Verbindung zu Pi. Was du siehst, kann alt sein.",
		reading: "Wird gelesen…",
		retry: "Noch einmal versuchen",
		refresh: "Neu lesen",
		readAt: (at: EpochMs) => `Gelesen ${formatTime(at)}`,
		stale: (at: EpochMs) => `Das kann gerade nicht gelesen werden. Dies ist der Stand von ${formatTime(at, DATE)}.`,
		cancel: "Abbrechen",
		save: "Speichern",
		close: "Schließen",
		demo: "Demo, kein echtes Jira",
		boardOff:
			"Schalte das Plugin „Jira-Board“ ein, um Tickets zu senden. Bis dahin kannst du Entwürfe anlegen und kopieren.",
		boardMissing:
			"Richte Jira im Jira-Board ein, um Tickets zu senden. Bis dahin kannst du Entwürfe anlegen und kopieren.",
		boardUnreadable: "Die Konfiguration des Jira-Boards hat einen Fehler. Berichtige ihn, um Tickets zu senden.",
		boardNoKey: (variable: string) =>
			`Der Server hat die Variable ${variable} mit dem Schlüssel für Jira nicht. Lege sie an, um Tickets zu senden.`,
		boardNoProject: "Hake in den Einstellungen des Jira-Boards ein Projekt an, um Tickets zu senden.",
		boardSettings: "Einstellungen des Jira-Boards öffnen",
		plugins: "Plugins öffnen",
		badSetup:
			"In tenant.issues-to-jira.json ist ein Fehler, darum gelten die Tracker darin nicht. Der Befehl pi-roam config check nennt die Stelle.",
		unused: "Deine Datei tenant.issues-to-jira.json hat Teile, die nicht mehr benutzt werden",
		unusedJira:
			"„jira“: Der Weg zu Jira gehört jetzt zum Jira-Board. Richte ihn in tenant.jira-board.json ein, mit dem Namen der Variable, die den Schlüssel hat. Den Weg über einen MCP-Server gibt es nicht mehr.",
		unusedTemplates:
			"„templates“ (mit „write“): Der Text eines Tickets kommt jetzt aus den Einstellungen des Jira-Boards, und die Werte seiner Felder auch. Übertrage dorthin, was du behalten willst.",
		unusedEnd: "Nimm die Teile dann aus der Datei. Deine Entwürfe und Verknüpfungen bleiben.",
		...issuesDe,
		...draftsDe,
		...sheetDe,
		...workDe,
		...toIssueDe,
		...toDocumentDe,
	},
});
