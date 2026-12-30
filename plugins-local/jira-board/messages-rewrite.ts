// The texts of the prompt "Rewrite", in English and German.

/** English. */
export const rewriteEn = {
	rewriteTitle: (key: string) => `Rewrite ${key}`,
	rewriteWorking: "Writing it again. This takes a few seconds.",
	rewriteEmpty: "This ticket has no text that could be written again.",
	rewriteLong: "The text of this ticket is too long to write it again in one go.",
	rewriteNoLink: "The link to Pi was lost, so there is no new text. Nothing went to Jira.",
	rewriteAgain: "Try again",
	rewriteWas: "In Jira now",
	rewriteBefore: "Before",
	rewriteNow: "New",
	rewriteNewTitle: "New title",
	rewriteNewText: "New text",
	rewriteEdit: "Change the text",
	rewriteShow: "Show the text",
	rewriteNoText: "The new text is empty.",
	rewriteLost: "Not in the new text",
	rewriteLostWhy: "The old text has these. Put them back, or change the ticket without them.",
	rewriteChecked:
		"Checked: each number, date, address and ticket key of the old text is in the new one, or named below.",
	rewriteCheckedAll: "Checked: each number, date, address and ticket key of the old text is in the new one.",
	rewriteLeftOut: "Left out",
	rewriteMissing: "The ticket does not say",
	rewriteStays: "Stays in Jira, below the new text",
	rewriteStaysWhy: "This page can't write pictures, tables, panels and task lists, so they stay as they are.",
	rewritePlain: "In the new text, a mention, a colour and an underline become plain words.",
	rewriteHidden: (count: number) =>
		count === 1
			? "HIDDEN_1 stands for an API key, a password or an email address. The model did not get it. Leave the word where it is: in Jira it stays what it was."
			: `HIDDEN_1 to HIDDEN_${count} stand for API keys, passwords or email addresses. The model did not get them. Leave the words where they are: in Jira they stay what they were.`,
	rewriteHistory: "The old text stays in the history of Jira.",
	rewriteChange: (key: string) => `Change ${key}`,
	rewriteAsk: "Add the questions as a comment",
	rewriteAsked: (key: string) => `The questions are a comment on ${key} now.`,
	rewriteDone: (key: string) => `${key} has the new title and text.`,
	rewriteChanged: (key: string) =>
		`${key} changed in Jira since this page read it. Nothing was sent. Read it again to write it from the text of now.`,
	rewriteReadAgain: "Read it again",
	rewriteUnknown: (key: string) => `Not known whether Jira took it. Look at ${key} before you press again.`,
};

/** German: the same texts as in English. */
export const rewriteDe: typeof rewriteEn = {
	rewriteTitle: (key: string) => `${key} neu schreiben`,
	rewriteWorking: "Der Text wird neu geschrieben. Das dauert ein paar Sekunden.",
	rewriteEmpty: "Dieses Ticket hat keinen Text, der neu geschrieben werden könnte.",
	rewriteLong: "Der Text dieses Tickets ist zu lang, um ihn in einem Zug neu zu schreiben.",
	rewriteNoLink: "Die Verbindung zu Pi ging verloren, deshalb gibt es keinen neuen Text. Nichts ging an Jira.",
	rewriteAgain: "Noch einmal versuchen",
	rewriteWas: "Jetzt in Jira",
	rewriteBefore: "Vorher",
	rewriteNow: "Neu",
	rewriteNewTitle: "Neuer Titel",
	rewriteNewText: "Neuer Text",
	rewriteEdit: "Text ändern",
	rewriteShow: "Text zeigen",
	rewriteNoText: "Der neue Text ist leer.",
	rewriteLost: "Nicht im neuen Text",
	rewriteLostWhy: "Der alte Text hat das. Füge es wieder ein, oder ändere das Ticket ohne es.",
	rewriteChecked:
		"Geprüft: Jede Zahl, jedes Datum, jede Adresse und jeder Ticketschlüssel des alten Textes steht im neuen oder ist unten genannt.",
	rewriteCheckedAll:
		"Geprüft: Jede Zahl, jedes Datum, jede Adresse und jeder Ticketschlüssel des alten Textes steht im neuen.",
	rewriteLeftOut: "Weggelassen",
	rewriteMissing: "Das Ticket sagt nicht",
	rewriteStays: "Bleibt in Jira, unter dem neuen Text",
	rewriteStaysWhy:
		"Diese Seite kann Bilder, Tabellen, Kästen und Aufgabenlisten nicht schreiben, deshalb bleiben sie, wie sie sind.",
	rewritePlain: "Im neuen Text werden eine Erwähnung, eine Farbe und eine Unterstreichung zu einfachen Worten.",
	rewriteHidden: (count: number) =>
		count === 1
			? "HIDDEN_1 steht für einen API-Schlüssel, ein Passwort oder eine E-Mail-Adresse. Das Modell hat das nicht bekommen. Lass das Wort stehen: In Jira bleibt es, was es war."
			: `HIDDEN_1 bis HIDDEN_${count} stehen für API-Schlüssel, Passwörter oder E-Mail-Adressen. Das Modell hat sie nicht bekommen. Lass die Wörter stehen: In Jira bleiben sie, was sie waren.`,
	rewriteHistory: "Der alte Text bleibt im Verlauf von Jira.",
	rewriteChange: (key: string) => `${key} ändern`,
	rewriteAsk: "Fragen als Kommentar schreiben",
	rewriteAsked: (key: string) => `Die Fragen sind jetzt ein Kommentar an ${key}.`,
	rewriteDone: (key: string) => `${key} hat den neuen Titel und Text.`,
	rewriteChanged: (key: string) =>
		`${key} hat sich in Jira geändert, seit diese Seite es gelesen hat. Es wurde nichts gesendet. Lies es noch einmal, um vom jetzigen Text auszugehen.`,
	rewriteReadAgain: "Noch einmal lesen",
	rewriteUnknown: (key: string) =>
		`Unklar, ob Jira es angenommen hat. Sieh dir ${key} an, bevor du noch einmal drückst.`,
};
