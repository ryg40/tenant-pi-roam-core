// How the page words a problem, a state and what came of a command.

import { PROGRAM_LABELS } from "./harnesses.ts";
import type { Words } from "./messages.ts";
import type { Outcome, Problem, State, WaitsFor } from "./own.ts";

/** A problem in words. */
export function problemText({ code, text }: Problem, t: Words): string {
	switch (code) {
		case "old_node":
		case "missing":
		case "version":
		case "config":
		case "other":
			return t("problem.other", text);
		default:
			return t(`problem.${code}`);
	}
}

/** Why a command did not go out, or is not known to have. The bridge's own words are English sentences. */
export function outcomeText({ why, reason }: Outcome, t: Words): string {
	if (why !== "bridge") return t(`why.${why}`);
	return reason === "" || /[.!?]$/.test(reason) ? reason : `${reason}.`;
}

/** What an agent does; for a blocked one, what it waits for. */
export function stateText(state: State, waitsFor: WaitsFor, t: Words): string {
	return state === "blocked" ? t(`waits.${waitsFor}`) : t(`state.${state}`);
}

/** ServR's display name for a coding agent program. */
export function programLabel(program: string): string {
	return PROGRAM_LABELS.get(program) ?? program;
}
