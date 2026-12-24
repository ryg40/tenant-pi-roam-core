// Reads a line that the helper wrote for a person: the role models line of "Copy Subagents", or the handoff command of
// "Copy All". Each model is looked up in the models of the space's machine; what is not there is said, not guessed.

import { harnessIn, MAX_LEVEL_FAMILIES } from "./harnesses.ts";
import { OFF_TABLE } from "./off-table.ts";
import { type Choice, LEVELS, type Level, MAX_REVIEWERS, type Model, type RoleSet } from "./own.ts";

/** What a line gave: the set, and the parts that this page could not take over. */
export type Pasted = { readonly roles: RoleSet; readonly left: readonly string[] };

type Named = {
	readonly role: string;
	readonly harness: string;
	readonly model: string;
	readonly level: string;
	readonly account: string;
};

const WORD = `(?:${LEVELS.join("|")})`;

/** `worker: --harness <harness> --model <model> --thinking high`. */
const IN_LINE =
	/\b(coordinator|researcher|worker|reviewer[234]?)(?: \((?:next handoff|also scout)\))?: --harness (\S+)(?: --account (\S+))? --model ([^\s;]+)(?: --thinking ([a-z]+))?/g;

/** `/handoff_coordinator <harness> <model> high roles=worker:<harness>:<model>:high`. */
const COMMAND = new RegExp(`handoff_coordinator (\\S+) (\\S+)(?: (${WORD}))?(?: roles=(\\S+))?`);
const IN_COMMAND = new RegExp(`^([a-z0-9]+):([a-z0-9-]+):(.+?)(?::(${WORD}))?$`);

/** Reads `text`; `undefined` when it is no such line. The line names every role that has a model. */
export function pastedSet(text: string, models: readonly Model[], before: RoleSet): Pasted | undefined {
	const command = COMMAND.exec(text);
	const named: Named[] =
		command === null
			? [...text.matchAll(IN_LINE)].map(([, role = "", harness = "", account = "", model = "", level = ""]) => ({
					role,
					harness,
					account,
					// The last part of the line ends with a full stop.
					model: model.replace(/\.$/, ""),
					level,
				}))
			: [
					{ role: "coordinator", harness: command[1]!, model: command[2]!, level: command[3] ?? "", account: "" },
					...(command[4] ?? "").split(",").flatMap((part) => {
						const [, role = "", harness = "", model = "", level = ""] = IN_COMMAND.exec(part) ?? [];
						return role === "" ? [] : [{ role, harness, model, level, account: "" }];
					}),
				];
	if (named.length === 0) return undefined;
	const left: string[] = [];
	const choices = new Map<string, Choice>();
	for (const one of named) {
		const { harness, account: slot } = harnessIn(one.harness);
		const account = one.account || slot;
		const choice = choiceFor({ ...one, harness }, models);
		if (choice === undefined) {
			left.push(`${one.role}: ${one.harness} ${one.model}${one.level === "" ? "" : ` ${one.level}`}`);
			continue;
		}
		choices.set(one.role, choice);
		const now = models.find(({ label }) => label === choice.model)?.account ?? "";
		if (account !== "" && account !== now) left.push(`${one.role}: account ${account}`);
	}
	const roles: RoleSet = {
		// The role models line names the coordinator only when the set has one.
		coordinator: choices.get("coordinator") ?? (command === null ? before.coordinator : null),
		researcher: choices.get("researcher") ?? null,
		worker: choices.get("worker") ?? null,
		reviewers: Array.from({ length: MAX_REVIEWERS }, (_, at) =>
			choices.get(at === 0 ? "reviewer" : `reviewer${at + 1}`),
		)
			.filter((choice) => choice !== undefined)
			.filter((choice, at, all) => all.findIndex(({ model }) => model === choice.model) === at),
	};
	return { roles, left };
}

function choiceFor({ harness, model, level }: Named, models: readonly Model[]): Choice | undefined {
	const known = LEVELS.find((word) => word === level) ?? null;
	if (level !== "" && known === null) return undefined;
	const found = models.find(
		(one) => one.harness === harness && (one.name === model || `${OFF_TABLE.linePrefix}${one.name}` === model),
	);
	if (found === undefined || (known !== null && !found.levels.includes(known))) return undefined;
	return { model: found.label, level: known };
}

/** The levels that the page offers for a model, as Herdr does. */
export function offeredLevels({ levels, family }: Model): readonly Level[] {
	return levels.filter(
		(level) => level !== "off" && level !== "minimal" && (level !== "max" || MAX_LEVEL_FAMILIES.has(family)),
	);
}
