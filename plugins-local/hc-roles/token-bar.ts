// The rules of the token bar of a coordinator, as in Herdr: its count, its steps and its length.

import type { Space, Tokens } from "./own.ts";

/** The first step, and the end of the bar with the second one. */
const STEPS = { warning: 240_000, full: 300_000 } as const;

/** The tokens of the coordinator that `space` has now; `undefined`: not known. */
export function countOf({ id, coordinator }: Space, tokens: Tokens): number | undefined {
	if (tokens.kind !== "read") return undefined;
	return tokens.counts.find((one) => one.space === id && one.coordinator === (coordinator?.address ?? ""))?.tokens;
}

/** The step of a count, in the words of Elanor's `Meter`. */
export const levelOf = (count: number) =>
	count >= STEPS.full ? "negative" : count >= STEPS.warning ? "warning" : "neutral";

/** How much of the bar a count fills. */
export const percentOf = (count: number) => Math.min(100, (count / STEPS.full) * 100);
