// The texts of the chat under the board and of the view that it sets, in English and German.

import type { ChatWhy } from "./own-chat.ts";

/** What a change of a ticket is about. */
export type ChangeName = "column" | "summary" | "labels" | "priority" | "assignee" | "points" | "due" | "comment";

const NAMES_EN: Readonly<Record<ChangeName, string>> = {
	column: "Column",
	summary: "Title",
	labels: "Labels",
	priority: "Priority",
	assignee: "Person",
	points: "Points",
	due: "Due",
	comment: "New comment",
};

const NAMES_DE: Readonly<Record<ChangeName, string>> = {
	column: "Spalte",
	summary: "Titel",
	labels: "Labels",
	priority: "Priorität",
	assignee: "Person",
	points: "Punkte",
	due: "Fällig",
	comment: "Neuer Kommentar",
};

const WHY_EN: Readonly<Record<ChatWhy, string>> = {
	"no-model": "No model provider is signed in, so nobody could answer.",
	unguarded: "The tools of the session could not be switched off, so your question has no answer.",
	silent: "The model did not answer.",
	unfit: "The answer did not fit this board, also at the second try. Nothing of it is shown.",
	unread: "A ticket could not be read from Jira, so there is no answer.",
	ended: "Pi was restarted before the answer came.",
	session: "The session for the answer could not be used.",
};

const WHY_DE: Readonly<Record<ChatWhy, string>> = {
	"no-model": "Kein Modellanbieter ist angemeldet, also konnte niemand antworten.",
	unguarded: "Die Werkzeuge der Sitzung ließen sich nicht abschalten, deshalb gibt es keine Antwort auf deine Frage.",
	silent: "Das Modell hat nicht geantwortet.",
	unfit: "Die Antwort passte nicht zu diesem Board, auch beim zweiten Versuch. Nichts davon wird gezeigt.",
	unread: "Ein Ticket konnte nicht aus Jira gelesen werden, deshalb gibt es keine Antwort.",
	ended: "Pi wurde neu gestartet, bevor die Antwort kam.",
	session: "Die Sitzung für die Antwort konnte nicht benutzt werden.",
};

/** How far the changes of one ticket are. `part`: over, with some values in Jira and the others skipped. */
export type StepIs = "now" | "waits" | "done" | "part" | "skipped" | "unknown";

const IS_EN: Readonly<Record<StepIs, string>> = {
	now: "now",
	waits: "waits",
	done: "done",
	part: "in part",
	skipped: "skipped",
	unknown: "not known",
};

const IS_DE: Readonly<Record<StepIs, string>> = {
	now: "jetzt",
	waits: "wartet",
	done: "erledigt",
	part: "teilweise",
	skipped: "ausgelassen",
	unknown: "unklar",
};

/** What Jira has of the values of one ticket, what nobody knows of, what did not go, and what the person skipped. */
export type Sent = Readonly<Record<"done" | "lost" | "left" | "skipped", readonly ChangeName[]>>;

const listed = (
	names: Readonly<Record<ChangeName, string>>,
	...lists: readonly (readonly [string, readonly ChangeName[]])[]
): string =>
	lists
		.flatMap(([is, its]) => (its.length === 0 ? [] : [`${is}: ${its.map((name) => names[name]).join(", ")}.`]))
		.join(" ");

