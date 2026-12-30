// The texts of the documents in the panel of a ticket, and of the dialog that writes one, in English and German. The text
// of a document itself is in `document-text.ts`.

import { HINTS_DE, HINTS_EN, type Part } from "./document-text.ts";
import type { DocumentWhy, SavedDocument } from "./own-documents.ts";

type Refused = Extract<SavedDocument, { kind: "refused" }>["why"];

const REFUSED_EN: Readonly<Record<Refused, string>> = {
	changed:
		"The document changed since this form opened, so nothing was saved. Copy what you wrote. Then read the document again, which empties this form.",
	away: "The repository for these documents can't be reached now, so nothing was saved. What you wrote stays here.",
};

const REFUSED_DE: Readonly<Record<Refused, string>> = {
	changed:
		"Das Dokument hat sich geändert, seit dieses Formular offen ist. Darum wurde nichts gespeichert. Kopiere, was du geschrieben hast. Lies das Dokument dann neu, dabei wird dieses Formular geleert.",
	away: "Das Repository für diese Dokumente ist gerade nicht erreichbar, darum wurde nichts gespeichert. Was du geschrieben hast, bleibt hier.",
};

const FAILED_EN: Readonly<Record<DocumentWhy, string>> = {
	git: "Git can't do it.",
	disk: "The file can't be read or written on the computer of this Pi.",
	outside:
		"This folder does not belong to the repository for documents: it is a link, or a repository of its own. Nothing was written there.",
	staged:
		"Git has a staged version of this file, and the file on the disk is another one. To keep both, nothing was written or committed. Commit the staged version or unstage it first.",
};

const FAILED_DE: Readonly<Record<DocumentWhy, string>> = {
	git: "Git kann das nicht tun.",
	disk: "Die Datei ist auf dem Computer dieses Pi nicht lesbar oder nicht schreibbar.",
	outside:
		"Dieser Ordner gehört nicht zum Repository für Dokumente: Er ist ein Link oder ein eigenes Repository. Dort wurde nichts geschrieben.",
	staged:
		"Git hat eine vorgemerkte Fassung dieser Datei (staged), und die Datei auf der Platte ist eine andere. Damit beide bleiben, wurde nichts geschrieben und kein Commit gemacht. Mache zuerst einen Commit davon, oder nimm die Vormerkung zurück.",
};

/** English. */
export const toDocumentEn = {
	nothingYet: "No issue and no document yet.",
	writeDocument: "Write a document…",
	writeOn: "Write on…",
	writeOnWhat: (title: string) => `Write on: ${title}`,
	documentOf: (repository: string | null) =>
		repository === null ? "Document of no repository" : `Document of ${repository}`,
	documentGaps: "The ticket is done, but its document has empty parts.",
	notCommitted: "Not committed",
	commitAgain: "Commit again",
	commitRefused: "The file is saved, but Git refused the commit. Git says:",
	documentSaved: (ticket: string) => `The document is saved, and ${ticket} has a link to it.`,
	documentUnlinked:
		'The document is saved. Jira has no link to it yet, or its answer was lost. If you close this now, you can set the link later: open "Write on…" and save without a change.',
	becomesDocument: (ticket: string) => `${ticket} becomes a document`,
	belongsTo: "Belongs to",
	toNone: "It belongs to no repository",
	chooseDocument: "Choose",
	documentTitle: "Title",
	documentText: "Text",
	hint: (part: Part) => HINTS_EN[part],
	documentHints:
		'Lines in brackets are hints. Hints that you did not change are left out. A part without text says "Not written yet." You can fill it in later.',
	documentGoes: (name: string) =>
		`This saves one file in the repository ${name} on the computer of this Pi, and commits it there:`,
	documentStays: "Nothing is pushed. Jira gets a link to the document.",
	saveDocument: "Save document",
	documentRefused: (why: Refused) => REFUSED_EN[why],
	documentFailed: (why: DocumentWhy, detail: string) => `${FAILED_EN[why]} (${detail})`,
	readDocumentAgain: "Read it again",
	hasDocument: "This ticket has a document now. Close this, and write on in that one.",
	documentPublic: (remote: string) =>
		`The repository for documents has the remote ${remote}, and everyone on the internet can read that one. So no document can be saved or committed. Make it private first.`,
	documentElsewhere: (remote: string) =>
		`The repository for documents has the remote ${remote}. It is a folder, or another address that belongs to no tracker. Only a remote on a tracker can be proven private. So no document can be saved or committed. Remove this remote from the repository. Then open this again.`,
	documentUnproved: (remote: string, why: string) =>
		`The repository for documents has the remote ${remote}, and nothing proves that it is private. So no document can be saved or committed. ${why} Write its tracker under "trackers" into the file tenant.issues-to-jira.json, with a key that may read the repository. Then open this again.`,
	documentsOff:
		'Documents need the plugin "Docsite-Internal" (tenant.docsite), which shows them. It is switched off here, or it is not installed. You can make issues without it.',
	documentsNeed: "Documents need a private repository of their own. You make it one time:",
	documentsNotListed: (name: string) =>
		`The setting names the repository ${name} for documents, but there is none with this name. Make it, or correct the name:`,
	documentsMake: (name: string) => `Make the repository beside your others, for example: git init ~/git/${name}`,
	documentsName: (name: string) =>
		`Write "operations": "${name}" into the file tenant.docsite.json. It is in the configuration folder of the Pi, which the command pi-roam paths shows. Add --pi or --dir to it if you start Pi Roam with that option.`,
	documentsUnusable: (name: string) => `Git can't use the repository ${name} for documents. Git says:`,
};

