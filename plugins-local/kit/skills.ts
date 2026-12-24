// The skills and the report form of tenant-pi: where their files are. Nothing is copied; the agent reads the files.

import { access, constants, open, readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { SourceFailure } from "./child.ts";
import { folder, plainFile } from "./rules.ts";

/** A skill that the model may load by itself. */
export type Skill = { readonly name: string; readonly description: string; readonly path: string };

/** The report form of tenant-pi, below its folder. */
const REPORT_FORM = "packages/tenantext/skills/coordinator-skills/dummies/REPORT.md";

/** The path of the report form below `source`. */
export async function reportForm(source: string | undefined): Promise<string> {
	const path = join(folder(source), REPORT_FORM);
	if ((await plainFile(path)).size === 0) throw new SourceFailure("the file is empty");
	return path;
}

/** The folders of the user's skills, which Pi Roam itself reads for every session. */
const OFFERED = [".agents/skills", ".config/pi/skills"];

/** How deep a skill's folder may lie below a configured one. */
const DEPTH_MAX = 3;

/** The most skills that are listed. */
const SKILLS_MAX = 100;

/**
 * The skills below the folders `folders` of `source` that the model may load, by name; without those that Pi Roam
 * offers itself. Of two skills with one name the first counts. A configured folder or a skill file that can't be read is
 * a failure: a list with a hole would look whole.
 */
export async function skillsOf(source: string | undefined, folders: readonly string[]): Promise<Skill[]> {
	const root = folder(source);
	const files: string[] = [];
	for (const each of folders) await skillFiles(resolve(root, each), 0, files);
	const taken = new Set<string>();
	const skills: Skill[] = [];
	for (const path of files) {
		const skill = await headerOf(path);
		if (skill === undefined || taken.has(skill.name) || (await offered(skill.name))) continue;
		taken.add(skill.name);
		skills.push({ ...skill, path });
	}
	return skills.sort((a, b) => (a.name < b.name ? -1 : 1)).slice(0, SKILLS_MAX);
}

/** Whether the user has a skill `name` that Pi Roam can read. */
async function offered(name: string): Promise<boolean> {
	for (const each of OFFERED) {
		const path = join(homedir(), each, name, "SKILL.md");
		if (
			(await isPlain(path)) &&
			(await access(path, constants.R_OK).then(
				() => true,
				() => false,
			))
		)
			return true;
	}
	return false;
}

/** Whether a plain file is at `path`: a pipe would never end a read. */
async function isPlain(path: string): Promise<boolean> {
	return (await stat(path).catch(() => undefined))?.isFile() === true;
}

/** Adds the `SKILL.md` files at and below `at` to `files`; below a skill's own folder it looks no further. */
async function skillFiles(at: string, depth: number, files: string[]): Promise<void> {
	const names = await readdir(at).catch(() => {
		throw new SourceFailure("a folder of skills is missing");
	});
	if (names.includes("SKILL.md") && (await isPlain(join(at, "SKILL.md")))) {
		files.push(join(at, "SKILL.md"));
		return;
	}
	if (depth === DEPTH_MAX) return;
	for (const name of names.sort()) {
		if (name.startsWith(".") || name === "node_modules") continue;
		const below = join(at, name);
		if ((await stat(below).catch(() => undefined))?.isDirectory()) await skillFiles(below, depth + 1, files);
	}
}

/** How much of a file is read for its header. */
const HEADER_BYTES = 8192;

/** The longest description that goes into a prompt, as pi's own limit. */
const DESCRIPTION_MAX = 1024;

/** The name and the description of a skill file; `undefined` when it has none or is not for the model. */
async function headerOf(path: string): Promise<Omit<Skill, "path"> | undefined> {
	const header = /^---\r?\n(.*?)\r?\n---/s.exec(await startOf(path))?.[1];
	if (header === undefined || field(header, "disable-model-invocation") === "true") return undefined;
	const name = field(header, "name");
	const description = field(header, "description");
	if (name === undefined || description === undefined) return undefined;
	return { name, description: description.slice(0, DESCRIPTION_MAX).toWellFormed() };
}

/** The first `HEADER_BYTES` of the file at `path`. */
async function startOf(path: string): Promise<string> {
	try {
		await using handle = await open(path);
		const { buffer, bytesRead } = await handle.read(Buffer.alloc(HEADER_BYTES), 0, HEADER_BYTES, 0);
		return buffer.toString("utf8", 0, bytesRead);
	} catch {
		throw new SourceFailure("a skill file can't be read");
	}
}

/** Field `key` of a YAML header as one line: plain, quoted, or folded over indented lines. */
function field(header: string, key: string): string | undefined {
	const found = new RegExp(`^${key}:[ \\t]*(.*(?:\\r?\\n[ \\t]+.*)*)`, "m").exec(header)?.[1];
	const value = found
		?.replace(/^[|>][-+]?(?=\r?\n)/, "")
		.replace(/\s+/g, " ")
		.trim();
	if (value === undefined || value === "") return undefined;
	if (value.startsWith("'")) return value.slice(1, -1).replaceAll("''", "'");
	if (value.startsWith('"')) return value.slice(1, -1).replace(/\\(.)/g, "$1");
	return value;
}

/** `skills` as Pi Roam's own section lists them, for a model with the read tool. */
export function skillsText(skills: readonly Skill[]): string {
	return [
		"More skills of the owner. Read a skill's file when the task matches its description.",
		"Resolve relative paths against the folder of the file.",
		...skills.map(({ name, description, path }) => `- ${line(name)}: ${line(description)} (${line(path)})`),
	].join("\n");
}

/** `text` with no tag that could end the section. */
function line(text: string): string {
	return text.replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