/** English. */
export const chatEn = {
	chatTickUse: "Use the chat of the Jira board",
	chatBusy: "Your last question on this board is still at work.",
	chatOnItsWay: "A change of this answer is still on its way to Jira. Wait until that has ended, then press again.",
	chatLabel: "Chat about the board",
	chatAsk: "Ask",
	chatStop: "Stop",
	chatClose: "Close",
	chatAskAgain: "Ask again",
	chatPlaceholder: "Ask about the board",
	chatPlaceholderTicket: (key: string) => `Ask about ${key} or the board`,
	chatSignIn: "Sign in to a model provider",
	chatNoModel: "The chat is off: no model provider is signed in.",
	chatReadingModel: "Looking for a model",
	chatOtherModel: (name: string) => `No light model is signed in. ${name} answers here, the model of new sessions.`,
	chatTry: "Try:",
	chatExampleLate: "Show only what is late",
	chatExampleLanes: (column: string) => `Lanes by person, and hide ${column}`,
	chatExampleNobody: "Which tickets have nobody?",
	chatExampleWhat: "What can you do?",
	chatWorking: "Working on it",
	chatStopped: "Stopped. There is no answer.",
	chatWhy: (why: ChatWhy) => WHY_EN[why],
	chatDropped: (count: number) =>
		count === 1
			? "1 proposal is left out: the ticket has it already."
			: `${count} proposals are left out: the tickets have them already.`,
	chatSeen: (some: number, all: number, most: number) =>
		some < most
			? `This answer is about ${some} of the ${all} tickets: those that the board showed or that were open when you asked.`
			: `The chat sees only the first ${most} tickets that the board shows, and the open one. This answer is about ${some} of the ${all}. For the others, show fewer tickets and ask again.`,
	chatBack: "Back to the view before",
	chatShowView: "Show it on the board",
	chatOpenTicket: (key: string) => `Open ${key}`,
	chatGoneTicket: "not on this board any more",

	stepOf: (at: number, all: number) => `Ticket ${at} of ${all}`,
	stepField: (name: ChangeName) => NAMES_EN[name],
	stepBecomes: "becomes",
	stepNone: "none",
	stepSkip: "Skip",
	stepMove: "Move this ticket",
	stepChange: "Change this ticket",
	stepComment: "Add this comment",
	stepForm: "Open the form",
	stepAgain: "Send it again",
	stepOpen: "Open the ticket",
	stepNew: "New ticket",
	stepNewWhy: "The form opens filled in. You can change all of it before you send it.",
	stepNewDraft: "You have an unfinished new ticket. Send it or discard it first, then press again.",
	stepChanged: (key: string) => `${key} changed in Jira`,
	stepChangedWas: (name: ChangeName, was: string, now: string) =>
		`${NAMES_EN[name]}: it was “${was}” and is “${now}” now.`,
	stepChangedAsk: "Is the change below still right?",
	stepUnknown: (key: string) =>
		`Not known whether Jira took the change of ${key}. Look at the ticket before you send it again.`,
	stepGone: (key: string) => `${key} is not on this board any more.`,
	stepSent: ({ done, lost, left, skipped }: Sent) =>
		done.length + lost.length === 0
			? "Nothing was sent."
			: listed(NAMES_EN, ["In Jira", done], ["Not known", lost], ["Not sent", left], ["Skipped", skipped]),
	stepWay: "Several ways lead there. Choose one:",
	stepIs: (state: StepIs) => IS_EN[state],
	stepsLabel: "The proposed changes",
	stepsEnd: (done: number, part: number, skipped: number) =>
		`Ready: ${done} done, ${part === 0 ? "" : `${part} in part, `}${skipped} skipped.`,

	viewOnly: (count: number) => (count === 1 ? "Only 1 ticket, from the chat" : `Only ${count} tickets, from the chat`),
	viewShowAll: "Show all",
	viewShowAllLabel: "Show all tickets again",
	viewHidden: (names: readonly string[]) => `Hidden: ${names.join(", ")}`,
	viewShowColumns: "Show",
	viewShowColumnsLabel: "Show the hidden columns again",
};

