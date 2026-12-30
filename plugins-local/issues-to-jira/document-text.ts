// The text of a document that belongs to a ticket: its parts, the hints that show in the form, and the name of its file.
// The page and the server use it. The file is in English whatever the language of the page is, because other people,
// agents and `hasGaps` read it. Nothing here writes a file.

/** The parts of a new document, in their order. */
export const PARTS = ["where", "done", "check", "undo"] as const;

/** A part of a new document that the person writes. */
export type Part = (typeof PARTS)[number];

const ASKED = "What was asked";

const HEADINGS: Readonly<Record<Part, string>> = {
	where: "Where it runs",
	done: "What was done",
	check: "How to check it",
	undo: "How to undo it",
};

/** What a hint says, for each part. Each one is one line, by which `cleanText` knows it again. */
export type Hints = Readonly<Record<Part, string>>;

/** English. */
export const HINTS_EN: Hints = {
	where: "[Which computer, service or account? Never write a password or a key: say where it is kept.]",
	done: "1. [One step on each line. Copy each command exactly as you ran it.]",
	check: "- [What can you look at, and what should you see there?]",
	undo: "1. [How does the old state come back? If it can't, say so.]",
};

/** German. */
export const HINTS_DE: Hints = {
	where: "[Welcher Computer, Dienst oder welches Konto? Schreibe nie ein Passwort oder einen Schlüssel: Sag, wo es liegt.]",
	done: "1. [Ein Schritt in jeder Zeile. Kopiere jeden Befehl genau so, wie du ihn ausgeführt hast.]",
	check: "- [Was kann man ansehen, und was sollte man dort sehen?]",
	undo: "1. [Wie kommt der alte Stand zurück? Wenn das nicht geht, sag es.]",
};

const ALL_HINTS = new Set([...Object.values(HINTS_EN), ...Object.values(HINTS_DE)]);

/** What stands in a part without text. */
const NOT_WRITTEN = "Not written yet.";

/** The text of the form for a new document. `asked`: the words of the ticket. */
export const newText = (asked: string, hints: Hints) =>
	[
		`## ${ASKED}\n\n${deeper(asked).trim()}`.trim(),
		...PARTS.map((part) => `## ${HEADINGS[part]}\n\n${hints[part]}`),
	].join("\n\n");

/** `text` of a file as the form shows it: a part that is not written yet has its hint again. */
export const withHints = (text: string, hints: Hints) =>
	linesOf(
		sectionsOf(text).map((section) => {
			const part = PARTS.find((one) => section.heading === `## ${HEADINGS[one]}`);
			return part !== undefined && isGap(section) ? { ...section, body: ["", hints[part], ""] } : section;
		}),
	);

/** `text` of the form as it is saved: no hint stands in it, and an empty part says that it is not written yet. */
export const cleanText = (text: string) =>
	linesOf(
		sectionsOf(text.replaceAll("\r\n", "\n")).map(({ heading, body: all }) => {
			const body = all.filter((line) => !ALL_HINTS.has(line.trim()));
			return { heading, body: heading !== undefined && body.every(isEmpty) ? ["", NOT_WRITTEN, ""] : body };
		}),
	);

/** Whether a part of `text` is not written yet. */
export const hasGaps = (text: string) => sectionsOf(text).some(isGap);

/** What a file is made of. */
export type DocumentFile = {
	/** `null`: the file does not begin with a title, so all of it is `text`. */
	readonly title: string | null;
	/** The table with the ticket below the title, `""` for none. The form does not show it. */
	readonly table: string;
	readonly text: string;
};

/** Takes a file apart. */
export function documentIn(file: string): DocumentFile {
	const whole = file.replaceAll("\r\n", "\n").trim();
	const found = /^# +(.*\S) *(?:\n+((?:\| *Ticket *\|.*)(?:\n\|.*)*))?(?:\n|$)/.exec(whole);
	if (found === null) return { title: null, table: "", text: whole };
	return { title: found[1]!, table: found[2] ?? "", text: whole.slice(found[0].length).trim() };
}

