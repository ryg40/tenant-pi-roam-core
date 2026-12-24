// What is special about the harness that the helper starts: Pi alone.

import type { Json } from "./core.ts";

/** The programs of the harnesses: one runs before its agent reports to hc. */
export const PROGRAMS: ReadonlySet<string> = new Set(["pi"]);

/** The harness in the label of a row of the model table, as a pattern. */
export const LABEL_HARNESS = "pi";

/** Whether the models and accounts of the helper's harness `name` have no place on the page. */
export const isLeftOut = (name: string): boolean => name !== "pi";

/** Whether a planned agent starts without permission questions. */
export const startsUnasked = (_planned: Json): unknown => false;

/** The harnesses that a short line leaves out before a model, as in Herdr: the name of the model says enough. */
export const UNNAMED: ReadonlySet<string> = new Set(["pi"]);

/** The families for which the page offers the level `max`, as in Herdr (`OFFERED_LEVELS`). */
export const MAX_LEVEL_FAMILIES: ReadonlySet<string> = new Set();

/** The harness and the account of a program name in a line. */
export function harnessIn(program: string): { readonly harness: string; readonly account: string } {
	return { harness: program, account: "" };
}

/** The colors of the families that only another edition has: none. */
export const HARNESS_HUES: Readonly<Record<string, "red" | "green" | "blue">> = {};
