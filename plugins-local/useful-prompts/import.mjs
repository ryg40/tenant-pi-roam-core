// Writes the data of this plugin, `prompts.json` and the licence: the skills of pstack at one commit, with the adapted texts
// of `adapted/` beside the originals, and the concepts of `concepts/`, which come from its guide.
//
//   node import.mjs <checkout of https://github.com/cursor/plugins> <commit>
//
// It reads the objects of Git and not the files of the checkout, so a change there has no effect, and the same commit
// always gives the same bytes. The texts are data: nothing of them runs.

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { TOPICS, WEIGHTS } from "./groups.ts";
import { needsOf } from "./needs.mjs";
import { foreignIn } from "./words.mjs";

const REPOSITORY = "https://github.com/cursor/plugins";
const PLUGIN = "pstack";
const SKILLS = "skills/";

/** The skills that are only about this pack itself: how to install it, and questions about it. */
const LEFT_OUT = new Set(["poteto-help", "setup-pstack"]);

/** Above this size the files of a prompt stay out: no message takes them. */
const FILES_MAX = 256 * 1024;

const [checkout, revision] = process.argv.slice(2);
if (checkout === undefined || revision === undefined) {
	console.error("usage: node import.mjs <checkout> <commit>");
	process.exit(1);
}

const git = (args, { input, isQuiet = false } = {}) =>
	execFileSync("git", ["-C", checkout, ...args], {
		input,
		maxBuffer: 256 * 1024 * 1024,
		stdio: ["pipe", "pipe", isQuiet ? "ignore" : "inherit"],
	});

const commit = git(["rev-parse", "--verify", "--end-of-options", `${revision}^{commit}`])
	.toString()
	.trim();
const files = filesOf(commit);
const names = [...files.keys()]
	.map((path) => /^([^/]+)\/SKILL\.md$/.exec(path)?.[1])
	.filter((name) => name !== undefined && !LEFT_OUT.has(name))
	.sort();
if (names.length === 0) throw new Error(`no skill in ${PLUGIN}/${SKILLS} at ${commit}`);

/** The names of all skills of the pack: a text must not call one as a command. */
const commands = [...names, ...LEFT_OUT];
/** The texts of this plugin whose source is another one now. */
const changed = [];
/** The texts that name something of one program: all of them in one message. */
const foreign = [];

const words = namedLines("search-words.txt");
const descriptions = namedLines("descriptions.txt");
const groups = groupsOf();
const adapted = ownTexts("adapted", ["description"]);
for (const [name] of [...words, ...descriptions, ...adapted])
	if (!names.includes(name)) throw new Error(`no skill has the name of this text or line: ${name}`);
for (const name of descriptions.keys())
	if (adapted.has(name)) throw new Error(`descriptions.txt: the description of ${name} stands in adapted/${name}.md`);

const prompts = names.map((name) => {
	const { description, text } = partsOf(name, textOf(files.get(`${name}/SKILL.md`), `${name}/SKILL.md`));
	const paths = [...files.keys()].filter((path) => path.startsWith(`${name}/`) && path !== `${name}/SKILL.md`).sort();
	const own = paths.map((path) => path.slice(name.length + 1));
	const isTooLarge = paths.reduce((sum, path) => sum + files.get(path).length, 0) > FILES_MAX;
	const original = {
		text,
		needs: needsOf(name, text, names, own),
		fileCount: own.length,
		// `null`: too many to copy.
		files: isTooLarge ? null : paths.map((path, at) => ({ path: own[at], text: textOf(files.get(path), path) })),
	};
	const entry = {
		kind: "prompt",
		name,
		...groupOf(name),
		also: words.get(name) ?? "",
		source: `${SKILLS}${name}/SKILL.md`,
	};
	const change = adapted.get(name);
	if (change === undefined) {
		// A file beside the text may call the text by its file name.
		const line = descriptions.get(name) ?? withoutCommand(description);
		check(name, [line, text, ...(original.files ?? []).map((file) => file.text.replaceAll("SKILL.md", ""))]);
		return { ...entry, title: name, description: line, ...original, original: null };
	}
	const { title, description: line } = change.head;
	check(`adapted/${name}.md`, [title ?? "", line, change.text]);
	return {
		...entry,
		title: title ?? name,
		description: line,
		...copyableOf(name, change.text, change.head),
		original,
	};
});

