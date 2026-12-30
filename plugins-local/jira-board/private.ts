// What stays on this computer: a passage with one of these goes to no model, so it can't come back in a text that a whole
// team reads. Out of a ticket only the keys go: the rest of it is the work. A pattern does not find everything; a person
// reads each quote too.

import { withoutEmails } from "./blocks-text.ts";
import { type Cut, withoutCredentials } from "./failure.ts";
import type { Block, Span } from "./own.ts";

// Each part has a limit, so that a long text costs no more than its length.

/** Keys by the form that their makers give them. One of the first kind that is cut off goes up to the end of the text. */
const KEYS: readonly RegExp[] = [
	/-----BEGIN [A-Z ]{0,40}PRIVATE KEY[\s\S]*?(?:-----END [A-Z ]{0,40}PRIVATE KEY-----|$)/g,
	/\b(?:sk|pk|rk)[-_](?:[a-z]{2,8}[-_])?[\w-]{16,}|\b(?:gh[pousr]_|github_pat_|glpat-|npm_|hvs\.|xox[abeprs]-|AIza|(?:AKIA|ASIA)[0-9A-Z])[\w-]{12,}/gi,
	/\beyJ[\w-]{16,}\.[\w-]{8,}(?:\.[\w-]*)?/g,
];

/**
 * The signs of the marks that `to-markdown.ts` and `blocks-text.ts` write around words, of Markdown in a document
 * (`_`) and of struck words in wiki text (`-`), for a class of signs. `\x60` is a backtick.
 */
const MARK = String.raw`*_~\x60-`;
/** The marks at one end of some words, one kind in the other. Four stars and more are a password that is left out. */
const MARKS = String.raw`(?!\*{4})[${MARK}]{0,8}`;

const NAME = String.raw`(?:(?:pass(?:word|wd|phrase|code|wort)|kennwort|secret|token|credential|api[ _-]?key|private[ _-]?key)s?|\bpw(?=["'${MARK}]{0,8}\s{0,3}(?:[:=|]|$)))["'${MARK}]{0,8}`;

/** The dot or the number of an entry in a list, at the beginning of its line. */
const itemUpTo = (digits: number) => String.raw`(?<=(?:^|\n)[^\S\n]{0,40})(?:[-*•]|\d{1,${digits}}[.)])[^\S\n]{1,4}`;
/** An entry of a list below the name of a secret: such a list can be long. */
const ENTRY = itemUpTo(4);
/** What is passed over before a value. It is short: in "Password:" and below it "4826. Tap OK." the number is the value. */
const ITEM = itemUpTo(2);
/** What a layout puts between a name and its value: blanks, an entry of a list, a ">" or the first line of a code block. */
const LAYOUT = String.raw`(?:${MARKS}\s{1,40})?(?:${ITEM}|(?:->|[-–—→•>])\s{1,4}|\x60{3}[^\s\x60]{0,20}\n\s{0,40})?`;
/** The same, with a mark before the value. */
const LEAD = String.raw`${LAYOUT}["'\x60*\s]{0,5}?`;

/** One kind of mark around a value: `**`, a quote or code. */
const WRAP = `[${MARK}]{1,3}|["']`;

/** What only stands for a value: `<password>`, `${KEY}`, `{key}`, `{{key}}`, `$KEY`, within the same marks at both ends. */
const PLACEHOLDER = String.raw`(?<outer>${WRAP})?(?<inner>${WRAP})?(?:<[^<>\n]{1,100}>|\$?\{[^{}\n]{1,100}\}|\$?\{\{[^{}\n]{1,100}\}\}|(?-i:\$[A-Z][A-Z0-9_]{0,100}))\k<inner>\k<outer>`;

/** Refuses a placeholder as all of the value: a password can begin so. It looks before any mark is passed over. */
const NO_PLACEHOLDER = String.raw`(?![=>]{0,2}${LAYOUT}${PLACEHOLDER}[.,;:)\]]{0,3}(?:\s|$))`;

