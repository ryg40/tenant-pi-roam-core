// What an agent types into a terminal, as the lines that the command rules judge. A key that edits a line (`C-u`,
// `BSpace`, `Left`) and a control character in a text are no characters of a command. What the shell gets depends on the
// key: `C-u` drops the text before it, `End` at the end of a line changes nothing. So the text before and the text after
// one are lines of their own, and the text without them is judged too.

/** The lines that `typed`, the text that a terminal gets, can give to a shell. */
export function linesOf(typed: string): string[] {
	const text = typed.replaceAll("\r", "\n");
	const parts = [text.split(SEQUENCE), text.split(CONTROL)];
	return [...new Set(parts.flatMap((split) => [...split, split.join("")]))].filter((line) => line.trim() !== "");
}

/** What the terminal tools' `send` types for `keys`; a key without a character is `BREAK`. */
export function typedBy(keys: readonly string[]): string {
	return keys.map(typedByOne).join("");
}

/** The control characters but Tab and a line end. */
const CONTROL = /[^\P{Cc}\t\n]/u;

/**
 * A control character with the rest of an escape sequence: `ESC [ ... letter`, `ESC O letter`, `ESC` and one character.
 * A program that knows no sequences takes that rest as text, so the text is also split at `CONTROL` alone.
 */
// biome-ignore lint/suspicious/noControlCharactersInRegex: an escape character starts what it finds.
const SEQUENCE = /\x1b(?:\[[0-?]*[ -/]*[@-~]|O.|[^\x1b])|[^\P{Cc}\t\n]/su;

/** What stands for a key without a character. */
const BREAK = "\0";

/** tmux's names for keys, as `apps/roam/plugins/terminals/keys.ts` reads them; every other name is typed as text. */
const NAMED =
	/^(?:Enter|Escape|B?Tab|BSpace|Space|Up|Down|Left|Right|Home|End|PageUp|PgUp|PPage|PageDown|PgDn|NPage|IC|Insert|DC|Delete|F[1-9]|F1[0-2])$/;

function typedByOne(key: string): string {
	const [, modifiers = "", rest = ""] = /^((?:[CMS]-(?=.))*)([\s\S]*)$/.exec(key) ?? [];
	const caret = rest.length === 2 && rest.startsWith("^");
	const name = caret ? rest.slice(1) : rest;
	const named = NAMED.test(name);
	// One character alone is text; with a modifier it is a key.
	if (!named && (name === key || [...name].length !== 1)) return key;
	if (caret || modifiers.includes("C")) {
		if (/^[jm]$/i.test(name)) return "\n";
		return name === "[" ? "\x1b" : BREAK;
	}
	if (modifiers.includes("M")) return BREAK;
	// Shift alone types the character.
	if (name === "Space") return " ";
	if (!named) return name.toUpperCase();
	if (modifiers !== "") return BREAK;
	return PLAIN[name] ?? BREAK;
}

/** The named keys that are a character, or start an escape sequence, when no modifier is held. */
const PLAIN: Readonly<Record<string, string>> = { Enter: "\n", Tab: "\t", Escape: "\x1b" };
