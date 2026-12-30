// The texts of the page "Savings", in English and German. Amounts are USD.

import type { Kind } from "./kinds.ts";
import { jiraBoardPlugin } from "./plugin.ts";
import type { Range } from "./savings.ts";

/** Numbers, days and months in the words of one language. */
function wordsOf(locale: "en" | "de", to: string) {
	const price = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 3 });
	const whole = new Intl.NumberFormat(locale);
	const longDay = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" });
	const longMonth = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" });
	const onlyMonth = new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" });
	return {
		number: (value: number) => whole.format(value),
		price: (usd: number) => `${price.format(usd)} USD`,
		range: (range: Range) => {
			// A sum of fractions can miss its last digits.
			const low = millionths(range.low);
			const high = millionths(range.high);
			if (low === 0 && high === 0) return "0 USD";
			const first = Math.max(firstDigit(low), firstDigit(high));
			const print = (least: number) => {
				const digits = Math.max(2, least);
				const { format } = new Intl.NumberFormat(locale, {
					minimumFractionDigits: digits,
					maximumFractionDigits: digits,
				});
				return [format(low), format(high)] as const;
			};
			const short = print(first);
			// One more digit when the two amounts look the same.
			const [from, end] = low !== high && short[0] === short[1] ? print(first + 1) : short;
			return `${from === end ? end : `${from} ${to} ${end}`} USD`;
		},
		day: (day: string) => longDay.format(new Date(day)),
		month: (month: string) => longMonth.format(new Date(month)),
		onlyMonth: (month: string) => onlyMonth.format(new Date(month)),
	};
}

const millionths = (usd: number) => Math.round(usd * 1_000_000) / 1_000_000 + 0;

/** The place after the point of the first digit of `usd` that is not 0. */
const firstDigit = (usd: number) => (usd === 0 ? 0 : -Math.floor(Math.log10(Math.abs(usd))));

/** The time of a report: its first and last month as `2026-12`, or all of it since a day. */
export type When =
	| { readonly kind: "months"; readonly first: string; readonly last: string }
	| { readonly kind: "since"; readonly day: string };

const inEn = wordsOf("en", "to");
const inDe = wordsOf("de", "bis");

const whenEn = (when: When) => {
	if (when.kind === "since") return `Since ${inEn.day(when.day)}`;
	const { first, last } = when;
	return first === last ? `In ${inEn.month(first)}` : `From ${inEn.onlyMonth(first)} to ${inEn.month(last)}`;
};

const whenDe = (when: When) => {
	if (when.kind === "since") return `Seit dem ${inDe.day(when.day)}`;
	const { first, last } = when;
	return first === last ? `Im ${inDe.month(first)}` : `Von ${inDe.onlyMonth(first)} bis ${inDe.month(last)}`;
};

const KINDS_EN: Readonly<Record<Kind, string>> = {
	board: "Open a board",
	ticket: "Open a ticket",
	search: "Search for tickets",
	form: "Open the form of a new ticket",
	person: "Find a person",
	projects: "List the projects",
	make: "Make a ticket",
	change: "Change a field",
	move: "Move a ticket",
	comment: "Write a comment",
	link: "Add a web link",
};

const KINDS_DE: Readonly<Record<Kind, string>> = {
	board: "Ein Board öffnen",
	ticket: "Ein Ticket öffnen",
	search: "Tickets suchen",
	form: "Das Formular für ein neues Ticket öffnen",
	person: "Eine Person finden",
	projects: "Die Projekte auflisten",
	make: "Ein Ticket anlegen",
	change: "Ein Feld ändern",
	move: "Ein Ticket verschieben",
	comment: "Einen Kommentar schreiben",
	link: "Einen Weblink hinzufügen",
};

/** What the first sentence says. `here`: what the steps cost in Pi Roam, `null` when no agent did one. */
type Said = {
	readonly when: When;
	readonly count: number;
	readonly here: Range | null;
	readonly there: Range;
	readonly model: string;
};