const concepts = [...ownTexts("concepts", ["title", "when", "search"])].map(([name, { head, text: card, sources }]) => {
	const [idea, text, ...more] = card.trim().split("\n\n## Prompt\n\n");
	if (text === undefined || more.length > 0) throw new Error(`no idea and one prompt: concepts/${name}.md`);
	check(`concepts/${name}.md`, [head.title, head.when, head.search, idea, text]);
	const [{ path, heading }] = sources;
	return {
		kind: "concept",
		name,
		...groupOf(name),
		also: head.search,
		source: heading === undefined ? path : `${path}#${anchorOf(heading)}`,
		title: head.title,
		description: head.when,
		idea,
		...copyableOf(name, text, head),
	};
});

const entries = [...prompts, ...concepts];
const known = new Set(entries.map(({ name }) => name));
for (const name of groups.keys()) if (!known.has(name)) throw new Error(`groups.txt: no entry has the name ${name}`);
const sets = setsOf(known);

if (foreign.length > 0) throw new Error(`names something of one program:\n  ${foreign.join("\n  ")}`);
const licence = git(["cat-file", "blob", `${commit}:${PLUGIN}/LICENSE`]);
const source = { repository: REPOSITORY, folder: PLUGIN, commit, licence: licence.toString().split("\n")[0] };
writeFileSync(new URL("LICENSE.pstack", import.meta.url), licence);
writeFileSync(new URL("prompts.json", import.meta.url), `${jsonOf({ source, sets, entries })}\n`);
console.log(`${prompts.length} prompts, ${adapted.size} of them adapted, and ${concepts.length} concepts of ${commit}`);
if (changed.length > 0) console.log(`Look at these again, their source is another one now:\n  ${changed.join("\n  ")}`);

/** Notes each word of one program that these parts of a text have. */
function check(what, parts) {
	const found = parts.flatMap((part) => foreignIn(part, commands));
	if (found.length > 0) foreign.push(`${what}: ${[...new Set(found)].join(", ")}`);
}

/**
 * A text of this plugin, to copy: it has no files. A person wrote it, so its front matter says whether the agent has to
 * start others (`agents: yes`) and which programs it needs. It names another prompt only in bold.
 */
function copyableOf(name, text, { agents, programs }) {
	const isNamed = (other) => other !== name && text.includes(`**${other.replace(/^principle-/, "")}**`);
	const needs = {
		prompts: names.filter(isNamed),
		skills: [],
		files: [],
		programs: programs?.split(", ") ?? [],
		cursor: false,
		subagents: agents === "yes",
		unknown: [],
	};
	return { text, needs, fileCount: 0, files: [] };
}

/** The files `<folder>/<name>.md` by name, each with its front matter (`needed`: the lines that it must have) and text. */
function ownTexts(folder, needed) {
	const at = new URL(`${folder}/`, import.meta.url);
	const all = existsSync(at) ? readdirSync(at).filter((file) => file.endsWith(".md")) : [];
	return new Map(
		all.sort().map((file) => {
			const path = `${folder}/${file}`;
			const [front, matter] = /^---\n([\s\S]*?)\n---\n/.exec(readFileSync(new URL(file, at), "utf8")) ?? [];
			if (front === undefined) throw new Error(`no front matter: ${path}`);
			const lines = matter.split("\n").map((line) => /^(\w+): (.+)$/.exec(line) ?? [line]);
			const head = Object.fromEntries(lines.map(([, key, value]) => [key, value]));
			for (const key of [...needed, "source", "commit"])
				if (head[key] === undefined) throw new Error(`no line "${key}": ${path}`);
			const sources = lines.filter(([, key]) => key === "source").map(([, , value]) => sourceOf(value));
			compare(path, head.commit, sources);
			return [
				file.slice(0, -3),
				{ head, sources, text: readFileSync(new URL(file, at), "utf8").slice(front.length) },
			];
		}),
	);
}

