// The repository for operations: it holds what was done for the other repositories, in one folder for each of them.

import { segmentOf } from "./address.ts";
import type { Clone } from "./repositories.ts";

/** Its folder for documents that belong to no repository. */
export const NO_REPOSITORY = "docs/no-repository";

/** The repository for operations, or why there is none. `named`: what the setting says. */
export type Operations =
	| { readonly kind: "clone"; readonly clone: Clone }
	| { readonly kind: "none"; readonly why: "not-set" }
	| { readonly kind: "none"; readonly why: "not-listed"; readonly named: string };

/** The one among `clones` that the setting names. */
export function operationsIn(clones: readonly Clone[], named: string | undefined): Operations {
	if (named === undefined) return { kind: "none", why: "not-set" };
	const clone = clones.find(({ name }) => name === named);
	return clone === undefined ? { kind: "none", why: "not-listed", named } : { kind: "clone", clone };
}

/** The folder in the repository for operations with the documents of `repository`. A whole folder is one segment too. */
export const folderFor = (repository: string) => `docs/${segmentOf(repository)}`;