/** German. */
export const toDocumentDe: typeof toDocumentEn = {
	nothingYet: "Noch kein Issue und kein Dokument.",
	writeDocument: "Dokument schreiben…",
	writeOn: "Weiterschreiben…",
	writeOnWhat: (title) => `Weiterschreiben: ${title}`,
	documentOf: (repository) => (repository === null ? "Dokument ohne Repository" : `Dokument von ${repository}`),
	documentGaps: "Das Ticket ist fertig, aber sein Dokument hat leere Teile.",
	notCommitted: "Ohne Commit",
	commitAgain: "Commit noch einmal versuchen",
	commitRefused: "Die Datei ist gespeichert, aber Git hat den Commit abgelehnt. Git sagt:",
	documentSaved: (ticket) => `Das Dokument ist gespeichert, und ${ticket} hat einen Link dorthin.`,
	documentUnlinked:
		"Das Dokument ist gespeichert. Jira hat noch keinen Link dorthin, oder die Antwort ging verloren. Wenn du das hier schließt, kannst du den Link später setzen: Öffne „Weiterschreiben…“, und speichere ohne eine Änderung.",
	becomesDocument: (ticket) => `${ticket} wird ein Dokument`,
	belongsTo: "Gehört zu",
	toNone: "Es gehört zu keinem Repository",
	chooseDocument: "Wählen",
	documentTitle: "Titel",
	documentText: "Text",
	hint: (part) => HINTS_DE[part],
	documentHints:
		"Zeilen in Klammern sind Hinweise. Hinweise, die du nicht geändert hast, werden weggelassen. In einem Teil ohne Text steht dann „Not written yet.“ Du kannst ihn später ausfüllen. Die Überschriften sind immer englisch.",
	documentGoes: (name) =>
		`Das speichert eine Datei im Repository ${name} auf dem Computer dieses Pi und macht dort einen Commit:`,
	documentStays: "Es gibt keinen Push. Jira bekommt einen Link zum Dokument.",
	saveDocument: "Dokument speichern",
	documentRefused: (why) => REFUSED_DE[why],
	documentFailed: (why, detail) => `${FAILED_DE[why]} (${detail})`,
	readDocumentAgain: "Neu lesen",
	hasDocument: "Dieses Ticket hat jetzt ein Dokument. Schließe das hier, und schreibe dort weiter.",
	documentPublic: (remote) =>
		`Das Repository für Dokumente hat das Remote ${remote}, und das kann jeder im Internet lesen. Darum geht kein Speichern und kein Commit. Mach es zuerst privat.`,
	documentElsewhere: (remote) =>
		`Das Repository für Dokumente hat das Remote ${remote}. Es ist ein Ordner oder eine andere Adresse, die zu keinem Tracker gehört. Nur bei einem Remote auf einem Tracker lässt sich beweisen, dass es privat ist. Darum geht kein Speichern und kein Commit. Entferne dieses Remote aus dem Repository. Öffne das hier dann neu.`,
	documentUnproved: (remote, why) =>
		`Das Repository für Dokumente hat das Remote ${remote}, und nichts beweist, dass es privat ist. Darum geht kein Speichern und kein Commit. ${why} Schreibe seinen Tracker unter „trackers“ in die Datei tenant.issues-to-jira.json, mit einem Schlüssel, der das Repository lesen darf. Öffne das hier dann neu.`,
	documentsOff:
		"Für Dokumente braucht es das Plugin „Docsite-Internal“ (tenant.docsite), das sie zeigt. Es ist hier ausgeschaltet oder nicht installiert. Issues kannst du ohne es anlegen.",
	documentsNeed: "Dokumente brauchen ein eigenes, privates Repository. Das legst du einmal an:",
	documentsNotListed: (name) =>
		`Die Einstellung nennt das Repository ${name} für Dokumente, aber es gibt keines mit diesem Namen. Lege es an, oder berichtige den Namen:`,
	documentsMake: (name) => `Lege das Repository neben deinen anderen an, zum Beispiel: git init ~/git/${name}`,
	documentsName: (name) =>
		`Schreibe "operations": "${name}" in die Datei tenant.docsite.json. Sie liegt im Konfigurationsordner des Pi, den der Befehl pi-roam paths zeigt. Hänge --pi oder --dir an, wenn du Pi Roam damit startest.`,
	documentsUnusable: (name) => `Git kann das Repository ${name} für Dokumente nicht benutzen. Git sagt:`,
};
