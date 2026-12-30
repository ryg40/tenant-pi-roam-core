// The texts of the sheet "First prompt", in English and German. What goes into the ticket is always English
// (`first-prompt.ts`): the next first prompt finds its part by those words.

import { promptsDe, promptsEn } from "./messages-prompts.ts";
import type { Fact, FirstPromptNow, Kind } from "./own-first-prompt.ts";

type Why = Extract<FirstPromptNow, { kind: "failed" }>["why"];
type Step = Extract<FirstPromptNow, { kind: "working" }>["step"];

const dayEn = new Intl.DateTimeFormat("en", { dateStyle: "long" });
const dayDe = new Intl.DateTimeFormat("de", { dateStyle: "long" });

const daysOf = (format: Intl.DateTimeFormat) => (day: string) =>
	day === "" ? "" : format.format(new Date(`${day}T00:00`));
const onEn = daysOf(dayEn);
const onDe = daysOf(dayDe);

const STEP_EN: Readonly<Record<Step, string>> = {
	words: "Looks for search words in the ticket",
	document: "Reads the documents of the repository",
	note: "Reads the notes",
	said: "Reads the sessions",
	writes: "Writes the first prompt and compares each quote with its source",
};

const STEP_DE: Readonly<Record<Step, string>> = {
	words: "Sucht im Ticket nach Suchwörtern",
	document: "Liest die Dokumente des Repositorys",
	note: "Liest die Notizen",
	said: "Liest die Sitzungen",
	writes: "Schreibt den ersten Prompt und vergleicht jedes Zitat mit seiner Quelle",
};

const SOURCE_EN: Readonly<Record<Kind, readonly [string, string]>> = {
	document: ["Documents of the repository:", "the Markdown files in its last commit."],
	note: ["Notes:", "what agents kept for this folder."],
	said: ["Sessions:", "what you and agents wrote in this folder."],
};

const SOURCE_DE: Readonly<Record<Kind, readonly [string, string]>> = {
	document: ["Dokumente des Repositorys:", "die Markdown-Dateien in seinem letzten Commit."],
	note: ["Notizen:", "was Agenten zu diesem Ordner aufgehoben haben."],
	said: ["Sitzungen:", "was du und Agenten in diesem Ordner geschrieben habt."],
};

/** Where words come from. `path` is `""` for a note whose name does not go along. */
type Place = Pick<Fact, "kind" | "path" | "heading" | "date">;

const FROM_EN = ({ kind, path, heading, date }: Place) => {
	const place = { document: `Document ${path}`, note: path === "" ? "A note" : `Note “${path}”`, said: "A session" }[
		kind
	];
	return [`${place}${heading === "" ? "" : `, “${heading}”`}`, onEn(date)].filter(Boolean).join(", ");
};

const FROM_DE = ({ kind, path, heading, date }: Place) => {
	const place = {
		document: `Dokument ${path}`,
		note: path === "" ? "Eine Notiz" : `Notiz „${path}“`,
		said: "Eine Sitzung",
	}[kind];
	return [`${place}${heading === "" ? "" : `, „${heading}“`}`, onDe(date)].filter(Boolean).join(", ");
};

