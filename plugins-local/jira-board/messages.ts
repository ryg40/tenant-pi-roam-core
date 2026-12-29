// The texts that people read, in English and German.

import { boardDe, boardEn } from "./messages-board.ts";
import { filterDe, filterEn } from "./messages-filter.ts";
import { handsDe, handsEn } from "./messages-hands.ts";
import { ticketDe, ticketEn } from "./messages-ticket.ts";
import type { Outcome, Trouble, Why } from "./own.ts";
import { jiraBoardPlugin } from "./plugin.ts";

const WHY_EN: Readonly<Record<Why, string>> = {
	"sign-in": "Jira did not take the key.",
	rights: "The account of the key may not do this in Jira.",
	gone: "Jira does not have this, or does not show it to the account of the key.",
	refused: "Jira refused it.",
	busy: "Jira asks for fewer requests. The board reads again later.",
	server: "Jira has a problem of its own.",
	"not-sent": "Jira could not be reached. Nothing was sent.",
	lost: "The answer of Jira was lost.",
	unreadable: "Jira answered in a form that this page does not know.",
	redirect: "The address of Jira points to another address. The key was not sent there.",
	"no-key": "The server has no key for Jira.",
	"no-way": "The workflow of Jira has no way from here into this column.",
};

const WHY_DE: Readonly<Record<Why, string>> = {
	"sign-in": "Jira hat den Schlüssel nicht angenommen.",
	rights: "Das Konto des Schlüssels darf das in Jira nicht.",
	gone: "Jira hat das nicht, oder zeigt es dem Konto des Schlüssels nicht.",
	refused: "Jira hat es abgelehnt.",
	busy: "Jira möchte weniger Anfragen. Das Board liest später wieder.",
	server: "Jira hat selbst ein Problem.",
	"not-sent": "Jira war nicht zu erreichen. Es wurde nichts gesendet.",
	lost: "Die Antwort von Jira ging verloren.",
	unreadable: "Jira hat in einer Form geantwortet, die diese Seite nicht kennt.",
	redirect: "Die Adresse von Jira zeigt auf eine andere Adresse. Der Schlüssel ging nicht dorthin.",
	"no-key": "Der Server hat keinen Schlüssel für Jira.",
	"no-way": "Der Ablauf in Jira hat keinen Weg von hier in diese Spalte.",
};

const withDetail = (words: string, detail: string) => (detail === "" ? words : `${words} (${detail})`);

/** What a new ticket can lack. */
type Lacks = Extract<Outcome, { kind: "made" }>["lacks"];

/** The plugin's texts. */
export const messages = jiraBoardPlugin.messages({
	en: {
		title: "Jira board",
		open: "Jira board",
		trouble: (why: Why, detail: string) => withDetail(WHY_EN[why], detail),
		noteUnplaced: (why: Why, detail: string) =>
			`The card is in this column, but maybe not at your place. ${withDetail(WHY_EN[why], detail)}`,
		newTicketMade: (key: string, lacks: Lacks, trouble: Trouble | null) =>
			[
				`${key} is made. Do not make it again.`,
				...(lacks.includes("sprint") ? ["It may be missing in the sprint: put it there in Jira."] : []),
				...(lacks.includes("column") ? ["It may not be in the column that you chose: move it there."] : []),
				...(trouble === null ? [] : [withDetail(WHY_EN[trouble.why], trouble.detail)]),
			].join(" "),
		...boardEn,
		...filterEn,
		...handsEn,
		...ticketEn,
	},
	de: {
		title: "Jira-Board",
		open: "Jira-Board",
		trouble: (why: Why, detail: string) => withDetail(WHY_DE[why], detail),
		noteUnplaced: (why: Why, detail: string) =>
			`Die Karte ist in dieser Spalte, aber vielleicht nicht an deinem Platz. ${withDetail(WHY_DE[why], detail)}`,
		newTicketMade: (key: string, lacks: Lacks, trouble: Trouble | null) =>
			[
				`${key} ist angelegt. Lege es nicht noch einmal an.`,
				...(lacks.includes("sprint") ? ["Es fehlt vielleicht im Sprint: Füge es in Jira hinzu."] : []),
				...(lacks.includes("column")
					? ["Es ist vielleicht nicht in der gewählten Spalte: Verschiebe es dorthin."]
					: []),
				...(trouble === null ? [] : [withDetail(WHY_DE[trouble.why], trouble.detail)]),
			].join(" "),
		...boardDe,
		...filterDe,
		...handsDe,
		...ticketDe,
	},
});