/** A value in the quotes that an editor makes out of plain ones: English, German and French. It can have blanks. */
const CURLY = String.raw`(?:[“”„«»][^\n]{1,200}?[“”«»"]|[‘’‚‹›][^\n]{1,200}?[‘’‹›'])(?=[\s.,;:!?)\]|${MARK}]|$)`;

/** All up to the closing quote and what hangs on it, for a password with a quote inside, or up to a blank. */
const VALUE = String.raw`(?:[${MARK}]{0,8}(?:(?<quote>["'\x60])[^\n]*?\k<quote>(?:[^\s,;]\S*)?|${CURLY})|(?!\|(?:\s|$))[^\s"'\x60*]\S*)`;

/** What follows the colon of a time, as all of it: the "30" of "10:30". */
const MINUTES = String.raw`\d\d(?::\d\d)?(?:\.\d{1,6})?(?:Z|[ap]m)?[.,;)\]]{0,2}(?:\s|$)`;

/** What is no value beside a name without a sign: a line, an address, a plain word, also in code, up to three signs. */
const NO_VALUE = String.raw`(?!${LAYOUT}(?!${ITEM})(?:-{3}|https?:\/\/|(?<mark>["'${MARK}]{0,8})\(?[\p{L}_]+[.,;:)]{0,3}\k<mark>(?:\s|$)|[\p{L}\p{N}]\S{0,2}(?:\s|$)))`;

/** The words of a label that is the name of a secret: "Password", "DB password", "User / Password", "Password (live)". */
const LABEL = String.raw`(?:[\p{L}\p{N}.-]{1,30}(?:[^\S\n]|[^\S\n]?[/&][^\S\n]?)){0,2}[\p{L}\p{N}.-]{0,30}?${NAME}(?:[^\S\n](?:\(|(?:for|für|of|von)\b)[^\n|]{0,40}?[^\s|])?`;

/** A value that is all of the rest of its line. */
const ALONE = String.raw`(?:${MARKS}(?:${CURLY}|["'\x60][^\n]{1,200}?["'\x60])[${MARK}]{0,8}|\S+)[^\S\n]*$`;

/** A list directly below the name of a secret. When the name is an entry itself, the list stands deeper. */
const LIST = new RegExp(
	String.raw`^([^\S\n]{0,12})(?:(?!${ENTRY})|(?=[^\n]*\n\1[^\S\n]))[^\p{L}\n]{0,12}${LABEL}[:=]?${MARKS}[^\S\n]{0,40}\n{1,3}(?=([^\S\n]{0,40}))(?:\2${ENTRY}[^\n]*(?:\n|$))+`,
	"gimu",
);
/** An entry of it that is one value, below the line with the name. The first group stays. */
const LISTED = new RegExp(
	String.raw`((?<=\n)[^\S\n]*${ENTRY}${NO_PLACEHOLDER}${NO_VALUE}(?=${ALONE})["'${MARK}]{0,8}?)${VALUE}`,
	"gimu",
);
/** Refuses an entry that is a sentence: "Passwords:" and below it "- must be long". */
const NO_SENTENCE = String.raw`(?!${MARKS}\s{0,40}\n\s{0,40}${ITEM}\p{L}+[^\S\n]+\S)`;

