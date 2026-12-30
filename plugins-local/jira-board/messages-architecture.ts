// The texts of "Architecture": its form, its result, and the headings of the text that goes out. English and German.

import type { ArchitectureStep, ArchitectureWhy } from "./own-architecture.ts";

const WHY_EN: Readonly<Record<ArchitectureWhy, string>> = {
	unread: "A ticket could not be read from Jira, so there is no architecture.",
	late: "It took more than three minutes, so it was stopped. Try fewer tickets or another model.",
	ended: "Pi was restarted before the answer came.",
	session: "The session for the answer could not be used.",
	"no-repository":
		"The folder of this Jira project is no Git repository on this computer. Choose another one under “First prompt” in a ticket.",
	"other-repository":
		"Another repository counts for this Jira project by now, so nothing was searched. Choose the tickets once more.",
};

const WHY_DE: Readonly<Record<ArchitectureWhy, string>> = {
	unread: "Ein Ticket konnte nicht aus Jira gelesen werden, deshalb gibt es keine Architektur.",
	late: "Es dauerte mehr als drei Minuten und wurde angehalten. Versuche es mit weniger Tickets oder einem anderen Modell.",
	ended: "Pi wurde neu gestartet, bevor die Antwort kam.",
	session: "Die Sitzung für die Antwort konnte nicht benutzt werden.",
	"no-repository":
		"Der Ordner dieses Jira-Projekts ist kein Git-Repository auf diesem Computer. Wähle einen anderen in einem Ticket unter „Erster Prompt“.",
	"other-repository":
		"Für dieses Jira-Projekt zählt inzwischen ein anderes Repository, deshalb wurde nichts gesucht. Wähle die Tickets noch einmal.",
};

const STEP_EN: Readonly<Record<ArchitectureStep, string>> = {
	reads: "Reading the tickets",
	searches: "Searching the repository for what is known",
	writes: "Writing the requirements and the design",
};

const STEP_DE: Readonly<Record<ArchitectureStep, string>> = {
	reads: "Die Tickets werden gelesen",
	searches: "Im Repository wird gesucht, was bekannt ist",
	writes: "Anforderungen und Entwurf werden geschrieben",
};

/** What a quote belongs to. The model can name a passage that is not there: that one has no source. */
const about = (id: string, from: string) => (from === "" ? id : `${id}, ${from}`);

/** English. */
export const architectureEn = {
	archTitle: "Architecture from tickets",
	archIntro:
		"Tick the tickets with the requirements. A model takes each requirement out of them and proposes the smallest design that meets all.",
	archEpic: (name: string) => `Tickets of ${name}`,
	archNoEpic: "Tickets without an epic",
	archAll: "All tickets of the board",
	archShowAll: "Show all tickets of the board",
	archMost: (count: number) => `${count} tickets are the most for one architecture.`,
	archModel: "Written by",
	archModelUsual: "This is the model of your new sessions. You can take another one for this architecture.",
	archNoModel: "No model provider is signed in. Sign in to one in the settings of Pi first.",
	archNothingToJira: "Nothing goes to Jira.",
	archSearch: "What is known on this computer",
	archSearchIn: (folder: string) => `The search looks in ${folder}, the repository of this Jira project.`,
	archSearchNone:
		"No repository is chosen for this Jira project, so nothing is searched, and only the tickets count. You can choose one under “First prompt” in a ticket.",
	archSearchOther:
		"A ticked ticket is of another Jira project than this board, so nothing is searched, and only the tickets count.",
	archTime: "About one minute, three at most",
	archLast: "Show the last one",
	archWrite: "Write it",
	archBusy: "Your last architecture on this board is still at work.",
	archStep: (step: ArchitectureStep) => STEP_EN[step],
	archMayClose:
		"This takes about one minute, and three at most. When you close this window, it stops. When the link is lost or your phone sleeps, it goes on, and the result waits for you here.",
	archStop: "Stop",
	archStopped: "Stopped. There is no architecture.",
	archWhy: (why: ArchitectureWhy) => WHY_EN[why],
	archNew: "Choose tickets",
	archFrom: (keys: readonly string[]) => `Written by a model from ${keys.join(", ")}. Check it before you build it.`,
	archDropped: (count: number) => (count === 1 ? "1 quote is left out" : `${count} quotes are left out`),
	archDroppedWhy:
		"These words do not stand in their source, so the server took out the line with them. The design can still build on it.",
	archDroppedLine: (id: string, from: string, quote: string) => `${about(id, from)}: “${quote}”`,
	archDroppedText: (ids: readonly string[]) => `Left out, since the quote was not in its source: ${ids.join(", ")}.`,
	archConflicts: "To clear up between the tickets",
	archRequirements: "Requirements",
	archKnown: "What is known already",
	archKnownWho:
		"Everybody who can open the ticket will read these quotes. Take the tick off what they should not see.",
	archKeep: (quote: string) => `Keep the quote “${quote}”`,
	archDesign: "Design",
	archDecisions: "Decisions",
	archInstead: (other: string) => `Instead of: ${other}`,
	archSteps: "Steps",
	archCheck: (check: string) => `Check: ${check}`,
	archAssumptions: "Assumptions: no ticket says this",
	archOpen: "Open questions",
	archQuote: (quote: string) => `“${quote}”`,
	archCopy: "Copy",
	archCopied: "Copied",
	archNotCopied: "It could not be copied. Mark the text and copy it by hand.",
	archTarget: "Ticket for the comment",
	archAdd: (key: string) => `Add it to ${key} as a comment`,
	archWho: (key: string) => `Everybody who can open ${key} can read the comment.`,
	archAdded: (key: string) => `${key} has the architecture as a new comment.`,
	archClose: "Close",
	archUnknown: (key: string) =>
		`Not known whether ${key} has the comment. Look at the ticket before you send it again.`,
	archLong: "The text is too long for one comment. Copy it, or take fewer tickets.",
	archAgain: (count: number) =>
		count === 1 ? "Write it again without 1 quote" : `Write it again without ${count} quotes`,
	archAgainWhy: "The model does not see these quotes any more. Until then this text does not go out.",
};

