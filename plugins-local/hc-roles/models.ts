// The answers of the helper about models and tokens. Each field is checked here: a bad row is left out, never guessed,
// as in Herdr.

import { checkValue, type EpochMs } from "@earendil-works/pi-roam/v1";
import { type Json, json, list, text } from "./core.ts";
import { isLeftOut } from "./harnesses.ts";
import { answerOf, lineOf, type Ran } from "./helper.ts";
import { machineOf, nameThere } from "./machines.ts";
import { OFF_TABLE } from "./off-table.ts";
import { type Account, Label, LEVELS, type Level, type Model, type Models, type Space, type Tokens } from "./own.ts";

/** The most rows that are kept, as in Herdr. */
const MAX_ROWS = 128;

const TOKEN = /^[A-Za-z0-9._-]{1,64}$/;

/** Reads the answer to `--models`: the rows of the model table, then the models that are in no table. */
export function modelsOf(ran: Ran): Models {
	const said = answerOf(ran);
	// A listing without the models of the other provider ends with exit code 1 and still has the table.
	const answer =
		said.kind === "answer" ? said.answer : ran.kind === "ended" && ran.code === 1 ? json(ran.lines.at(-1)) : {};
	const table = json(answer.table);
	const why = said.kind === "none" ? said.why : "";
	if (table.version !== 1) return { kind: "failed", detail: why || "The helper gave no model table." };
	if (table.status === "invalid")
		return { kind: "failed", detail: `The model table is not valid: ${lineOf(table.error)}` };
	const given = list(table.rows)
		.slice(0, MAX_ROWS)
		.map(json)
		.filter(({ harness }) => !isLeftOut(text(harness)));
	const rows = new Map<string, Model>();
	for (const row of given) {
		const model = modelOf(row);
		if (model !== undefined) rows.set(model.label, model);
	}
	const accounts = new Map<string, Account>();
	const active = json(table.active);
	for (const { family, accounts: slots } of given) {
		const known = list(slots)
			.slice(0, MAX_ROWS)
			.map(text)
			.filter((slot) => TOKEN.test(slot));
		const now = text(active[text(family)]);
		if (!TOKEN.test(text(family)) || known.length < 2 || !TOKEN.test(now)) continue;
		const before = accounts.get(text(family))?.accounts ?? [];
		const all = [...new Set([...before, ...known])].toSorted().slice(0, MAX_ROWS);
		accounts.set(text(family), { family: text(family), active: now, accounts: all });
	}
	const others = json(json(answer.providers)[OFF_TABLE.family]);
	const levels = levelsOf(others.thinking);
	for (const label of list(others.models).map(text).slice(0, 64)) {
		if (!label.startsWith(OFF_TABLE.prefix) || checkValue(Label, label) !== undefined) continue;
		const name = label.slice(OFF_TABLE.prefix.length);
		rows.set(label, {
			label,
			name,
			harness: OFF_TABLE.harness,
			family: OFF_TABLE.family,
			account: "",
			levels,
			needsLevel: false,
			problem: "",
		});
	}
	const note = table.status === "ok" ? why : "This machine has no model table.";
	return { kind: "read", models: [...rows.values()], accounts: [...accounts.values()], note };
}

function modelOf(row: Json): Model | undefined {
	const { label, name, harness, family, account, accounts, needs_level: needsLevel, problem } = row;
	if (typeof label !== "string" || checkValue(Label, label) !== undefined) return undefined;
	if (label !== `table/${text(harness)}/${text(name)}`) return undefined;
	if (!TOKEN.test(text(family)) || typeof needsLevel !== "boolean") return undefined;
	const known = list(accounts);
	if (!TOKEN.test(text(account)) || !known.includes(account)) return undefined;
	return {
		label,
		name: text(name),
		harness: text(harness),
		family: text(family),
		account: known.length > 1 ? text(account) : "",
		levels: levelsOf(row.levels),
		needsLevel,
		problem: lineOf(problem),
	};
}

function levelsOf(value: unknown): Level[] {
	const words = list(value);
	return LEVELS.filter((level) => words.includes(level));
}

/** Reads the answer of `machine` to `--coordinator-tokens`, for those of `spaces` that are there. */
export function tokensOf(ran: Ran, machine: string, spaces: readonly Space[]): Tokens {
	const said = answerOf(ran);
	if (said.kind === "none") return { kind: "failed", detail: said.why };
	const given = json(said.answer.spaces);
	const counts = spaces
		.filter(({ id }) => machineOf(id) === machine)
		.flatMap(({ id, coordinator }) => {
			const tokens = Object.hasOwn(given, nameThere(id)) ? given[nameThere(id)] : null;
			return typeof tokens === "number" && Number.isSafeInteger(tokens) && tokens >= 0
				? [{ space: id, coordinator: coordinator?.address ?? "", tokens }]
				: [];
		});
	return { kind: "read", at: Date.now() as EpochMs, counts };
}