/** The value of something with the name of a secret. What the first group finds stays. */
const NAMED: readonly RegExp[] = [
	// With words between the two, a time and an address are no value: "the token ends at 10:30".
	new RegExp(
		String.raw`(${NAME}(?:\s{0,3}[:=]|[^\n]{0,80}?(?::(?!\/\/|${MINUTES})|=))${NO_SENTENCE}${NO_PLACEHOLDER}[=>]{0,2}${LEAD})${VALUE}`,
		"giu",
	),
	// "The password is required" says none: one plain word does not count, nor does the address of a page.
	// With a mark before it or a "!" behind it the word does.
	new RegExp(
		String.raw`(${NAME}[^\n]{0,80}?\b(?:is|ist|was|lautet)\b(?=["'\s${MARK}])${NO_PLACEHOLDER}(?!${LAYOUT}(?:https?:\/\/|\(?\p{L}+[.,;:)]*(?:\s|$)))${LEAD})${VALUE}`,
		"giu",
	),
	// A label without a sign: the value stands in the next column, behind a dash, or alone on the line below.
	new RegExp(
		String.raw`((?:^[^\p{L}\n]{0,12}|\t|[^\S\n]{2})${LABEL}(?=[^\S\n]{0,40}\t[^\S\n]{0,40}\S|[^\S\n]{2,40}\S|\s(?:->|[-–—→])\s|\s{0,40}\n\s{0,40}(?:${ITEM}|>\s{1,4})?${ALONE})${NO_PLACEHOLDER}${NO_VALUE}${LEAD})${VALUE}`,
		"gimu",
	),
	new RegExp(
		String.raw`(\b[A-Z][A-Z0-9_]{0,60}(?:KEY|TOKEN|SECRET|PASS|PASSWORD|PWD)["']?\s{0,3}[:=]${NO_PLACEHOLDER}${LEAD})${VALUE}`,
		"g",
	),
	// An address with a name and a password in it.
	/(:\/\/)[^\s/@:]{1,100}:[^\s/@]{1,200}(?=@)/g,
	// The second value of a label that is a pair: "User / Password: ada / abc12". The rules above took the first one.
	new RegExp(
		String.raw`((?:\p{L}["'${MARK}]{0,8}\s{0,3}\/\s{0,3}["'${MARK}]{0,8}${LABEL}|credentials["'${MARK}]{0,8})(?:\s{0,3}[:=]|\t|[^\S\n]{2}|[^\S\n]{0,40}\n)\s{0,40}[^\n]{1,80}?\s\/(?=\s)${NO_PLACEHOLDER}${LEAD})${VALUE}`,
		"giu",
	),
];

/** A cell with the name of a secret and nothing else. Behind it in the same cell there can be a "|" and a value. */
const NAME_CELL = String.raw`[^\p{L}]{0,12}${LABEL}[^\p{L}\p{N}|]{0,4}`;
const IS_NAME = new RegExp(`^${NAME_CELL}$`, "iu");
const ROW_IN_CELL = new RegExp(String.raw`^((?:[^|]*\|){0,20}?${NAME_CELL}\|).*[^\s|].*$`, "iu");
const NO_SECRET = new RegExp(String.raw`^\s*(?:${PLACEHOLDER})?\s*$`, "iu");
const wordsOf = (cell: readonly Span[]) => cell.reduce((all, { text }) => all + text, "").replace(/\s+/g, " ");

/** `blocks` with "…" in each cell of a table below or behind the name of a secret, also for a plain word. */
export const withoutSecretCells = (blocks: readonly Block[]): Block[] =>
	blocks.map((block) => {
		if (block.kind !== "table") return block;
		const cells = block.rows.flat();
		let count = 0;
		const plain = block.rows.map((row) => row.map(() => count++));
		// A label can have a "|" of its own: "User\|Password".
		const namesOf = cells.map((cell) => Array.from(wordsOf(cell).split("|"), (part) => IS_NAME.test(part)));
		// Who wrote a table did not always mean the columns that Jira makes of it, so both ways to read it count.
		const grids = block.grid === undefined ? [plain] : [plain, block.grid];
		const secrets = grids.map((grid) => secretsIn(namesOf, grid, block.head));
		const shown = cells.map((cell, at): Span[] => {
			const words = wordsOf(cell);
			// A placeholder has the same marks everywhere. With others in it, "{{" and "}}" are signs of Jira.
			const isEmpty = cell.length > 1 ? words.trim() === "" : NO_SECRET.test(words);
			const isSecret = !isEmpty && secrets.some((all) => all.has(at));
			const text = isSecret ? "…" : words.replace(ROW_IN_CELL, "$1 …");
			return text === words ? cell : [{ text, marks: [], href: "", as: "text" }];
		});
		return { ...block, rows: plain.map((row) => row.map((at) => shown[at] ?? [])) };
	});

