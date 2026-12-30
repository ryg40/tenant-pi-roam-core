// The texts that all prompts for a ticket share, and the name of each prompt, in English and German.

import type { PromptWhy } from "./own-prompts.ts";

const WHY_EN: Readonly<Record<PromptWhy, string>> = {
	"no-model": "No model provider is signed in, so nothing was written.",
	unguarded: "The tools of the session could not be switched off, so the ticket was not sent to the model.",
	silent: "The model did not answer.",
	unfit: "The answer of the model had the wrong form, also at the second try.",
};

const WHY_DE: Readonly<Record<PromptWhy, string>> = {
	"no-model": "Kein Modellanbieter ist angemeldet, also wurde nichts geschrieben.",
	unguarded: "Die Werkzeuge der Sitzung ließen sich nicht abschalten, deshalb ging das Ticket nicht an das Modell.",
	silent: "Das Modell hat nicht geantwortet.",
	unfit: "Die Antwort des Modells hatte die falsche Form, auch beim zweiten Versuch.",
};

/** English. */
export const promptsEn = {
	promptTickUse: "Use the prompts for a Jira ticket",
	promptsLabel: "Let an agent help",
	promptUnknown: "There is no such command. Type / to see all of them.",
	promptNoTicket: "Which ticket? Open one, or write its key after the command, as in /rewrite ABC-12.",
	promptWhy: (why: PromptWhy) => WHY_EN[why],
	promptMoved: (key: string) => `This ticket moved in Jira. Its key is ${key} now. Open it by that key.`,
	promptSent: "This text went to Jira before this press. The page shows how far it is.",
	promptOnItsWay:
		"The last text is still on its way to Jira as a comment. Wait until that has ended, then press again.",
	promptWhere: (model: string, provider: string) =>
		`The title and the description go to ${model} (${provider}). API keys, passwords and email addresses are taken out first.`,
	/** `searcher`: who gets the tickets for the search words, `null`: nothing is searched. */
	promptGoes: (what: "the ticket" | "each ticket", writer: string, searcher: string | null) =>
		[
			`The title, the fields, the description and the last ten comments of ${what} go to ${writer}, up to 20,000 characters${what === "the ticket" ? "" : " for each"}. API keys, passwords and email addresses are taken out first.`,
			searcher === null
				? ""
				: `The passages that are found on this computer go to ${writer} too, 40 at most, and none with something private.`,
			searcher === null || searcher === "" || searcher === writer
				? ""
				: `${searcher} gets the text of ${what} for the search words.`,
		]
			.filter(Boolean)
			.join(" "),
	promptRewrite: "Rewrite",
	promptRewriteAbout: "Clearer words, the same facts",
	promptSharpen: "First prompt",
	promptSharpenAbout: "Your teammate's agent starts with what is known here",
	promptArchitecture: "Architecture",
	promptArchitectureAbout: "One design from the requirements of several tickets",
};

/** German: the same texts as in English. */
export const promptsDe: typeof promptsEn = {
	promptTickUse: "Die Prompts für ein Jira-Ticket benutzen",
	promptsLabel: "Einen Agenten helfen lassen",
	promptUnknown: "Diesen Befehl gibt es nicht. Tippe /, um alle zu sehen.",
	promptNoTicket: "Welches Ticket? Öffne eines, oder schreibe seinen Schlüssel dahinter, wie in /rewrite ABC-12.",
	promptWhy: (why: PromptWhy) => WHY_DE[why],
	promptMoved: (key: string) =>
		`Dieses Ticket wurde in Jira verschoben. Sein Schlüssel ist jetzt ${key}. Öffne es mit diesem Schlüssel.`,
	promptSent: "Dieser Text ging schon vor diesem Druck an Jira. Die Seite zeigt, wie weit er ist.",
	promptOnItsWay:
		"Der letzte Text ist noch als Kommentar auf dem Weg zu Jira. Warte, bis das zu Ende ist, und drücke dann noch einmal.",
	promptWhere: (model: string, provider: string) =>
		`Titel und Beschreibung gehen an ${model} (${provider}). API-Schlüssel, Passwörter und E-Mail-Adressen werden vorher entfernt.`,
	promptGoes: (what, writer, searcher) => {
		const its = what === "the ticket" ? "des Tickets" : "jedes Tickets";
		return [
			`Titel, Felder, Beschreibung und die letzten zehn Kommentare ${its} gehen an ${writer}, bis zu 20.000 Zeichen${what === "the ticket" ? "" : " für jedes"}. API-Schlüssel, Passwörter und E-Mail-Adressen werden vorher entfernt.`,
			searcher === null
				? ""
				: `Auch die Stellen, die auf diesem Computer gefunden werden, gehen an ${writer}, höchstens 40, und keine mit etwas Privatem.`,
			searcher === null || searcher === "" || searcher === writer
				? ""
				: `Für die Suchwörter geht der Text ${its} auch an ${searcher}.`,
		]
			.filter(Boolean)
			.join(" ");
	},
	promptRewrite: "Neu schreiben",
	promptRewriteAbout: "Klarere Worte, dieselben Tatsachen",
	promptSharpen: "Erster Prompt",
	promptSharpenAbout: "Der Agent im Team beginnt mit dem, was hier bekannt ist",
	promptArchitecture: "Architektur",
	promptArchitectureAbout: "Ein Entwurf aus den Anforderungen mehrerer Tickets",
};