/** English. */
export const firstPromptEn = {
	firstTitle: (key: string) => `First prompt for ${key}`,
	firstLoading: "One moment",
	firstAbout:
		"A model writes the first prompt for the agent of a teammate, from the ticket and from what this computer knows about it. You see each quote before anything goes to Jira.",
	firstRepository: "Repository",
	firstNoRepository: "Choose a repository",
	firstOnlyTicket: "Use only the ticket",
	firstModel: "Model that writes",
	firstLooks: "Where it looks",
	firstSource: (kind: Kind) => SOURCE_EN[kind][0],
	firstSourceAbout: (kind: Kind) => SOURCE_EN[kind][1],
	firstNever: (hasSessions: boolean) =>
		`${hasSessions ? "Never what a command printed, what an agent thought, or notes about you. " : ""}A passage with a key, a password, an email address, a private network address or a home folder does not go to the model.`,
	firstTime: "About one minute",
	firstStart: "Look and write",
	firstStartTicket: "Write from the ticket",
	firstLost: "The link to Pi was lost, so the work ended. Nothing went to Jira.",
	firstWords: (words: readonly string[]) => `Searched for: ${words.join(", ")}.`,
	firstFound: (found: number, held: number) =>
		`${found === 1 ? "1 passage" : `${found} passages`} found for the model.${held === 0 ? "" : ` ${held === 1 ? "1 private one stays" : `${held} private ones stay`} here.`}`,
	firstStep: (step: Step) => STEP_EN[step],
	firstWhy: (why: Why) => {
		switch (why) {
			case "no-repository":
				return "This folder is no Git repository on this computer. Choose another one, or use only the ticket.";
			case "other-repository":
				return "Another repository counts for this ticket by now, so nothing was searched. Look at the choice below, then press again.";
			case "late":
				return "The search took more than three minutes, so it stopped. Nothing went to a model but the ticket.";
			case "broken":
				return "Something went wrong, and nothing was written. Try it again.";
			default:
				return promptsEn.promptWhy(why);
		}
	},
	firstEverybody: (key: string) => `Everybody who can open ${key} can read this`,
	firstRead: "Read each quote. Take the tick away from what they should not see.",
	firstNothing: (isSearched: boolean) =>
		`${isSearched ? "Nothing useful was found on this computer." : "No repository is chosen, so nothing was searched."} The prompt has only the words of the ticket.`,
	firstWrong: "Taken out, since it does not stand in a source:",
	firstWrongLine: (kind: "quote" | "path", text: string) =>
		kind === "quote" ? `The quote “${text}”` : `A step with a file that no source names: “${text}”`,
	firstTask: "Task",
	firstBegin: "Start here",
	firstKnown: "What is known",
	firstUnconfirmed: "Not confirmed",
	firstUnconfirmedAbout: "True on its day, or the sources disagree.",
	firstDoneWhen: "Done when",
	firstAsk: "Ask your person before you start",
	firstKeep: (say: string) => `Keep: ${say}`,
	firstFrom: FROM_EN,
	firstShared: "A teammate can open it, so its path, heading and date go along, and not the quote",
	firstOnlyHere: "Only on this computer, so the quote goes along",
	firstTogether: (count: number) => `One tick for ${count} quotes: they come from the same passage`,
	firstCheck: (check: string) => `How to check: ${check}`,
	firstPlace: (old: string | null) =>
		`It goes to the end of the description, under the heading “First prompt for an agent”. ${old === null ? "The text above it stays as it is." : `It takes the place of the one of ${onEn(old)}. All other text stays as it is.`}`,
	firstLong: (length: number) =>
		`It has ${length.toLocaleString("en")} characters, too many for the description. It can go into a comment.`,
	firstCopy: "Copy",
	firstAnew: "Start again",
	firstWithout: (count: number) => `Write it again without ${count === 1 ? "1 quote" : `${count} quotes`}`,
	firstPut: (key: string) => `Put it into ${key}`,
	firstComment: (key: string) => `Add it to ${key} as a comment`,
	firstDone: (key: string) => `${key} has the first prompt now, at the end of its description.`,
	firstDoneComment: (key: string) => `${key} has the first prompt now, as a comment.`,
	firstUnknown: "Not known whether Jira took it. Look at the ticket before you press again.",
	firstChanged:
		"Somebody changed the first prompt in this ticket meanwhile, or moved the ticket to another project. Nothing was sent. Look at the ticket, then start again.",
	firstUnclear:
		"The first prompt in this ticket was changed in Jira, and it is not clear where it ends. Nothing was sent. Delete it there, or add this one as a comment.",
	firstFull: "With it, the description would be too long for Jira. Nothing was sent. It can go into a comment.",
};