/** The numbers of the cells below or behind the name of a secret in `grid`. `namesOf`: which parts of each cell are one. */
function secretsIn(namesOf: readonly boolean[][], grid: readonly (readonly number[])[], head: boolean): Set<number> {
	const secrets = new Set<number>();
	// Heads stand above rows without the name. Else they are labels with their values: "||Live||Password||abc12||".
	const isHeads = head && grid.some((row, y) => y > 0 && !row.some((at) => namesOf[at]?.includes(true)));
	/** The columns with the name of a secret in a row above, and the most cells of such a row. */
	const named = new Set<number>();
	let most = 0;
	for (const [y, row] of grid.entries()) {
		const parts = row.map((at) => namesOf[at] ?? [false]);
		const names = parts.map((all) => all.includes(true));
		// In a row of heads a head stands behind a head. Behind the first one it can be a value: "||Password||abc12||".
		const isBehind = (x: number) => names.some((isName, at) => isName && at < x && (at === 0 || y > 0 || !isHeads));
		// A "|" in a cell can be meant as its end: "|C:\temp\|abc12|". When a cell is missing, nobody knows the column.
		const own = row.length < most ? parts.findIndex((all) => all.length > 1) : -1;
		for (const [x, at] of row.entries()) {
			// A merged name is not below or behind itself.
			if (names[x] && (row[x - 1] === at || grid[y - 1]?.[x] === at)) continue;
			if (isBehind(x) || named.has(x) || (own >= 0 && x >= own)) secrets.add(at);
		}
		if (names.includes(true)) most = Math.max(most, row.length);
		for (const [x, isName] of names.entries()) if (isName) named.add(x);
		// And where the name stands when each "|" is the end of a cell.
		for (const [x, isName] of parts.flat().entries()) if (isName) named.add(x);
	}
	return secrets;
}

/** What a teammate may know, and a text of this computer must not tell. */
const PRIVATE: readonly RegExp[] = [
	// Rather one passage too many than a password that is one plain word.
	new RegExp(String.raw`${NAME}[^\n]{0,80}?\b(?:is|ist|was|lautet)\b${NO_PLACEHOLDER}${LEAD}[^\s"'\x60]{6,}`, "i"),
	/[\w.+-]{1,64}(?:@|%40)[\w-]{1,63}\.[a-z]{2,}/i,
	// Networks that nobody reaches from outside.
	/(?<![\d.])(?:10\.\d{1,3}|192\.168|172\.(?:1[6-9]|2\d|3[01])|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])|169\.254)\.\d{1,3}\.\d{1,3}(?!\d)/,
	/(?<![\w:])f[cd][0-9a-f]{2}:[0-9a-f:]{2,40}/i,
	/\b[\w-]{1,63}\.(?:lan|local|internal|intranet|corp|home\.arpa|ts\.net)\b/i,
	// The home folder of a person has their name.
	/[/\\](?:home|Users)[/\\][\w.-]+|[/\\]root[/\\]/,
];

/** A long run of signs of all kinds: what a key looks like when nothing beside it says so. */
const RUN = /[\w+=-]{32,}/g;

/** `text` without emails and without what signs in to Jira: the rule for words that a person typed, and for titles. */
export const withoutSignIn = (text: string, cut?: Cut) => withoutEmails(withoutCredentials(text, cut), cut);

/** `text` of a ticket for a model: without emails, keys and passwords. `cut` gives what stands there, else "…". */
export function withoutKeys(text: string, cut: Cut = () => "…"): string {
	let clean = withoutSignIn(text, cut);
	for (const pattern of KEYS) clean = clean.replace(pattern, (key) => cut(key));
	clean = clean.replace(LIST, (list) =>
		list.replace(LISTED, (all, item: string) => `${item}${cut(all.slice(item.length))}`),
	);
	for (const pattern of NAMED)
		clean = clean.replace(pattern, (all, name: string) => `${name}${cut(all.slice(name.length))}`);
	return clean.replace(RUN, (run) => (/[a-z]/.test(run) && /[A-Z]/.test(run) && /\d/.test(run) ? cut(run) : run));
}

/** Whether `text` has a key, a password, an email address, a private network address or a home folder. */
export const isPrivate = (text: string): boolean =>
	PRIVATE.some((pattern) => pattern.test(text)) || withoutKeys(text) !== text;
