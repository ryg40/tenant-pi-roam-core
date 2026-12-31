// The texts of the settings page, in English and German, and those that say what is wrong in the configuration file.

import { jiraBoardPlugin } from "./plugin.ts";

export const settingsEn = {
	settingsTitle: "Jira settings",
	settingsIntro: "Tick the projects that this Pi may use. It shows and changes no other project.",
	settingsToBoard: "Back to the board",
	settingsToSavings: "Savings",
	settingsReadAgain: "Read again",
	settingsReading: "Reading Jira…",
	settingsOffline: "No connection to Pi. Nothing that you change here is saved now.",

	// What became of a press.
	settingsEachSaved: "Each change is saved at once.",
	settingsSaving: "Saving…",
	settingsSaved: "Saved.",
	settingsChangedMeanwhile:
		"Not saved: somebody changed these settings a moment before you. You see them as they are now.",
	settingsNotSent: "Not saved: there is no connection to Pi.",
	settingsNotKnown:
		"The connection to Pi was lost. Not known whether it was saved: look at it again when the page is back.",

	settingsProjects: "Projects",
	settingsProjectsWord: 'Jira now calls a project a "space".',
	settingsProjectsAll: "The list has every project that the Jira account can see.",
	settingsNoProjects: "The Jira account sees no project.",
	settingsBoardsTrouble: "The boards could not be read, so no button here opens one.",
	settingsUseProject: (name: string) => `Use ${name}`,
	settingsCompany: "Company-managed",
	settingsTeam: "Team-managed",
	settingsNoneTicked: "No project is ticked. Tick one to see its board and to choose its fields.",
	settingsOpenBoard: "Open the board",
	settingsNoBoard: "Jira shows no board of this project to the account.",

	settingsSignIn: "Sign-in",
	settingsSignInDemo: "This is the demo. It needs no key and contacts no Jira.",
	settingsSignInSite: (site: string) => `The server signs in to ${site}.`,
	settingsSignInKey: (variable: string) =>
		`The key stands in the variable ${variable} of the server. No page shows the key itself.`,
	settingsSignInName: "Each change that you make here in Jira has the name of the account of that key, not your name.",
	settingsRefusedTitle: "Jira did not take the key",
	settingsRefusedBody: (variable: string) =>
		`There are two possible causes. The key has ended: make a new one. Or the key lacks a right that this page needs: make one with that right. Then set ${variable} to the new key and restart the server.`,

	settingsFieldsOf: (key: string, style: string) => `${key} · ${style}`,
	settingsField: "Field",
	settingsOnCard: "On the card",
	settingsInTicket: "In the ticket",
	settingsInNew: 'In "New ticket", for',
	settingsFilledWith: "Filled in with",
	settingsFieldOnCard: (field: string) => `${field}: show it on the card`,
	settingsFieldInTicket: (field: string) => `${field}: show it in the ticket`,
	settingsNotOnCard: "A card has no place for it",
	settingsAlways: "Always",
	settingsInNewFor: (field: string, type: string) => `${field} in "New ticket" for ${type}`,
	settingsNeeded: "needed",
	settingsNeededWhy: (field: string, type: string) =>
		`Jira refuses a new ticket of the type ${type} without "${field}", so it stays in the form.`,
	settingsLacks: (types: string) => `Jira does not have it for: ${types}`,
	settingsLacksAll: "New tickets do not have it",
	settingsReadOnly: "You can only read it",
	settingsNeededNote: 'A type marked "needed" stays on: Jira refuses its tickets without this field.',
	settingsAlwaysNote: 'The type, the title and the description have a fixed place in "New ticket".',
	settingsMore: (count: number) => (count === 1 ? "Show 1 more field" : `Show ${count} more fields`),
	settingsFewer: "Show fewer fields",
	settingsNoFields: "Jira names no fields for this project.",

	settingsValueOf: (field: string) => `${field}: filled in with`,
	settingsNothing: "Nothing",
	settingsNoSharedValue: "Its types have no value in common",
	settingsNoNamedValue: "Jira does not name its values",
	settingsCannotFill: "This page cannot fill it in",
	settingsValueNow: (value: string) => `Your value is not saved. The saved one is: ${value}`,
	settingsWordsHint: "Words with spaces",
	settingsTicketHint: "A key, such as ABC-12",
	settingsWrongNumber: "Not saved: write a number.",
	settingsWrongDate: "Not saved: enter a whole date.",
	settingsWrongTicket: "Not saved: write the key of one ticket, such as ABC-12.",
	settingsWrongWords: "Not saved: at most 50 words, each at most 255 characters long.",

	settingsGoal: "Finished work goes to",
	settingsGoalWhy: "This project has several finished statuses.",
	settingsGoalNone: "Choose a status",

	settingsChat: "Model of the chat",
	settingsChatWhere: (provider: string) =>
		`It answers in the line under the board. The texts of the tickets go to ${provider}.`,
	settingsChatNone: "The chat is off: no model provider is signed in.",
	settingsChatNoLight: "No light model is signed in, so the chat takes the model of new sessions.",
	settingsChatLight: "Use a light model again",

	settingsTexts: "Text of a new ticket",
	settingsTextsWhy:
		"The same for all projects. A line in [brackets] is a hint: Jira never gets it. A line with ## is a heading.",
	settingsTextStory: "Story",
	settingsTextBug: "Bug",
	settingsTextTask: "Task",
	settingsTextForStory: "For the types Story and Feature.",
	settingsTextForBug: "For the type Bug.",
	settingsTextForTask: "For the type Task and every type without a text of its own.",
	settingsTextUnsaved: "not saved",
	settingsTextKept: "Not saved yet. This browser keeps your words until you save them.",
	settingsTextNotKept: "Not saved yet, and this browser cannot keep your words. Save before you close the page.",
	settingsTextSave: "Save the text",
	settingsTextBack: "Go back to the saved text",
	settingsTextFirst: "Use the first text again",
	settingsTextFirstAsk: "The text that you see here goes away, and the first text takes its place.",
	settingsTextFirstYes: "Yes, use the first text",
	settingsTextFirstNo: "Keep this text",
	settingsTextConflict:
		"The saved text changed after you began, in another window or by another person. Your words are still here. They are not saved.",
	settingsTextOver: "Save mine in its place",
	settingsTextNow: "The saved text",

	setupWrongPart: (part: string) => `The part ${part} of the file is wrong, or the file must not have it.`,
	setupProjectTitle: 'Take the line "project" out of tenant.jira-board.json',
	setupProjectBody:
		"The file still has the line that names one project. The board does not use it any more: you now tick the projects on the settings page of the board. Delete that one line and leave the rest as it is. This page then goes on by itself.",
};

