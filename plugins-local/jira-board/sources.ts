// Where the search for a first prompt looks: in the documents of the repository.

import { DOCUMENTS } from "./documents.ts";
import type { Reader } from "./passages.ts";

/** The sources, in the order in which they are read. */
export const SOURCES: readonly Reader[] = [DOCUMENTS];
