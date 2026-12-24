// The color of a family of models, by its name: the same family has one color in the tiles and in the legend.

import { HARNESS_HUES } from "./harnesses.ts";
import { OFF_TABLE } from "./off-table.ts";

/** A color of the stylesheet (`data-hue`); `none`: the quiet color of "Any". */
export type Hue = "red" | "green" | "blue" | "cyan" | "violet" | "none";

const HUES: ReadonlyMap<string, Hue> = new Map([
	["google", "cyan"],
	[OFF_TABLE.family, "violet"],
	...Object.entries(HARNESS_HUES),
]);

/** The color of `family`. A family `<word>-<more>` has the one of `<word>`, as in Herdr. */
export const hueOf = (family: string): Hue => HUES.get(family.split("-")[0]!) ?? "none";