const de: typeof settingsEn = {
	settingsTitle: "Jira-Einstellungen",
	settingsIntro: "Hake die Projekte an, die dieses Pi benutzen darf. Es zeigt und ändert kein anderes Projekt.",
	settingsToBoard: "Zurück zum Board",
	settingsToSavings: "Ersparnis",
	settingsReadAgain: "Neu lesen",
	settingsReading: "Jira wird gelesen…",
	settingsOffline: "Keine Verbindung zu Pi. Was du hier änderst, wird jetzt nicht gespeichert.",

	settingsEachSaved: "Jede Änderung wird sofort gespeichert.",
	settingsSaving: "Wird gespeichert…",
	settingsSaved: "Gespeichert.",
	settingsChangedMeanwhile:
		"Nicht gespeichert: Jemand hat diese Einstellungen kurz vor dir geändert. Du siehst sie, wie sie jetzt sind.",
	settingsNotSent: "Nicht gespeichert: Es gibt keine Verbindung zu Pi.",
	settingsNotKnown:
		"Die Verbindung zu Pi ging verloren. Nicht bekannt, ob es gespeichert ist: Sieh nach, wenn die Seite wieder da ist.",

	settingsProjects: "Projekte",
	settingsProjectsWord: 'Jira nennt ein Projekt jetzt "Bereich" (space).',
	settingsProjectsAll: "Die Liste hat jedes Projekt, das das Jira-Konto sehen kann.",
	settingsNoProjects: "Das Jira-Konto sieht kein Projekt.",
	settingsBoardsTrouble: "Die Boards konnten nicht gelesen werden, deshalb öffnet hier kein Knopf eines.",
	settingsUseProject: (name: string) => `${name} benutzen`,
	settingsCompany: "Vom Unternehmen verwaltet",
	settingsTeam: "Vom Team verwaltet",
	settingsNoneTicked: "Kein Projekt ist angehakt. Hake eines an, um sein Board zu sehen und seine Felder zu wählen.",
	settingsOpenBoard: "Board öffnen",
	settingsNoBoard: "Jira zeigt dem Konto kein Board dieses Projekts.",

	settingsSignIn: "Anmeldung",
	settingsSignInDemo: "Das ist die Demo. Sie braucht keinen Schlüssel und spricht mit keinem Jira.",
	settingsSignInSite: (site: string) => `Der Server meldet sich bei ${site} an.`,
	settingsSignInKey: (variable: string) =>
		`Der Schlüssel steht in der Variable ${variable} des Servers. Keine Seite zeigt den Schlüssel selbst.`,
	settingsSignInName:
		"Jede Änderung, die du hier in Jira machst, hat den Namen des Kontos dieses Schlüssels, nicht deinen.",
	settingsRefusedTitle: "Jira hat den Schlüssel nicht angenommen",
	settingsRefusedBody: (variable: string) =>
		`Es gibt zwei mögliche Ursachen. Der Schlüssel ist abgelaufen: Erstelle einen neuen. Oder dem Schlüssel fehlt ein Recht, das diese Seite braucht: Erstelle einen mit diesem Recht. Setze dann ${variable} auf den neuen Schlüssel und starte den Server neu.`,

	settingsFieldsOf: (key: string, style: string) => `${key} · ${style}`,
	settingsField: "Feld",
	settingsOnCard: "Auf der Karte",
	settingsInTicket: "Im Ticket",
	settingsInNew: 'In "Neues Ticket", für',
	settingsFilledWith: "Ausgefüllt mit",
	settingsFieldOnCard: (field: string) => `${field}: auf der Karte zeigen`,
	settingsFieldInTicket: (field: string) => `${field}: im Ticket zeigen`,
	settingsNotOnCard: "Eine Karte hat keinen Platz dafür",
	settingsAlways: "Immer",
	settingsInNewFor: (field: string, type: string) => `${field} in "Neues Ticket" für ${type}`,
	settingsNeeded: "nötig",
	settingsNeededWhy: (field: string, type: string) =>
		`Jira lehnt ein neues Ticket vom Typ ${type} ohne "${field}" ab. Das Feld bleibt deshalb im Formular.`,
	settingsLacks: (types: string) => `In Jira gibt es das Feld nicht für: ${types}`,
	settingsLacksAll: "Neue Tickets haben es nicht",
	settingsReadOnly: "Du kannst es nur lesen",
	settingsNeededNote: 'Ein Typ mit "nötig" bleibt an: Jira lehnt seine Tickets ohne dieses Feld ab.',
	settingsAlwaysNote: 'Typ, Titel und Beschreibung haben in "Neues Ticket" ihren festen Platz.',
	settingsMore: (count: number) => (count === 1 ? "1 weiteres Feld zeigen" : `${count} weitere Felder zeigen`),
	settingsFewer: "Weniger Felder zeigen",
	settingsNoFields: "Jira nennt keine Felder für dieses Projekt.",

	settingsValueOf: (field: string) => `${field}: ausgefüllt mit`,
	settingsNothing: "Nichts",
	settingsNoSharedValue: "Seine Typen haben keinen gemeinsamen Wert",
	settingsNoNamedValue: "Jira nennt seine Werte nicht",
	settingsCannotFill: "Diese Seite kann es nicht ausfüllen",
	settingsValueNow: (value: string) => `Dein Wert ist nicht gespeichert. Gespeichert ist: ${value}`,
	settingsWordsHint: "Mit Leerzeichen",
	settingsTicketHint: "Schlüssel wie ABC-12",
	settingsWrongNumber: "Nicht gespeichert: Schreibe eine Zahl.",
	settingsWrongDate: "Nicht gespeichert: Gib ein ganzes Datum ein.",
	settingsWrongTicket: "Nicht gespeichert: Schreibe den Schlüssel eines Tickets, zum Beispiel ABC-12.",
	settingsWrongWords: "Nicht gespeichert: höchstens 50 Wörter, jedes mit höchstens 255 Zeichen.",

	settingsGoal: "Fertige Arbeit geht nach",
	settingsGoalWhy: "Dieses Projekt hat mehrere Status für fertige Arbeit.",
	settingsGoalNone: "Status wählen",

	settingsChat: "Modell des Chats",
	settingsChatWhere: (provider: string) =>
		`Es antwortet in der Zeile unter dem Board. Die Texte der Tickets gehen an ${provider}.`,
	settingsChatNone: "Der Chat ist aus: Kein Modellanbieter ist angemeldet.",
	settingsChatNoLight: "Kein leichtes Modell ist angemeldet, deshalb nimmt der Chat das Modell neuer Sitzungen.",
	settingsChatLight: "Wieder ein leichtes Modell nehmen",

	settingsTexts: "Text eines neuen Tickets",
	settingsTextsWhy:
		"Für alle Projekte gleich. Eine Zeile in [Klammern] ist ein Hinweis: Jira bekommt sie nie. Eine Zeile mit ## ist eine Überschrift.",
	settingsTextStory: "Story",
	settingsTextBug: "Bug",
	settingsTextTask: "Aufgabe",
	settingsTextForStory: "Für die Typen Story und Feature.",
	settingsTextForBug: "Für den Typ Bug.",
	settingsTextForTask: "Für den Typ Aufgabe und jeden Typ ohne eigenen Text.",
	settingsTextUnsaved: "nicht gespeichert",
	settingsTextKept: "Noch nicht gespeichert. Dieser Browser behält deine Worte, bis du sie speicherst.",
	settingsTextNotKept:
		"Noch nicht gespeichert, und dieser Browser kann deine Worte nicht behalten. Speichere, bevor du die Seite schließt.",
	settingsTextSave: "Text speichern",
	settingsTextBack: "Zurück zum gespeicherten Text",
	settingsTextFirst: "Wieder den ersten Text benutzen",
	settingsTextFirstAsk: "Der Text, den du hier siehst, geht weg. Der erste Text kommt an seine Stelle.",
	settingsTextFirstYes: "Ja, den ersten Text benutzen",
	settingsTextFirstNo: "Diesen Text behalten",
	settingsTextConflict:
		"Der gespeicherte Text hat sich geändert, nachdem du begonnen hast, in einem anderen Fenster oder durch eine andere Person. Deine Worte sind noch hier. Sie sind nicht gespeichert.",
	settingsTextOver: "Meinen an seine Stelle speichern",
	settingsTextNow: "Der gespeicherte Text",

	setupWrongPart: (part: string) => `Der Teil ${part} der Datei ist falsch, oder die Datei darf ihn nicht haben.`,
	setupProjectTitle: 'Nimm die Zeile "project" aus tenant.jira-board.json heraus',
	setupProjectBody:
		"Die Datei hat noch die Zeile, die ein Projekt nennt. Das Board benutzt sie nicht mehr: Du hakst die Projekte jetzt auf der Einstellungsseite des Boards an. Lösche diese eine Zeile und lass den Rest, wie er ist. Diese Seite geht dann von selbst weiter.",
};

/**
 * The texts of the settings. Each name has to be another one than in `messages`: both share the names of the plugin, and
 * `messages` goes first. A catalogue beside `messages`, not contributed to the page: a namespace can be contributed
 * only one time, and what a component of this plugin says does not need it.
 */
export const settingsMessages = jiraBoardPlugin.messages({ en: settingsEn, de });
