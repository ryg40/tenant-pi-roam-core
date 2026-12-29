// The page's texts, in English and German. The texts inside the editor are its own.

import type { MessagesOf, Translator } from "@earendil-works/pi-roam/v1";
import { makerPlugin } from "./plugin.ts";

const clock = (seconds: number) =>
	`${Math.floor(Math.round(seconds) / 60)}:${String(Math.round(seconds) % 60).padStart(2, "0")}`;

/** The plugin's texts. */
export const messages = makerPlugin.messages({
	en: {
		title: "Tutorial Maker",
		what: "Each video is a folder with its timeline, its pictures and its takes.",
		projects: "Videos",
		facts: (shots: number, seconds: number) => `${shots === 1 ? "1 shot" : `${shots} shots`}, ${clock(seconds)}`,
		noTitle: "Without a title",
		empty: "No video yet. Give the first one a name below.",
		inFolder: (folder: string) => `In the folder ${folder}`,
		unreadable: (folder: string, code: string) => `The folder ${folder} cannot be read (${code}).`,
		brokenRow: (fault: string) => `Its project.json cannot be read: ${fault}`,
		newProject: "New video",
		name: "Name of the video and of its folder",
		create: "Create",
		refusedName: "This name does not work for a folder. Use no slash, and no dot at the start.",
		refusedExists: "There is a folder with this name already.",
		refusedIo: (code: string) => `The folder could not be made (${code}).`,
		all: "All videos",
		saved: "Saved",
		saving: "Saving…",
		offline: "No connection. Your changes are kept in this browser and saved when it is back.",
		notKept: "This browser cannot keep your changes. Do not close or reload the page before they are saved.",
		lost: "The last save got no answer. It is tried again with your next change.",
		tooLarge: "Not saved: the timeline is larger than 400 KB. Your changes are kept in this browser.",
		noFolder: "Not saved: the folder is gone. Your changes are kept in this browser.",
		io: (code: string) => `Not saved (${code}). Your changes are kept in this browser.`,
		again: "Try again",
		conflict:
			"The project on the disk was changed while you had changes of your own. Nothing is lost yet: which version stays?",
		conflictBroken: (fault: string) =>
			`What is on the disk now is no project (${fault}), and you have changes of your own. "Keep mine" writes yours over it.`,
		conflictUnreadable: (fault: string) =>
			`The project.json on the disk cannot be read (${fault}), so your changes are not saved over it. They are kept in this browser. Repair the file, or move it to another folder: then this page goes on.`,
		keepMine: "Keep mine",
		takeDisk: "Take the one on the disk",
		broken: (fault: string) => `What is on the disk now is no project: ${fault}. The last good version shows.`,
		nothing: (fault: string) => `This folder has no readable project: ${fault}`,
		gone: "there is no project.json",
		notText: "it is not UTF-8 text",
		fileTooLarge: "it is larger than 400 KB; a picture belongs in a file of its own, not into its text",
		notOpen: "it is a link or a folder, or Pi Roam may not open it",
		largeFile: (file: string) => `${file} is larger than 1 GB and does not play here.`,
		headshot: "Headshot…",
		headshotWhat: "Put a picture or a video in the place of the drawn person",
		headshotFailed: "The headshot could not be written into the folder.",
		headshotKind: "Take a picture (PNG, JPEG, WebP, GIF, AVIF) or a video (MP4, WebM, MOV) of at most 200 MB.",
		order: "Copy the order for this shot",
		orderWhat: 'A complete order for an agent to record this shot again, with your note from "Make again"',
		ordered: (shot: string, noted: boolean) =>
			`The order for "${shot}" is copied. Paste it into the chat of an agent.${noted ? "" : ' It has no note: write one under "Make again" first when something shall be different.'}`,
		orderByHand: "The browser did not allow the copy. Copy the text by hand:",
		close: "Close",
		added: (shots: string) => `A new take is here for: ${shots}. Choose it under "What plays".`,
		editor: "The editor of the video",
	},
	de: {
		title: "Tutorial Maker",
		what: "Jedes Video ist ein Ordner mit seiner Zeitleiste, seinen Bildern und seinen Aufnahmen.",
		projects: "Videos",
		facts: (shots: number, seconds: number) =>
			`${shots === 1 ? "1 Einstellung" : `${shots} Einstellungen`}, ${clock(seconds)}`,
		noTitle: "Ohne Titel",
		empty: "Noch kein Video. Gib dem ersten unten einen Namen.",
		inFolder: (folder: string) => `Im Ordner ${folder}`,
		unreadable: (folder: string, code: string) => `Der Ordner ${folder} ist nicht lesbar (${code}).`,
		brokenRow: (fault: string) => `Seine project.json ist nicht lesbar: ${fault}`,
		newProject: "Neues Video",
		name: "Name des Videos und seines Ordners",
		create: "Anlegen",
		refusedName: "Dieser Name geht nicht für einen Ordner. Nimm keinen Schrägstrich und keinen Punkt am Anfang.",
		refusedExists: "Einen Ordner mit diesem Namen gibt es schon.",
		refusedIo: (code: string) => `Der Ordner ließ sich nicht anlegen (${code}).`,
		all: "Alle Videos",
		saved: "Gespeichert",
		saving: "Wird gespeichert…",
		offline:
			"Keine Verbindung. Deine Änderungen bleiben in diesem Browser und werden gespeichert, sobald sie wieder da ist.",
		notKept:
			"Dieser Browser kann deine Änderungen nicht behalten. Schließe die Seite nicht und lade sie nicht neu, bevor sie gespeichert sind.",
		lost: "Das letzte Speichern blieb ohne Antwort. Mit deiner nächsten Änderung wird es wiederholt.",
		tooLarge: "Nicht gespeichert: Die Zeitleiste ist größer als 400 KB. Deine Änderungen bleiben in diesem Browser.",
		noFolder: "Nicht gespeichert: Der Ordner ist weg. Deine Änderungen bleiben in diesem Browser.",
		io: (code: string) => `Nicht gespeichert (${code}). Deine Änderungen bleiben in diesem Browser.`,
		again: "Noch einmal versuchen",
		conflict:
			"Das Projekt auf der Festplatte wurde geändert, während du eigene Änderungen hattest. Noch ist nichts verloren: Welche Fassung bleibt?",
		conflictBroken: (fault: string) =>
			`Auf der Festplatte liegt jetzt kein Projekt (${fault}), und du hast eigene Änderungen. „Meine behalten“ schreibt deine darüber.`,
		conflictUnreadable: (fault: string) =>
			`Die project.json auf der Festplatte ist nicht lesbar (${fault}). Deshalb werden deine Änderungen nicht darüber gespeichert. Sie bleiben in diesem Browser. Repariere die Datei oder verschiebe sie in einen anderen Ordner: Dann geht es hier weiter.`,
		keepMine: "Meine behalten",
		takeDisk: "Die von der Festplatte nehmen",
		broken: (fault: string) =>
			`Auf der Festplatte liegt jetzt kein Projekt: ${fault}. Du siehst die letzte gute Fassung.`,
		nothing: (fault: string) => `Dieser Ordner hat kein lesbares Projekt: ${fault}`,
		gone: "Es gibt keine project.json",
		notText: "Sie ist kein UTF-8-Text",
		fileTooLarge: "Sie ist größer als 400 KB; ein Bild gehört in eine eigene Datei, nicht in ihren Text",
		notOpen: "Sie ist ein Link oder ein Ordner, oder Pi Roam darf sie nicht öffnen",
		largeFile: (file: string) => `${file} ist größer als 1 GB und läuft hier nicht.`,
		headshot: "Porträt…",
		headshotWhat: "Ein Bild oder ein Video an die Stelle der gezeichneten Person setzen",
		headshotFailed: "Das Porträt ließ sich nicht in den Ordner schreiben.",
		headshotKind: "Nimm ein Bild (PNG, JPEG, WebP, GIF, AVIF) oder ein Video (MP4, WebM, MOV) bis 200 MB.",
		order: "Auftrag für diese Einstellung kopieren",
		orderWhat:
			"Ein vollständiger Auftrag für einen Agenten, diese Einstellung neu aufzunehmen, mit deiner Notiz aus „Make again“",
		ordered: (shot: string, noted: boolean) =>
			`Der Auftrag für „${shot}“ ist kopiert. Füge ihn in den Chat eines Agenten ein.${noted ? "" : " Er hat keine Notiz: Schreibe zuerst eine unter „Make again“, wenn etwas anders werden soll."}`,
		orderByHand: "Der Browser hat das Kopieren nicht erlaubt. Kopiere den Text von Hand:",
		close: "Schließen",
		added: (shots: string) => `Eine neue Aufnahme ist da für: ${shots}. Wähle sie unter „What plays“.`,
		editor: "Der Editor des Videos",
	},
});

/** The function that gives a text in the language of the person. */
export type Texts = Translator<(typeof messages)["namespace"], MessagesOf<typeof messages>>;