/** A line `source: <path below pstack> # <heading>`; without a heading it is the whole file. */
function sourceOf(line) {
	const [path, heading] = line.split(" # ");
	return { path, heading };
}

/** Notes the sources that are not as they were at the commit that the text was made from. */
function compare(what, before, sources) {
	for (const source of sources) {
		const old = sectionAt(before, source);
		if (old === undefined) throw new Error(`no such source at ${before}: ${what}: ${nameOf(source)}`);
		if (sectionAt(commit, source) !== old) changed.push(`${what}: ${nameOf(source)}, since ${before.slice(0, 10)}`);
	}
}

function nameOf({ path, heading }) {
	return heading === undefined ? path : `${path}, "${heading}"`;
}

/** The text of a source at a commit: from its heading to the next one that is no part of it. */
function sectionAt(at, { path, heading }) {
	let file;
	try {
		file = git(["cat-file", "blob", `${at}:${PLUGIN}/${path}`], { isQuiet: true }).toString();
	} catch {
		return undefined;
	}
	if (heading === undefined) return file;
	const lines = file.split("\n");
	const from = lines.findIndex((line) => /^#+ /.test(line) && line.replace(/^#+ /, "") === heading);
	if (from < 0) return undefined;
	const level = lines[from].indexOf(" ");
	// The title of a page stands for what is above its first section.
	const next = lines.findIndex((line, i) => i > from && /^#+ /.test(line) && line.indexOf(" ") <= Math.max(level, 2));
	return lines.slice(from, next < 0 ? undefined : next).join("\n");
}

/** The address of a heading on the page of the file at GitHub. */
function anchorOf(heading) {
	return heading
		.toLowerCase()
		.replace(/[^\p{L}\p{N}\s_-]/gu, "")
		.replaceAll(" ", "-");
}

/** A description without the command that starts the skill: nobody has it here. */
function withoutCommand(description) {
	return description
		.replace(/ Use for \/[\w-]+\.$/, "")
		.replace(/Use for \/[\w-]+ or when /, "Use when ")
		.replace(/Use for \/[\w-]+, /, "Use for ");
}

/** JSON in the form of the repository's formatter, so that the check does not change the file: a list of names in one line. */
function jsonOf(value, before = "", key = "") {
	if (value === null || typeof value !== "object") return JSON.stringify(value);
	const isList = Array.isArray(value);
	const inner = `${before}\t`;
	if (isList && value.every((item) => typeof item === "string")) {
		const line = `[${value.map((item) => JSON.stringify(item)).join(", ")}]`;
		// The formatter counts three columns for a tab, 120 for a line, and the comma after the list.
		if (before.length * 3 + key.length + line.length < 120) return line;
	}
	const parts = isList
		? value.map((item) => `${inner}${jsonOf(item, inner)}`)
		: Object.entries(value).map(([name, item]) => {
				const start = `${JSON.stringify(name)}: `;
				return `${inner}${start}${jsonOf(item, inner, start)}`;
			});
	const [open, close] = isList ? "[]" : "{}";
	return `${open}\n${parts.join(",\n")}\n${before}${close}`;
}

/** The lines `<name>: <text>` of a file of this plugin, by the name of their entry. */
function namedLines(file) {
	return new Map(linesOf(file).map((line) => /^(\S+): (.+)$/.exec(line)?.slice(1) ?? [line]));
}

/** The topic and the weight of an entry; an entry without a line ends the import. */
function groupOf(name) {
	const group = groups.get(name);
	if (group === undefined) throw new Error(`groups.txt: no line for ${name}`);
	return group;
}

/** The lines `<name>: <topic> <weight>` of `groups.txt`, by the name of their entry. */
function groupsOf() {
	return new Map(
		linesOf("groups.txt").map((line) => {
			const [, name, topic, weight] = /^(\S+): (\S+) (\S+)$/.exec(line) ?? [];
			if (!TOPICS.includes(topic) || !WEIGHTS.includes(weight))
				throw new Error(`groups.txt: no name with a topic and a weight: ${line}`);
			return [name, { topic, weight }];
		}),
	);
}

/** The sets of `sets.txt`, one in each line: `<title> | <when to use it> | <name>, <name>`. `known`: all entries. */
function setsOf(known) {
	return linesOf("sets.txt").map((line) => {
		const [title, when, list, ...more] = line.split(" | ");
		if (list === undefined || more.length > 0) throw new Error(`sets.txt: no title, use and names: ${line}`);
		const names = list.split(", ");
		for (const name of names)
			if (!known.has(name)) throw new Error(`sets.txt: no entry has the name ${name}: ${title}`);
		return { title, when, names };
	});
}

/** The lines of a file of this plugin, without the ones that start with `#`. */
function linesOf(file) {
	return readFileSync(new URL(file, import.meta.url), "utf8")
		.trim()
		.split("\n")
		.filter((line) => !line.startsWith("#"));
}

/** The bytes of each file of the skills at a commit, by its path below their folder. */
function filesOf(at) {
	const folder = `${PLUGIN}/${SKILLS}`;
	const entries = git(["ls-tree", "-r", "-z", at, "--", folder])
		.toString()
		.split("\0")
		.filter((line) => line !== "")
		.map((line) => /^(\d+) (\w+) (\w+)\t(.*)$/s.exec(line));
	// A link would go missing without a word, and its text with it.
	const links = entries.filter(([, mode]) => mode === "120000").map(([, , , , path]) => path);
	if (links.length > 0) throw new Error(`a symbolic link in place of a file: ${links.join(", ")}`);
	const all = new Map();
	const wanted = entries.filter(([, , type]) => type === "blob");
	const out = git(["cat-file", "--batch"], { input: wanted.map(([, , , id]) => `${id}\n`).join("") });
	let from = 0;
	for (const [, , , , path] of wanted) {
		const line = out.indexOf(10, from);
		const size = Number(out.toString("latin1", from, line).split(" ")[2]);
		all.set(path.slice(folder.length), out.subarray(line + 1, line + 1 + size));
		from = line + 1 + size + 1;
	}
	return all;
}

/** A file as text. One that is no UTF-8 would not come out of the clipboard as it went in. */
function textOf(bytes, path) {
	try {
		return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
	} catch {
		throw new Error(`no UTF-8 text: ${path}`);
	}
}

/** The description of a skill, and its text: all that follows the line that ends the front matter, byte for byte. */
function partsOf(name, file) {
	const [front, matter] = /^---\n([\s\S]*?)\n---\n/.exec(file) ?? [];
	if (front === undefined) throw new Error(`no front matter: ${name}`);
	const [, line, more] = /^description:[ ]*(.*)\n?((?:[ ]+.*\n?)*)/m.exec(matter) ?? [];
	if (line === undefined) throw new Error(`no description: ${name}`);
	return { description: scalarOf(line, more, name), text: file.slice(front.length) };
}

/** The three ways in which these files write a text in YAML; another one ends the import. */
function scalarOf(line, more, name) {
	if (line === ">-")
		return more
			.trim()
			.split(/\n[ ]*/)
			.join(" ");
	if (more.trim() !== "" || /^[|>&*!'[{]/.test(line)) throw new Error(`a description of another form: ${name}`);
	return line.startsWith('"') ? JSON.parse(line) : line;
}
