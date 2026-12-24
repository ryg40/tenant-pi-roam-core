// How a tool call shows as text: its argument in one line, its header, and its output without the codes of a terminal.
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

const ARGUMENT_MAX = 140;
const OUTPUT_LINES = 1500;
const OUTPUT_CHARS = 120_000;

const SHELL_TOOLS = new Set(["bash", "shell", "exec", "sh", "zsh"]);
const READ_TOOLS = new Set(["read", "read_file"]);

/** The fields that say most about a call, the best first. */
const TELLING = [
	..."command cmd file_path path code query url uri pattern skill prompt description question name".split(" "),
];

// biome-ignore lint/suspicious/noControlCharactersInRegex: the codes of a terminal are control characters
const TERMINAL_CODES = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[[0-9;?]*[ -/]*[@-~]/g;

/** The argument of a call in one line. */
export function argumentOf(input) {
	if (input === null || input === undefined) return "";
	if (typeof input !== "object") return oneLine(`${input}`);
	const telling = TELLING.map((name) => input[name]).find((value) => typeof value === "string" && value.trim() !== "");
	if (telling !== undefined) return oneLine(telling);
	const pairs = Object.entries(input).filter(([, value]) => value !== undefined && value !== null && value !== "");
	const words = pairs.map(([name, value]) => `${name}=${typeof value === "string" ? value : JSON.stringify(value)}`);
	return oneLine(words.join(" "));
}

/** The first lines of a call as its header: `$ make`, `read notes.md:1-20`, `web_search query`. */
export function headerOf(tool, input) {
	const fields = typeof input === "object" && input !== null ? input : {};
	const name = tool.toLowerCase();
	if (SHELL_TOOLS.has(name)) {
		const command = typeof input === "string" ? input : (fields.command ?? fields.cmd);
		return `$ ${(typeof command === "string" && firstLines(command, 6, 700)) || tool}`;
	}
	if (READ_TOOLS.has(name)) {
		const path = typeof input === "string" ? input : (fields.file_path ?? fields.path);
		return typeof path === "string" && path.trim() !== "" ? `read ${path.trim()}${rangeOf(fields)}` : "read";
	}
	if (typeof fields.code === "string" && fields.code.trim() !== "") {
		const code = firstLines(fields.code, 4, 400);
		return `${tool}${code.includes("\n") ? "\n" : " "}${code}`;
	}
	return `${tool} ${argumentOf(input)}`.trim();
}

function rangeOf({ offset, limit }) {
	if (!Number.isFinite(offset)) return "";
	return Number.isFinite(limit) && limit > 0 ? `:${offset}-${offset + limit - 1}` : `:${offset}`;
}

/** The output of a tool, `{ output, truncated }`. `other` is its text when the content has none. */
export function outputOf(content, other = "") {
	const text = (contentText(content) || other)
		.replace(TERMINAL_CODES, "")
		.replace(/\r\n?/g, "\n")
		// `(?<!\n)`: only from the start of a run of line ends.
		.replace(/(?<!\n)\n+$/, "");
	const lines = text.split("\n");
	const kept = lines.length > OUTPUT_LINES ? lines.slice(0, OUTPUT_LINES).join("\n") : text;
	const output = kept.slice(0, OUTPUT_CHARS);
	return { output, truncated: output.length < text.length };
}

function contentText(content) {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return content ? JSON.stringify(content, null, 2) : "";
	return content
		.filter((part) => typeof part === "object" && part !== null)
		.map((part) => {
			if (part.type === "image") return "[image]";
			const text = part.text ?? part.content;
			return typeof text === "string" ? text : JSON.stringify(part);
		})
		.join("\n");
}

/** `text` as one line of at most `max` characters. */
export function oneLine(text, max = ARGUMENT_MAX) {
	const line = text.replace(/\s+/g, " ").trim();
	return line.length <= max ? line : `${line.slice(0, max - 1)}…`;
}

function firstLines(text, most, chars) {
	const lines = text.replace(/\r\n?/g, "\n").trim().split("\n");
	const more = lines.length > most ? `\n… (${lines.length - most} more lines)` : "";
	const start = `${lines.slice(0, most).join("\n")}${more}`;
	return start.length <= chars ? start : `${start.slice(0, chars - 1)}…`;
}
