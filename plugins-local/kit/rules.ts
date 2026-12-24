// The command rules and the language rules of tenant-pi, from its own files at run time.

import type { Stats } from "node:fs";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { type Programs, SourceFailure } from "./child.ts";

/** The rule file of tenant-pi, below its folder. */
const COMMAND_RULES = "packages/tenantext/shared/command-rules.mjs";

/** The file with the text of the language rules, below the folder of tenant-pi. */
const LANGUAGE_RULES = "packages/tenantext/src/rules.ts";

/**
 * Judges each of `input.lines` with the file's own `denyReason`. A rule with an action that this program doesn't know (a
 * question) refuses too, since nobody is asked here. An empty table, or a refusal without a reason, which
 * `denyReason` can't tell from "no rule", is a broken file: the program fails.
 */
const JUDGE = `
const { COMMAND_RULES: rules, denyReason } = await load(input.file);
const all = Object.entries(rules);
if (all.length === 0) throw new Error("no rule");
for (const [, rule] of all)
	if (typeof rule.action !== "string" || (rule.action !== "allow" && (typeof rule.reason !== "string" || rule.reason === "")))
		throw new Error("a rule without an action or a reason");
const asked = all.filter(([, { action }]) => action !== "deny" && action !== "allow").map(([key, rule]) => [key, { ...rule, action: "deny" }]);
const first = (...rules) => input.lines.map((line) => denyReason(line, ...rules)).find((reason) => reason !== undefined);
const denied = first();
const question = denied === undefined ? first(Object.fromEntries(asked)) : undefined;
answer({ count: all.length, denied: denied ?? null, question: question ?? null });
`;

/** What the rules say of lines: the reason of the rule that refuses one, or of the rule that wants a question. */
export type Judged = { readonly count: number; readonly denied: string | null; readonly question: string | null };

/** Judges `lines` with the rule file below `source` as it is now. */
export async function judge(programs: Programs, source: string | undefined, lines: readonly string[]): Promise<Judged> {
	const file = join(folder(source), COMMAND_RULES);
	await plainFile(file);
	return (await programs.run({ script: JUDGE, input: { file, lines } })) as Judged;
}

/** The longest text of the language rules that goes into a prompt. */
const LANGUAGE_MAX = 20_000;

const LANGUAGE = `
const { RULES_BLOCK: block } = await load(input.file);
if (typeof block !== "string" || block.trim() === "" || block.length > ${LANGUAGE_MAX}) throw new Error("no text");
answer(block);
`;

/** The language rules, read again when their file changes. */
export class LanguageRules {
	readonly #programs: Programs;
	#read: { readonly version: string; readonly text: Promise<string> } | undefined;

	constructor(programs: Programs) {
		this.#programs = programs;
	}

	/** The text of the rules below `source`. */
	async text(source: string | undefined): Promise<string> {
		const file = join(folder(source), LANGUAGE_RULES);
		const { mtimeMs, size } = await plainFile(file);
		const version = `${file}:${mtimeMs}:${size}`;
		if (this.#read?.version !== version) {
			const text = this.#programs.run({ script: LANGUAGE, input: { file } }) as Promise<string>;
			const read = { version, text };
			this.#read = read;
			// A failed read is no answer for the next one.
			text.catch(() => {
				if (this.#read === read) this.#read = undefined;
			});
		}
		return this.#read.text;
	}
}

/** The folder of tenant-pi; a failure when the config file names none. */
export function folder(source: string | undefined): string {
	if (source === undefined)
		throw new SourceFailure(
			'no `source` is set: write { "source": "/path/to/tenant-pi" } into tenant.kit.json in the config folder of the Pi (`pi-roam paths` names it)',
		);
	return source;
}

/** What the disk says of the plain file at `path`; a failure for anything else: a pipe would never end a read. */
export async function plainFile(path: string): Promise<Stats> {
	const found = await stat(path).catch(() => undefined);
	if (found?.isFile() !== true) throw new SourceFailure("the file is missing");
	return found;
}
