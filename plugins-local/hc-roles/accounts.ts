// The change of the active account of a family. As with a start, the owner answers a question that this server run
// gave out, and each question is good for one run of the helper.

import { randomUUID } from "node:crypto";
import { type Ran, runHelper } from "./helper.ts";
import { modelsOf } from "./models.ts";
import type { Account, AccountChange, AccountChanged } from "./own.ts";

/** A question, with its change once there is one. */
type Asked = { readonly change: AccountChange; changed?: Promise<AccountChanged> };

/** How many of the last questions are known. */
const QUESTIONS = 100;

/** How long the helper may take: the table with the models of all providers, and the change alone. */
const HELPER_MS = { models: 30_000, change: 20_000 } as const;

const refused = (why: "used" | "account" | "busy" | "failed", detail = ""): AccountChanged => ({
	kind: "refused",
	why,
	detail,
});

/**
 * The questions and changes of this server run. `busy`: the machines on which a start or a change runs. `ended` hears of
 * each change that looked at the table of a machine, whatever came of it.
 */
export class Accounts {
	readonly #busy: Set<string>;
	readonly #ended: (machine: string) => void;
	readonly #asked = new Map<string, Asked>();

	constructor(busy: Set<string>, ended: (machine: string) => void) {
		this.#busy = busy;
		this.#ended = ended;
	}

	/** Gives the question of `change` its name. */
	ask(change: AccountChange): string {
		const id = randomUUID();
		this.#asked.set(id, { change });
		for (const old of this.#asked.keys()) if (this.#asked.size > QUESTIONS) this.#asked.delete(old);
		return id;
	}

	/** Makes the change of question `id`. Each later call with `id` gets the answer of the first. */
	async change(id: string): Promise<AccountChanged> {
		const asked = this.#asked.get(id);
		if (asked === undefined) return refused("used");
		asked.changed ??= this.#change(asked.change);
		return await asked.changed;
	}

	async #change({ machine, family, from, to }: AccountChange): Promise<AccountChanged> {
		if (this.#busy.has(machine)) return refused("busy");
		this.#busy.add(machine);
		try {
			const now = accountIn(await runHelper(["--models"], HELPER_MS.models, machine), family);
			if (typeof now === "string") return refused("failed", now);
			if (now?.active !== from || !now.accounts.includes(to)) return refused("account");
			const ran = await runHelper(["--active", family, to], HELPER_MS.change, machine);
			if (ran.kind === "missing") return refused("failed", ran.why);
			if (ran.kind === "stopped") return { kind: "unknown" };
			const then = accountIn(ran, family);
			if (typeof then !== "string") return then?.active === to ? { kind: "done" } : { kind: "unknown" };
			// Only its own word for a refusal says that it wrote nothing.
			return ran.lines.at(-1)?.ok === false ? refused("failed", then) : { kind: "unknown" };
		} finally {
			this.#busy.delete(machine);
			this.#ended(machine);
		}
	}
}

/** The accounts of `family` in an answer with the model table; a text says why there is no answer. */
function accountIn(ran: Ran, family: string): Account | string | undefined {
	const models = modelsOf(ran);
	return models.kind === "read"
		? models.accounts.find((account) => account.family === family)
		: models.kind === "failed"
			? models.detail
			: undefined;
}
