// The page's texts, in English and German.

import { formatTime } from "@earendil-works/pi-roam/v1";
import type { Why } from "./own.ts";
import { docsitePlugin } from "./plugin.ts";

const DATE: Intl.DateTimeFormatOptions = { dateStyle: "medium" };

const WHY_EN: Readonly<Record<Why, string>> = {
	gone: "It is not there now, or Git does not track it.",
	outside: "It is behind a link, and this page follows none.",
	"too-large": "It is too large: a document can have 2 MB, a picture 6 MB.",
	"no-text": "It is no UTF-8 text.",
	"no-git": "There is no git on this computer.",
	failed: "Git could not read the repository.",
};

const WHY_DE: Readonly<Record<Why, string>> = {
	gone: "Es ist jetzt nicht da, oder Git verfolgt es nicht.",
	outside: "Es liegt hinter einem Link, und diese Seite folgt keinem.",
	"too-large": "Es ist zu groß: Ein Dokument darf 2 MB haben, ein Bild 6 MB.",
	"no-text": "Es ist kein Text in UTF-8.",
	"no-git": "Auf diesem Computer gibt es kein git.",
	failed: "Git konnte das Repository nicht lesen.",
};

/** The plugin's texts. */
export const messages = docsitePlugin.messages({
	en: {
		title: "Docsite-Internal",
		reading: "Reading…",
		offline: "No connection to Pi",
		notRead: "This can't be shown",
		old: "This is the last version that was read.",
		why: (why: Why) => WHY_EN[why],
		repositories: "Repositories",
		noRepository: "No repository",
		noRepositoryWhat: 'The page looks in ~/git, or in the folders of tenant.docsite.json: { "folders": ["~/git"] }',
		unread: (names: string) => `Not readable: ${names}`,
		wrongOperations: (name: string) =>
			`Wrong setting in tenant.docsite.json: "operations" names "${name}", and no repository in this list has that name.`,
		documents: (count: number) => (count === 1 ? "1 document" : `${count} documents`),
		used: (at: number) => `Last commit ${formatTime(at, DATE)}`,
		operations: "Operations",
		noDocument: "No document",
		noDocumentWhat:
			"The page shows README.md and the Markdown and HTML files in docs/, apps/*/docs/ and packages/*/docs/.",
		search: "Search by name and title",
		clear: "Clear the search",
		noneFound: "No document fits",
		place: "Place",
		contents: "Contents",
		frame: "The document",
		beside: "Pictures, styles and scripts from other files don't show here.",
		scriptsOff: "The scripts of this document are off.",
		runScripts: "Run its scripts",
		left: "The document left its frame",
		again: "Load it again",
	},
	de: {
		title: "Docsite-Internal",
		reading: "Wird gelesen…",
		offline: "Keine Verbindung zu Pi",
		notRead: "Das lässt sich nicht zeigen",
		old: "Du siehst die Fassung, die zuletzt gelesen wurde.",
		why: (why: Why) => WHY_DE[why],
		repositories: "Repositorys",
		noRepository: "Kein Repository",
		noRepositoryWhat:
			'Die Seite sucht in ~/git oder in den Ordnern aus tenant.docsite.json: { "folders": ["~/git"] }',
		unread: (names: string) => `Nicht lesbar: ${names}`,
		wrongOperations: (name: string) =>
			`Falsche Einstellung in tenant.docsite.json: „operations“ nennt „${name}“, und kein Repository in dieser Liste heißt so.`,
		documents: (count: number) => (count === 1 ? "1 Dokument" : `${count} Dokumente`),
		used: (at: number) => `Letzter Commit ${formatTime(at, DATE)}`,
		operations: "Betrieb",
		noDocument: "Kein Dokument",
		noDocumentWhat:
			"Die Seite zeigt README.md und die Dateien mit Markdown und HTML in docs/, apps/*/docs/ und packages/*/docs/.",
		search: "Nach Name und Titel suchen",
		clear: "Suche leeren",
		noneFound: "Kein Dokument passt",
		place: "Ort",
		contents: "Inhalt",
		frame: "Das Dokument",
		beside: "Bilder, Stile und Skripte aus anderen Dateien erscheinen hier nicht.",
		scriptsOff: "Die Skripte dieses Dokuments sind aus.",
		runScripts: "Skripte ausführen",
		left: "Das Dokument hat seinen Rahmen verlassen",
		again: "Neu laden",
	},
});
