// What makes the preview of a space old before its time: another set, coordinator, account or state of a start. A
// change of anything else, such as the tokens, only shows at the next regular read.

import { machineOf } from "./machines.ts";
import type { Account, Board, Run, ShownSet, Told } from "./own.ts";

/** What a preview of a space was asked about. */
export type Cause = {
	readonly revision: number;
	/** The address of the coordinator, or `""`. */
	readonly coordinator: string;
	/** The preview of the last start, and what became of it, or `""`. */
	readonly run: string;
	readonly state: Run["state"] | "";
	/** The active account of each family with a choice; `null`: the model table is not read yet. */
	readonly accounts: Pick<Account, "family" | "active">[] | null;
};

/** What a preview of `space` is about now; `null`: the space is not known. */
export function causeOf(
	space: string,
	sets: readonly ShownSet[],
	runs: readonly Run[],
	board: Board,
	told: readonly Told[],
): Cause | null {
	const found = board.kind === "live" ? board.spaces.find(({ id }) => id === space) : undefined;
	if (found === undefined) return null;
	const models = told.find(({ machine }) => machine === machineOf(space))?.models;
	const run = runs.find((one) => one.space === space);
	return {
		revision: sets.find((set) => set.space === space)?.revision ?? 0,
		coordinator: found.coordinator?.address ?? "",
		run: run?.preview ?? "",
		state: run?.state ?? "",
		accounts: models?.kind === "read" ? models.accounts.map(({ family, active }) => ({ family, active })) : null,
	};
}

/** What is known after `before`: a table that is read again leaves the accounts as they were. */
export const causeAfter = (before: Cause | undefined, now: Cause): Cause =>
	now.accounts === null && before !== undefined ? { ...now, accounts: before.accounts } : now;

/** Whether a preview about `a` is still one about `b`. The first table of a machine tells of no change. */
export function sameCause(a: Cause, b: Cause): boolean {
	return (
		a.revision === b.revision &&
		a.coordinator === b.coordinator &&
		a.run === b.run &&
		a.state === b.state &&
		(a.accounts === null || b.accounts === null || sameAccounts(a.accounts, b.accounts))
	);
}

const sameAccounts = (a: NonNullable<Cause["accounts"]>, b: NonNullable<Cause["accounts"]>) =>
	a.length === b.length && a.every(({ family, active }, at) => family === b[at]!.family && active === b[at]!.active);
