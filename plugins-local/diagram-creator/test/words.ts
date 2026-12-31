// The words of a drawing for tests: each one is its own name.

import type { PlanWords } from "../plan.ts";

const COUNTED = new Set(["things", "groups", "runHere"]);

/** The words. */
export const WORDS = new Proxy({} as PlanWords, {
	get: (_, name) => (COUNTED.has(String(name)) ? (count: number) => `${count}` : String(name)),
});
