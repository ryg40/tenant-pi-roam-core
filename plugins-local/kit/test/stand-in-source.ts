// A made-up folder of tenant-pi for the tests: its command rules, language rules, report form, skills and the client of
// the memory. No test reads the real one, and no test reaches a memory server.

import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** Words that only the owner may read, by the part that holds them. */
export const PRIVATE = {
	language: "Invented language rule.",
	skill: "Invented private skill.",
	hidden: "Invented skill that only a person starts.",
	note: "Invented note.",
	reason: "Invented reason",
	key: "invented words of a key",
};

/** The rule file: it refuses `touch refused*` and wants a question for `touch asked*`. */
const RULES = `
export const COMMAND_RULES = {
	"touch refused*": { action: "deny", reason: ${JSON.stringify(PRIVATE.reason)} },
	"touch asked*": { action: "ask", reason: "Ask first" },
};
export function denyReason(line, rules = COMMAND_RULES) {
	for (const [glob, rule] of Object.entries(rules))
		if (rule.action === "deny" && line.split(/[;&\\n]/).some((part) => part.trim().startsWith(glob.slice(0, -1)))) return rule.reason;
}
`;

const FILES: { readonly [path: string]: string } = {
	"packages/tenantext/shared/command-rules.mjs": RULES,
	"packages/tenantext/src/rules.ts": `export const RULES_BLOCK: string = ${JSON.stringify(PRIVATE.language)};\n`,
	"packages/tenantext/skills/coordinator-skills/dummies/REPORT.md": "# Report\n",
	"packages/tenantext/skills/invented/SKILL.md": `---\nname: invented\ndescription: "${PRIVATE.skill}"\n---\n`,
	"packages/tenantext/skills/started/SKILL.md": `---\nname: started\ndescription: ${PRIVATE.hidden}\ndisable-model-invocation: true\n---\n`,
	"packages/openviking-pi/config.ts": `export const loadConfig = () => ({ apiKey: ${JSON.stringify(PRIVATE.key)} });\n`,
	// The server's answers hold the key, as a broken one's could.
	"packages/openviking-pi/client.ts": `
export class OVClient {
	async fetchJSON(path: string) {
		if (path.includes("wrong")) return { ok: false, status: 500, error: ${JSON.stringify(PRIVATE.key)} };
		if (path.includes("read")) return { ok: true, status: 200, result: ${JSON.stringify(`${PRIVATE.note} ${PRIVATE.key}`)} };
		return { ok: true, status: 200, result: { memories: [
			{ uri: "viking://user/x/memories/a.md", abstract: ${JSON.stringify(`${PRIVATE.note} ${PRIVATE.key}`)}, score: 0.5 },
			{ uri: "viking://user/x/privacy/b", abstract: "Invented private value." },
		] } };
	}
}
`,
};

/** Writes the stand-in below `folder`. */
export async function standInSource(folder: string): Promise<void> {
	for (const [path, text] of Object.entries(FILES)) await put(folder, path, text);
}

/** The path of the rule file below the stand-in. */
export const RULE_FILE = "packages/tenantext/shared/command-rules.mjs";

/** Writes `text` to `path` below `folder`; `undefined`: takes the file away. */
export async function put(folder: string, path: string, text: string | undefined = FILES[path]): Promise<void> {
	await mkdir(dirname(join(folder, path)), { recursive: true });
	await writeFile(join(folder, path), text ?? "");
}

/** Takes the file `path` below `folder` away. */
export async function take(folder: string, path: string): Promise<void> {
	await rm(join(folder, path));
}

/**
 * A copy of this plugin below `folder` without `node_modules`: the Pi Roam in there holds plugins, and no plugin may lie
 * inside another.
 */
export async function pluginCopy(folder: string): Promise<string> {
	const copy = join(folder, "plugin");
	const root = fileURLToPath(new URL("../", import.meta.url));
	await cp(root, copy, { recursive: true, filter: (path) => basename(path) !== "node_modules" });
	return copy;
}
