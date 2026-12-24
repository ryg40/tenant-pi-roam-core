// What a start would do now, from a dry run of the helper and the terminals that it names. An answer with one field
// that is not as expected gives no plan: a start needs a plan that was read whole.
//
// Parts from a fork of Herdr (Apache-2.0, see plugins-local/hc-chat/engine/LICENSE), changed for Pi Roam.

import { coordinatorIn, readPlacesOn, type Terminal } from "./board.ts";
import type { Json } from "./core.ts";
import { json, list, text } from "./core.ts";
import { isLeftOut, startsUnasked } from "./harnesses.ts";
import { answerOf, lineOf, runHelper } from "./helper.ts";
import { machineOf, nameHere, nameThere } from "./machines.ts";
import { OFF_TABLE } from "./off-table.ts";
import type { Choice, Launch, RoleSet } from "./own.ts";

/** What a start would do. */
export type Plan = {
	readonly name: string;
	readonly folder: string;
	readonly text: string;
	readonly refusal: string;
	readonly launches: readonly Planned[];
	readonly handoff: Launch | null;
	readonly notice: Launch[];
	/** The start time of the coordinator that a handoff or a message goes to; `null`: neither is due. */
	readonly target: number | null;
	readonly handoffCommand: string | null;
	readonly roleModelsText: string | null;
};

/** An agent to start; `created` names its terminal for good, as hc can give an address again. */
type Planned = Launch & { readonly created: number };

/** How long a dry run may take. */
const DRY_RUN_MS = 20_000;

/** The arguments of a run for `space` with `roles`. A role without a choice is left out, as Herdr does. */
export function setArgs(space: string, set: RoleSet): string[] {
	const roles: Record<string, object> = {};
	for (const [role, { model, level }] of choicesOf(set))
		roles[role] = { model, ...(level === null ? {} : { thinking: level }) };
	return ["--set", JSON.stringify({ version: 1, space: nameThere(space), roles })];
}

/** The roles of a set that have a model, by their names in the helper. */
function choicesOf({ coordinator, researcher, worker, reviewers }: RoleSet): ReadonlyMap<string, Choice> {
	const slots = reviewers.map((choice, at) => [at === 0 ? "reviewer" : `reviewer${at + 1}`, choice] as const);
	const named = [["coordinator", coordinator], ["researcher", researcher], ["worker", worker], ...slots] as const;
	return new Map(named.flatMap(([role, choice]) => (choice === null ? [] : [[role, choice] as const])));
}

/** Asks the helper; a text says why there is no plan. */
export async function planFor(id: string, roles: RoleSet): Promise<Plan | string> {
	const machine = machineOf(id);
	const [places, ran] = await Promise.all([
		readPlacesOn(machine),
		runHelper([...setArgs(id, roles), "--dry-run"], DRY_RUN_MS, machine),
	]);
	const space = places.spaces.find((one) => one.id === id);
	if (space === undefined) return "This space is no longer there.";
	const said = answerOf(ran);
	if (said.kind === "none") return said.why;
	const { answer } = said;
	const { start_refusal: refusal, handoff, role_models: notice } = answer;
	const sure =
		answer.space === nameThere(id) &&
		(refusal === null || lineOf(refusal) !== "") &&
		typeof handoff === "boolean" &&
		typeof notice === "boolean" &&
		Array.isArray(answer.launch);
	if (!sure) return "The preview of the helper has a part that this page cannot read.";
	const inside = places.terminals.filter((terminal) => terminal.space === id);
	const lookups = json(answer.table_roles);
	const chosen = choicesOf(roles);
	// The table of the helper can hold a harness that this edition does not start.
	const harnesses = [...Object.values(lookups), ...list(answer.launch)].map((one) => text(json(one).harness));
	const foreign = harnesses.find((harness) => harness !== "" && isLeftOut(harness));
	if (foreign !== undefined) return `The helper would use ${lineOf(foreign)}, which this edition does not start.`;
	const uses = (role: string, key: string, choice: Choice, terminal: Terminal, unasked: boolean) =>
		launchOf(role, terminal, choice, json(lookups[key]), unasked);
	const launches = list(answer.launch).map((one): Planned | undefined => {
		const { terminal: address, role, model } = json(one);
		const unasked = startsUnasked(json(one));
		const terminal = inside.find((live) => live.address === nameHere(machine, text(address)));
		const key = role === "scout" ? "researcher" : text(role);
		const choice = chosen.get(key);
		// The question names each of these, so none may be missing or differ from the set.
		if (terminal?.created === undefined || choice === undefined || choice.model !== model) return undefined;
		if (typeof unasked !== "boolean") return undefined;
		const launch = uses(text(role), key, choice, terminal, unasked);
		return launch === undefined ? undefined : { ...launch, created: terminal.created };
	});
	const target = coordinatorIn(inside);
	const writes = handoff || notice;
	// The helper also takes a coordinator without the label, and its answer does not say which one.
	if (writes && target?.created === undefined)
		return "The helper would write to a coordinator, and this page cannot tell to which terminal: none in this space has the label of a coordinator (skill.role).";
	const next = roles.coordinator;
	const staged =
		handoff && next !== null && target !== undefined ? uses("coordinator", "coordinator", next, target, false) : null;
	const named =
		notice && target !== undefined
			? [...choicesOf({ ...roles, coordinator: null })].map(([role, choice]) =>
					uses(role, role, choice, target, false),
				)
			: [];
	if (
		launches.includes(undefined) ||
		named.includes(undefined) ||
		staged === undefined ||
		(handoff && staged === null)
	)
		return "The preview of the helper names a terminal or a model that this page cannot find.";
	return {
		name: space.name,
		folder: space.folder,
		text: lineOf(answer.preview),
		refusal: lineOf(refusal),
		launches: launches.filter((launch) => launch !== undefined),
		handoff: staged,
		notice: named.filter((launch) => launch !== undefined),
		target: writes ? (target?.created ?? null) : null,
		handoffCommand: handoffCommandOf(answer),
		roleModelsText: roleModelsTextOf(answer),
	};
}