/** German: the same texts as in English. */
export const architectureDe: typeof architectureEn = {
	archTitle: "Architektur aus Tickets",
	archIntro:
		"Hake die Tickets mit den Anforderungen an. Ein Modell nimmt jede Anforderung daraus und schlägt den kleinsten Entwurf vor, der alle erfüllt.",
	archEpic: (name: string) => `Tickets von ${name}`,
	archNoEpic: "Tickets ohne Epic",
	archAll: "Alle Tickets des Boards",
	archShowAll: "Alle Tickets des Boards zeigen",
	archMost: (count: number) => `Mehr als ${count} Tickets gehen nicht in eine Architektur.`,
	archModel: "Geschrieben von",
	archModelUsual: "Das ist das Modell deiner neuen Sitzungen. Für diese Architektur kannst du ein anderes nehmen.",
	archNoModel: "Kein Modellanbieter ist angemeldet. Melde dich zuerst in den Einstellungen von Pi bei einem an.",
	archNothingToJira: "An Jira geht nichts.",
	archSearch: "Was auf diesem Computer bekannt ist",
	archSearchIn: (folder: string) => `Gesucht wird in ${folder}, dem Repository dieses Jira-Projekts.`,
	archSearchNone:
		"Für dieses Jira-Projekt ist kein Repository gewählt, also wird nichts gesucht, und es zählen nur die Tickets. Du kannst es in einem Ticket unter „Erster Prompt“ wählen.",
	archSearchOther:
		"Ein angehaktes Ticket gehört zu einem anderen Jira-Projekt als dieses Board, also wird nichts gesucht, und es zählen nur die Tickets.",
	archTime: "Etwa eine Minute, höchstens drei",
	archLast: "Die letzte zeigen",
	archWrite: "Schreiben",
	archBusy: "Deine letzte Architektur auf diesem Board ist noch in Arbeit.",
	archStep: (step: ArchitectureStep) => STEP_DE[step],
	archMayClose:
		"Das dauert etwa eine Minute, höchstens drei. Wenn du dieses Fenster schließt, hört es auf. Wenn die Verbindung verloren geht oder dein Telefon schläft, geht es weiter, und das Ergebnis wartet hier auf dich.",
	archStop: "Anhalten",
	archStopped: "Angehalten. Es gibt keine Architektur.",
	archWhy: (why: ArchitectureWhy) => WHY_DE[why],
	archNew: "Tickets wählen",
	archFrom: (keys: readonly string[]) =>
		`Von einem Modell geschrieben aus ${keys.join(", ")}. Prüfe es, bevor du danach baust.`,
	archDropped: (count: number) => (count === 1 ? "1 Zitat fehlt" : `${count} Zitate fehlen`),
	archDroppedWhy:
		"Diese Worte stehen nicht in ihrer Quelle, deshalb hat der Server die Zeile damit herausgenommen. Der Entwurf kann noch darauf bauen.",
	archDroppedLine: (id: string, from: string, quote: string) => `${about(id, from)}: „${quote}“`,
	archDroppedText: (ids: readonly string[]) => `Fehlt, weil das Zitat nicht in der Quelle stand: ${ids.join(", ")}.`,
	archConflicts: "Zwischen den Tickets zu klären",
	archRequirements: "Anforderungen",
	archKnown: "Was schon bekannt ist",
	archKnownWho: "Alle, die das Ticket öffnen können, lesen diese Zitate. Nimm den Haken weg, wo sie es nicht sollen.",
	archKeep: (quote: string) => `Das Zitat „${quote}“ behalten`,
	archDesign: "Entwurf",
	archDecisions: "Entscheidungen",
	archInstead: (other: string) => `Statt: ${other}`,
	archSteps: "Schritte",
	archCheck: (check: string) => `Prüfung: ${check}`,
	archAssumptions: "Annahmen: Kein Ticket sagt das",
	archOpen: "Offene Fragen",
	archQuote: (quote: string) => `„${quote}“`,
	archCopy: "Kopieren",
	archCopied: "Kopiert",
	archNotCopied: "Das Kopieren ging nicht. Markiere den Text und kopiere ihn von Hand.",
	archTarget: "Ticket für den Kommentar",
	archAdd: (key: string) => `Als Kommentar an ${key} hängen`,
	archWho: (key: string) => `Alle, die ${key} öffnen können, können den Kommentar lesen.`,
	archAdded: (key: string) => `${key} hat die Architektur als neuen Kommentar.`,
	archClose: "Schließen",
	archUnknown: (key: string) =>
		`Unklar, ob ${key} den Kommentar hat. Sieh dir das Ticket an, bevor du ihn noch einmal sendest.`,
	archLong: "Der Text ist zu lang für einen Kommentar. Kopiere ihn, oder nimm weniger Tickets.",
	archAgain: (count: number) => (count === 1 ? "Ohne 1 Zitat neu schreiben" : `Ohne ${count} Zitate neu schreiben`),
	archAgainWhy: "Das Modell sieht diese Zitate nicht mehr. Bis dahin geht dieser Text nicht hinaus.",
};
