// What the page and the parts in the rail look up in the shared object for one space.

import type { ShownSet, Told } from "./own.ts";

/** What the helper of a machine said, or nothing yet. */
export const toldOf = (told: readonly Told[], machine: string): Told =>
	told.find((one) => one.machine === machine) ?? { machine, tokens: { kind: "reading" }, models: { kind: "reading" } };

const NO_ROLES: ShownSet["roles"] = { coordinator: null, researcher: null, worker: null, reviewers: [] };

/** The kept set of `space`; an empty one with revision 0 when there is none. */
export const setOf = (sets: readonly ShownSet[], space: string): ShownSet =>
	sets.find((set) => set.space === space) ?? { space, revision: 0, roles: NO_ROLES, lost: [] };