const en = {
	savingsTitle: "Savings",
	savingsIntro: "What your work in Jira would have cost if an AI assistant had done it. Every amount is an estimate.",
	savingsBack: "Back to the settings",
	savingsReading: "Reading the counts…",
	savingsPeriod: "Time",
	savingsMonth: "This month",
	savingsLast: "Last month",
	savingsQuarter: "This quarter",
	savingsAll: "All",

	savingsSaid: ({ when, count, here, there, model }: Said) => {
		const steps = `${count === 1 ? "1 step" : `${inEn.number(count)} steps`} in Jira from Pi Roam`;
		return [
			here === null
				? `${whenEn(when)}, ${steps} used no AI and cost nothing extra.`
				: `${whenEn(when)}, ${steps} cost ${inEn.range(here)} for AI, because agents did a part of them.`,
			`An AI assistant would have cost about ${inEn.range(there)} for the same work, with ${model} (estimate).`,
		].join(" ");
	},
	savingsNone: (when: When, began: string) =>
		`${whenEn(when)}, no step in Jira was counted. The count began on ${inEn.day(began)}.`,
	savingsNever:
		"No step was counted yet: the count begins when this Pi first uses a real Jira. The demo does not count.",

	savingsTable: "What each kind of step would have cost",
	savingsStep: "Step",
	savingsCount: "How often",
	savingsMcp: "AI assistant (MCP)",
	savingsRest: "Pi Roam (REST)",
	savingsSaved: "Saved",
	savingsTotal: "All steps",
	savingsKind: (kind: Kind) => KINDS_EN[kind],
	savingsNumber: inEn.number,
	savingsRange: inEn.range,
	savingsNote:
		"The first amount is the low estimate, the second the high one. Where one amount stands alone, both are the same or almost the same. MCP is the way of Atlassian for AI assistants. REST is the direct way that Pi Roam takes.",
	savingsCopy: "Copy as Markdown",
	savingsCopied: "Copied",
	savingsCopyError: "The browser did not allow the copy",
	savingsCsv: "Save as CSV",
	savingsWait:
		"Your new price is not saved yet, so the amounts still use the old one. Press Enter in its field below, then copy or save the report.",

	savingsCompare: "Compare with",
	savingsModel: "AI model",
	savingsPercent: "Your price in percent of the list price",
	savingsPercentWhy: "100 is the list price. With a discount of 20 percent, write 80.",
	savingsPercentWrong: "Not saved: write a whole number from 1 to 100.",

	savingsHow: "How this is calculated",
	savingsFrom: (source: string, day: string) => `${source}, read on ${inEn.day(day)}`,
	savingsOwn: (day: string) => `Own estimate of ${inEn.day(day)}`,
	savingsHowCount: "What counts",
	savingsHowCountBody:
		"One step is one thing that a person or an agent did here, such as opening a board or moving a ticket. A search counts one time, however many words you try. What the pages read by themselves does not count, and neither does a step that failed. No name, no ticket and no text is kept.",
	savingsHowCalls: "What an AI assistant does for a step",
	savingsHowCallsBody:
		"It asks Atlassian one or two times, and writes each question itself. The table below has the numbers. They come from the descriptions of the tools. Nobody ran them for this page.",
	savingsHowSession: "What it reads again",
	savingsHowSessionBody: (tokens: number) =>
		`With each question the AI model reads its whole conversation again. We take ${inEn.number(tokens)} tokens for that. A token is a piece of a word, about 4 letters. AI models are paid by the token.`,
	savingsHowSize: "How long the answers are",
	savingsHowSizeBody: (low: number, high: number) =>
		`Pi Roam measures each answer of Jira. High estimate: the assistant gets all of it, 1 token for ${high} bytes. Low estimate: Atlassian shortens it to a third, 1 token for ${low} bytes. The form of a new ticket and the list of projects are read for many steps at once, so they have fixed sizes in the table below.`,
	savingsHowPrice: (model: string) => `The price of ${model}`,
	savingsHowPriceBody: (
		{ fresh, again, written }: { readonly fresh: number; readonly again: number; readonly written: number },
		percent: number,
	) =>
		`List price for a million tokens: ${inEn.price(fresh)} to read them, ${inEn.price(again)} to read them again, ${inEn.price(written)} to write them. You pay ${percent} percent of that.`,
	savingsHowHere: "What Pi Roam costs",
	savingsHowHereBody:
		"A press on a page uses no AI, so it costs 0 USD. When a new session or Commandr gets the text of a ticket, an agent reads it. That counts as one question. Both estimates price the whole answer of Jira, but the agent can get less. So for a long ticket the saving can be small or below zero.",
	savingsHowSame: "What costs the same on both ways",
	savingsHowSameBody: (same: {
		readonly jira: number;
		readonly claude: number;
		readonly allowance: number;
		readonly credit: number;
	}) =>
		`These are list prices, and no part of the saving. Jira Enterprise: ${inEn.number(same.jira)} USD a year for 100 users. Claude Enterprise: ${inEn.number(same.claude)} USD a month for each user, and the use of the models on top. Atlassian gives each user ${same.allowance} credits a month in each app for its own AI, Rovo, and takes ${inEn.price(same.credit)} for each further one. The steps of this page need none.`,
	savingsHowNot: "What is not measured",
	savingsHowNotBody:
		"Pi Roam did not ask an AI assistant to do these steps. So the real cost can be outside of the estimate.",
	savingsWork: "The numbers for one step",
	savingsWorkCalls: "Questions to Atlassian",
	savingsWorkWritten: "Tokens written",
	savingsWorkAnswer: "Tokens of the answer",
	savingsMeasured: "measured",
	savingsTokens: (low: number, high: number) => `${inEn.number(low)} to ${inEn.number(high)}`,
};