/** An agent as the question names it; `undefined` when the helper did not look its table row up as expected. */
function launchOf(
	role: string,
	{ address: terminal, folder }: Terminal,
	{ model: label, level: chosen }: Choice,
	lookup: Json,
	unasked: boolean,
): Launch | undefined {
	const where = { role, terminal, folder, unasked };
	if (label.startsWith(OFF_TABLE.prefix))
		return { ...where, harness: OFF_TABLE.harness, model: label, level: chosen ?? "", account: OFF_TABLE.account };
	const { harness, name, model, account, thinking } = lookup;
	const level = thinking === null ? "" : lineOf(thinking);
	if (lookup.label !== label || label !== `table/${text(harness)}/${text(name)}`) return undefined;
	if (lineOf(model) === "" || lineOf(account) === "" || (chosen !== null && level !== chosen)) return undefined;
	return { ...where, harness: text(harness), model: lineOf(model), level, account: lineOf(account) };
}

/** Whether a start would do the same thing to the same terminals. The helper's line can count other tokens. */
export function samePlan(a: Plan, b: Plan): boolean {
	return (
		a.name === b.name &&
		a.folder === b.folder &&
		a.refusal === b.refusal &&
		a.handoffCommand === b.handoffCommand &&
		a.roleModelsText === b.roleModelsText &&
		a.target === b.target &&
		sameLaunch(a.handoff, b.handoff) &&
		sameLaunches(a.notice, b.notice) &&
		sameLaunches(a.launches, b.launches) &&
		a.launches.every(({ created }, at) => created === b.launches[at]!.created)
	);
}

const sameLaunches = (a: readonly Launch[], b: readonly Launch[]) =>
	a.length === b.length && a.every((launch, at) => sameLaunch(launch, b[at]!));

function sameLaunch(a: Launch | null, b: Launch | null): boolean {
	if (a === null || b === null) return a === b;
	return (
		a.role === b.role &&
		a.terminal === b.terminal &&
		a.folder === b.folder &&
		a.harness === b.harness &&
		a.model === b.model &&
		a.level === b.level &&
		a.account === b.account &&
		a.unasked === b.unasked
	);
}

/** The whole form that the helper builds: an agent takes any text after it as a note of the owner. */
const HANDOFF_COMMAND = (() => {
	const name = "[a-z][a-z0-9-]*";
	const model = "[A-Za-z0-9._-]+(?:/[A-Za-z0-9._-]+)*";
	const level = "(?:off|minimal|low|medium|high|xhigh|max)";
	const role = `${name}:${name}:${model}(?::${level})?`;
	return new RegExp(
		`^/(?:tenantext:)?handoff_coordinator ${name} ${model}(?: ${level})?(?: roles=${role}(?:,${role})*)?$`,
	);
})();

function handoffCommandOf({ handoff_command: command }: Json): string | null {
	return typeof command === "string" && command.length <= 1_000 && HANDOFF_COMMAND.test(command) ? command : null;
}

/** One safe line with the prefix by which the helper's readers know it. */
function roleModelsTextOf({ role_models_text: line }: Json): string | null {
	if (typeof line !== "string" || line.length > 2_000 || !/^\[Herdr app Role models\] \S.*\S$/u.test(line))
		return null;
	return /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/u.test(line) ? null : line;
}