/** German: the same texts as in English. */
export const chatDe: typeof chatEn = {
	chatTickUse: "Den Chat des Jira-Boards benutzen",
	chatBusy: "Deine letzte Frage auf diesem Board ist noch in Arbeit.",
	chatOnItsWay:
		"Eine Änderung aus dieser Antwort ist noch auf dem Weg zu Jira. Warte, bis das zu Ende ist, und drücke dann noch einmal.",
	chatLabel: "Chat zum Board",
	chatAsk: "Fragen",
	chatStop: "Anhalten",
	chatClose: "Schließen",
	chatAskAgain: "Noch einmal fragen",
	chatPlaceholder: "Etwas zum Board fragen",
	chatPlaceholderTicket: (key: string) => `Etwas zu ${key} oder zum Board fragen`,
	chatSignIn: "Bei einem Modellanbieter anmelden",
	chatNoModel: "Der Chat ist aus: Kein Modellanbieter ist angemeldet.",
	chatReadingModel: "Ein Modell wird gesucht",
	chatOtherModel: (name: string) =>
		`Kein leichtes Modell ist angemeldet. Hier antwortet ${name}, das Modell neuer Sitzungen.`,
	chatTry: "Zum Beispiel:",
	chatExampleLate: "Zeige nur, was überfällig ist",
	chatExampleLanes: (column: string) => `Eine Zeile je Person, und ${column} ausblenden`,
	chatExampleNobody: "Welche Tickets hat noch niemand?",
	chatExampleWhat: "Was kannst du?",
	chatWorking: "In Arbeit",
	chatStopped: "Angehalten. Es gibt keine Antwort.",
	chatWhy: (why: ChatWhy) => WHY_DE[why],
	chatDropped: (count: number) =>
		count === 1
			? "1 Vorschlag fehlt: Das Ticket hat es schon so."
			: `${count} Vorschläge fehlen: Die Tickets haben es schon so.`,
	chatSeen: (some: number, all: number, most: number) =>
		some < most
			? `Diese Antwort handelt von ${some} der ${all} Tickets: denen, die das Board bei deiner Frage zeigte oder die offen waren.`
			: `Der Chat sieht nur die ersten ${most} Tickets, die das Board zeigt, und das offene. Diese Antwort handelt von ${some} der ${all}. Für die anderen zeige weniger Tickets und frage noch einmal.`,
	chatBack: "Zurück zur Ansicht davor",
	chatShowView: "Auf dem Board zeigen",
	chatOpenTicket: (key: string) => `${key} öffnen`,
	chatGoneTicket: "nicht mehr auf diesem Board",

	stepOf: (at: number, all: number) => `Ticket ${at} von ${all}`,
	stepField: (name: ChangeName) => NAMES_DE[name],
	stepBecomes: "wird zu",
	stepNone: "nichts",
	stepSkip: "Auslassen",
	stepMove: "Dieses Ticket verschieben",
	stepChange: "Dieses Ticket ändern",
	stepComment: "Diesen Kommentar schreiben",
	stepForm: "Formular öffnen",
	stepAgain: "Noch einmal senden",
	stepOpen: "Ticket öffnen",
	stepNew: "Neues Ticket",
	stepNewWhy: "Das Formular öffnet sich ausgefüllt. Du kannst alles ändern, bevor du es sendest.",
	stepNewDraft: "Du hast ein neues Ticket angefangen. Sende oder verwirf es zuerst, und drücke dann noch einmal.",
	stepChanged: (key: string) => `${key} hat sich in Jira geändert`,
	stepChangedWas: (name: ChangeName, was: string, now: string) =>
		`${NAMES_DE[name]}: Es war „${was}“ und ist jetzt „${now}“.`,
	stepChangedAsk: "Stimmt die Änderung hier unten noch?",
	stepUnknown: (key: string) =>
		`Unklar, ob Jira die Änderung von ${key} angenommen hat. Sieh dir das Ticket an, bevor du sie noch einmal sendest.`,
	stepGone: (key: string) => `${key} ist nicht mehr auf diesem Board.`,
	stepSent: ({ done, lost, left, skipped }: Sent) =>
		done.length + lost.length === 0
			? "Es wurde nichts gesendet."
			: listed(NAMES_DE, ["In Jira", done], ["Unklar", lost], ["Nicht gesendet", left], ["Ausgelassen", skipped]),
	stepWay: "Mehrere Wege führen dorthin. Wähle einen:",
	stepIs: (state: StepIs) => IS_DE[state],
	stepsLabel: "Die vorgeschlagenen Änderungen",
	stepsEnd: (done: number, part: number, skipped: number) =>
		`Fertig: ${done} erledigt, ${part === 0 ? "" : `${part} teilweise, `}${skipped} ausgelassen.`,

	viewOnly: (count: number) => (count === 1 ? "Nur 1 Ticket, aus dem Chat" : `Nur ${count} Tickets, aus dem Chat`),
	viewShowAll: "Alle zeigen",
	viewShowAllLabel: "Wieder alle Tickets zeigen",
	viewHidden: (names: readonly string[]) => `Ausgeblendet: ${names.join(", ")}`,
	viewShowColumns: "Zeigen",
	viewShowColumnsLabel: "Die ausgeblendeten Spalten wieder zeigen",
};