const de: typeof en = {
	savingsTitle: "Ersparnis",
	savingsIntro:
		"Was eure Arbeit in Jira gekostet hätte, wenn ein KI-Assistent sie gemacht hätte. Jeder Betrag ist eine Schätzung.",
	savingsBack: "Zurück zu den Einstellungen",
	savingsReading: "Die Zahlen werden gelesen…",
	savingsPeriod: "Zeit",
	savingsMonth: "Dieser Monat",
	savingsLast: "Letzter Monat",
	savingsQuarter: "Dieses Quartal",
	savingsAll: "Alles",

	savingsSaid: ({ when, count, here, there, model }) => {
		const steps = `${count === 1 ? "1 Schritt" : `${inDe.number(count)} Schritte`} in Jira aus Pi Roam`;
		return [
			here === null
				? `${whenDe(when)}: ${steps}, ohne KI und ohne extra Kosten.`
				: `${whenDe(when)}: ${steps}, mit ${inDe.range(here)} für KI, weil Agenten einen Teil davon machten.`,
			`Ein KI-Assistent hätte für dieselbe Arbeit etwa ${inDe.range(there)} gekostet, mit ${model} (Schätzung).`,
		].join(" ");
	},
	savingsNone: (when, began) =>
		`${whenDe(when)} wurde kein Schritt in Jira gezählt. Die Zählung begann am ${inDe.day(began)}.`,
	savingsNever:
		"Noch wurde kein Schritt gezählt: Die Zählung beginnt, wenn dieses Pi zum ersten Mal ein echtes Jira benutzt. Die Demo zählt nicht.",

	savingsTable: "Was jede Art von Schritt gekostet hätte",
	savingsStep: "Schritt",
	savingsCount: "Wie oft",
	savingsMcp: "KI-Assistent (MCP)",
	savingsRest: "Pi Roam (REST)",
	savingsSaved: "Gespart",
	savingsTotal: "Alle Schritte",
	savingsKind: (kind) => KINDS_DE[kind],
	savingsNumber: inDe.number,
	savingsRange: inDe.range,
	savingsNote:
		"Der erste Betrag ist die niedrige Schätzung, der zweite die hohe. Wo nur ein Betrag steht, sind beide gleich oder fast gleich. MCP ist der Weg von Atlassian für KI-Assistenten. REST ist der direkte Weg, den Pi Roam nimmt.",
	savingsCopy: "Als Markdown kopieren",
	savingsCopied: "Kopiert",
	savingsCopyError: "Der Browser hat das Kopieren nicht erlaubt",
	savingsCsv: "Als CSV speichern",
	savingsWait:
		"Euer neuer Preis ist noch nicht gespeichert, die Beträge gelten noch für den alten. Drücke Enter in seinem Feld unten, dann kannst du den Bericht kopieren oder speichern.",

	savingsCompare: "Vergleichen mit",
	savingsModel: "KI-Modell",
	savingsPercent: "Euer Preis in Prozent des Listenpreises",
	savingsPercentWhy: "100 ist der Listenpreis. Bei einem Rabatt von 20 Prozent schreibe 80.",
	savingsPercentWrong: "Nicht gespeichert: Schreibe eine ganze Zahl von 1 bis 100.",

	savingsHow: "So ist das gerechnet",
	savingsFrom: (source, day) => `${source}, gelesen am ${inDe.day(day)}`,
	savingsOwn: (day) => `Eigene Schätzung vom ${inDe.day(day)}`,
	savingsHowCount: "Was zählt",
	savingsHowCountBody:
		"Ein Schritt ist eine Sache, die eine Person oder ein Agent hier getan hat, zum Beispiel ein Board öffnen oder ein Ticket verschieben. Eine Suche zählt einmal, egal wie viele Wörter du versuchst. Was die Seiten von selbst lesen, zählt nicht, und ein Schritt, der nicht gelang, auch nicht. Kein Name, kein Ticket und kein Text wird aufgehoben.",
	savingsHowCalls: "Was ein KI-Assistent für einen Schritt tut",
	savingsHowCallsBody:
		"Er fragt Atlassian ein- oder zweimal und schreibt jede Frage selbst. Die Zahlen stehen in der Tabelle unten. Sie kommen aus den Beschreibungen der Werkzeuge. Niemand hat sie für diese Seite ausgeführt.",
	savingsHowSession: "Was er noch einmal liest",
	savingsHowSessionBody: (tokens) =>
		`Bei jeder Frage liest das KI-Modell sein ganzes Gespräch noch einmal. Wir nehmen dafür ${inDe.number(tokens)} Token an. Ein Token ist ein Stück eines Wortes, etwa 4 Buchstaben. KI-Modelle werden nach Token bezahlt.`,
	savingsHowSize: "Wie lang die Antworten sind",
	savingsHowSizeBody: (low, high) =>
		`Pi Roam misst jede Antwort von Jira. Hohe Schätzung: Der Assistent bekommt alles, 1 Token für ${high} Byte. Niedrige Schätzung: Atlassian kürzt es auf ein Drittel, 1 Token für ${low} Byte. Das Formular für ein neues Ticket und die Liste der Projekte werden für viele Schritte auf einmal gelesen. Sie haben deshalb feste Größen in der Tabelle unten.`,
	savingsHowPrice: (model) => `Der Preis von ${model}`,
	savingsHowPriceBody: ({ fresh, again, written }, percent) =>
		`Listenpreis für eine Million Token: ${inDe.price(fresh)} zum Lesen, ${inDe.price(again)} zum erneuten Lesen, ${inDe.price(written)} zum Schreiben. Ihr zahlt ${percent} Prozent davon.`,
	savingsHowHere: "Was Pi Roam kostet",
	savingsHowHereBody:
		"Ein Druck auf einer Seite braucht keine KI und kostet deshalb 0 USD. Wenn eine neue Sitzung oder Commandr den Text eines Tickets bekommt, liest ihn ein Agent. Das zählt als eine Frage. Beide Schätzungen rechnen mit der ganzen Antwort von Jira, aber der Agent kann weniger bekommen. Bei einem langen Ticket kann die Ersparnis deshalb klein sein oder unter null liegen.",
	savingsHowSame: "Was auf beiden Wegen gleich viel kostet",
	savingsHowSameBody: (same) =>
		`Das sind Listenpreise, und sie sind kein Teil der Ersparnis. Jira Enterprise: ${inDe.number(same.jira)} USD im Jahr für 100 Personen. Claude Enterprise: ${inDe.number(same.claude)} USD im Monat für jede Person, dazu kommt die Nutzung der Modelle. Atlassian gibt jeder Person ${same.allowance} Credits im Monat in jeder App für seine eigene KI, Rovo, und nimmt ${inDe.price(same.credit)} für jeden weiteren. Die Schritte dieser Seite brauchen keine.`,
	savingsHowNot: "Was nicht gemessen ist",
	savingsHowNotBody:
		"Pi Roam hat keinen KI-Assistenten diese Schritte machen lassen. Die echten Kosten können deshalb außerhalb der Schätzung liegen.",
	savingsWork: "Die Zahlen für einen Schritt",
	savingsWorkCalls: "Fragen an Atlassian",
	savingsWorkWritten: "Geschriebene Token",
	savingsWorkAnswer: "Token der Antwort",
	savingsMeasured: "gemessen",
	savingsTokens: (low, high) => `${inDe.number(low)} bis ${inDe.number(high)}`,
};

/** The texts of the page. As with `settingsMessages`, each name has to be another one than in `messages`. */
export const savingsMessages = jiraBoardPlugin.messages({ en, de });