/** German: the same texts as in English. */
export const firstPromptDe: typeof firstPromptEn = {
	firstTitle: (key) => `Erster Prompt für ${key}`,
	firstLoading: "Einen Moment",
	firstAbout:
		"Ein Modell schreibt den ersten Prompt für den Agenten eines Teammitglieds, aus dem Ticket und aus dem, was dieser Computer dazu weiß. Du siehst jedes Zitat, bevor etwas an Jira geht.",
	firstRepository: "Repository",
	firstNoRepository: "Repository wählen",
	firstOnlyTicket: "Nur das Ticket verwenden",
	firstModel: "Modell, das schreibt",
	firstLooks: "Wo es sucht",
	firstSource: (kind) => SOURCE_DE[kind][0],
	firstSourceAbout: (kind) => SOURCE_DE[kind][1],
	firstNever: (hasSessions) =>
		`${hasSessions ? "Nie, was ein Befehl ausgab, was ein Agent dachte, oder Notizen über dich. " : ""}Eine Stelle mit einem Schlüssel, einem Passwort, einer E-Mail-Adresse, einer privaten Netzadresse oder einem Home-Ordner geht nicht an das Modell.`,
	firstTime: "Etwa eine Minute",
	firstStart: "Suchen und schreiben",
	firstStartTicket: "Aus dem Ticket schreiben",
	firstLost: "Die Verbindung zu Pi ging verloren, deshalb endete die Arbeit. An Jira ging nichts.",
	firstWords: (words) => `Gesucht: ${words.join(", ")}.`,
	firstFound: (found, held) =>
		`${found === 1 ? "1 Stelle" : `${found} Stellen`} für das Modell gefunden.${held === 0 ? "" : ` ${held === 1 ? "1 private bleibt" : `${held} private bleiben`} hier.`}`,
	firstStep: (step) => STEP_DE[step],
	firstWhy: (why) => {
		switch (why) {
			case "no-repository":
				return "Dieser Ordner ist kein Git-Repository auf diesem Computer. Wähle einen anderen, oder verwende nur das Ticket.";
			case "other-repository":
				return "Für dieses Ticket zählt inzwischen ein anderes Repository, deshalb wurde nichts gesucht. Sieh dir die Auswahl unten an und drücke dann noch einmal.";
			case "late":
				return "Die Suche dauerte mehr als drei Minuten und hielt deshalb an. An ein Modell ging nur das Ticket.";
			case "broken":
				return "Etwas ging schief, und es wurde nichts geschrieben. Versuche es noch einmal.";
			default:
				return promptsDe.promptWhy(why);
		}
	},
	firstEverybody: (key) => `Alle, die ${key} öffnen können, können das lesen`,
	firstRead: "Lies jedes Zitat. Nimm den Haken weg, wo sie etwas nicht sehen sollen.",
	firstNothing: (isSearched) =>
		`${isSearched ? "Auf diesem Computer fand sich nichts Nützliches." : "Es ist kein Repository gewählt, deshalb wurde nichts gesucht."} Der Prompt hat nur die Worte des Tickets.`,
	firstWrong: "Herausgenommen, weil es in keiner Quelle steht:",
	firstWrongLine: (kind, text) =>
		kind === "quote" ? `Das Zitat „${text}“` : `Ein Schritt mit einer Datei, die keine Quelle nennt: „${text}“`,
	firstTask: "Aufgabe",
	firstBegin: "Hier beginnen",
	firstKnown: "Was bekannt ist",
	firstUnconfirmed: "Nicht bestätigt",
	firstUnconfirmedAbout: "An seinem Tag richtig, oder die Quellen widersprechen sich.",
	firstDoneWhen: "Fertig, wenn",
	firstAsk: "Vor dem Beginn zu fragen",
	firstKeep: (say) => `Behalten: ${say}`,
	firstFrom: FROM_DE,
	firstShared: "Das Team kann es öffnen, also gehen Pfad, Überschrift und Datum mit, und nicht das Zitat",
	firstOnlyHere: "Nur auf diesem Computer, also geht das Zitat mit",
	firstTogether: (count) => `Ein Haken für ${count} Zitate: Sie kommen aus derselben Stelle`,
	firstCheck: (check) => `So lässt es sich prüfen: ${check}`,
	firstPlace: (old) =>
		`Er kommt an das Ende der Beschreibung, unter die Überschrift „First prompt for an agent“. ${old === null ? "Der Text darüber bleibt, wie er ist." : `Er ersetzt den vom ${onDe(old)}. Aller andere Text bleibt, wie er ist.`}`,
	firstLong: (length) =>
		`Er hat ${length.toLocaleString("de")} Zeichen, zu viele für die Beschreibung. Er kann in einen Kommentar.`,
	firstCopy: "Kopieren",
	firstAnew: "Neu beginnen",
	firstWithout: (count) => `Noch einmal schreiben, ohne ${count === 1 ? "1 Zitat" : `${count} Zitate`}`,
	firstPut: (key) => `In ${key} einfügen`,
	firstComment: (key) => `Als Kommentar zu ${key}`,
	firstDone: (key) => `${key} hat jetzt den ersten Prompt, am Ende seiner Beschreibung.`,
	firstDoneComment: (key) => `${key} hat jetzt den ersten Prompt, als Kommentar.`,
	firstUnknown: "Unklar, ob Jira ihn angenommen hat. Sieh dir das Ticket an, bevor du noch einmal drückst.",
	firstChanged:
		"Jemand hat inzwischen den ersten Prompt in diesem Ticket geändert oder das Ticket in ein anderes Projekt verschoben. Es wurde nichts gesendet. Sieh dir das Ticket an und beginne dann neu.",
	firstUnclear:
		"Der erste Prompt in diesem Ticket wurde in Jira geändert, und es ist unklar, wo er endet. Es wurde nichts gesendet. Lösche ihn dort, oder schreibe diesen als Kommentar.",
	firstFull: "Mit ihm wäre die Beschreibung zu lang für Jira. Es wurde nichts gesendet. Er kann in einen Kommentar.",
};