/** Puts a file together. */
export const fileOf = ({ title, table, text }: DocumentFile) =>
	`${[title === null ? "" : `# ${title}`, table, text.trim()].filter((part) => part !== "").join("\n\n")}\n`;

/** The table with the ticket. `address`: the page of the ticket, `""` for none; `repository`: `null` for none. */
export const tableOf = (ticket: string, address: string, repository: string | null, day: Date) =>
	[
		`| Ticket | ${address === "" ? ticket : `[${ticket}](${address})`} |`,
		"| --- | --- |",
		`| Repository | ${repository ?? "None"} |`,
		`| First written | ${day.toLocaleDateString("en-GB", { dateStyle: "long" })} |`,
	].join("\n");

/** The longest piece of a title in the name of a file. */
const NAME_MAX = 60;

/** The name of the file of a new document. The key at its start is what pairs it with its ticket. */
export function fileNameOf(ticket: string, title: string): string {
	const letters = title.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replaceAll("ß", "ss");
	const words = letters.replace(/[^a-z0-9]+/g, "-").slice(0, NAME_MAX);
	return `${`${ticket.toLowerCase()}-${words}`.replace(/-+/g, "-").replace(/-$/, "")}.md`;
}

/** Whether `name` is the name of a document of `ticket`: also of one that somebody wrote by hand. */
export const isOf = (ticket: string, name: string) => new RegExp(`^${ticket}(?![a-z0-9]).*\\.md$`, "i").test(name);

/** A part of a text: a heading of the second level, `undefined` for what stands before the first, and its lines. */
type Section = { readonly heading: string | undefined; readonly body: readonly string[] };

/** The parts of `text`. A line in a block of code is no heading, whatever it begins with. */
function sectionsOf(text: string): readonly Section[] {
	const sections: { heading: string | undefined; body: string[] }[] = [{ heading: undefined, body: [] }];
	for (const { line, isCode } of markedLines(text)) {
		if (!isCode && /^## /.test(line)) sections.push({ heading: line.trimEnd(), body: [] });
		else sections.at(-1)!.body.push(line);
	}
	return sections;
}

const linesOf = (sections: readonly Section[]) =>
	sections
		.flatMap(({ heading, body }) => (heading === undefined ? body : [heading, ...body]))
		.join("\n")
		.trim();

const isGap = ({ heading, body }: Section) => heading !== undefined && body.join("\n").trim() === NOT_WRITTEN;

/** Whether a line says nothing: a hint can be deleted without the mark of its list. */
const isEmpty = (line: string) => /^\s*(?:[-*]|\d+\.)?\s*$/.test(line);

/** `text` with its headings below the second level, so that those of a ticket are no parts of the document. */
function deeper(text: string): string {
	const lines = markedLines(text);
	const levels = lines.map(({ line, isCode }) => (isCode ? 0 : (/^#{1,6}(?= )/.exec(line)?.[0].length ?? 0)));
	const more = Math.max(0, 3 - Math.min(...levels.filter((level) => level > 0)));
	return lines
		.map(({ line }, at) =>
			levels[at] === 0 ? line : `${"#".repeat(Math.min(6, levels[at]! + more))}${line.slice(levels[at])}`,
		)
		.join("\n");
}

/** The lines of `text`, and whether each one stands in a block of code or is its edge. */
function markedLines(text: string): readonly { readonly line: string; readonly isCode: boolean }[] {
	let fence = "";
	return text.split("\n").map((line) => {
		const marks = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1] ?? "";
		if (fence === "") {
			fence = marks;
			return { line, isCode: marks !== "" };
		}
		// Only the same marks end it, as many or more, with nothing behind them.
		if (marks.startsWith(fence) && line.trim() === marks) fence = "";
		return { line, isCode: true };
	});
}
