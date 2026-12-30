// The text of an entry as the person has it: the one of the list or the original, each with their own change.

import type { Copyable, Entry } from "./library.ts";

/** Which text of an entry the person chose, and their change of each; no change: as it is stored. */
export type Version = {
	readonly of: "text" | "original";
	readonly text?: string | undefined;
	readonly original?: string | undefined;
};

/** An entry that the person left as it is. */
export const AS_STORED: Version = { of: "text" };

/** The chosen text without the change. */
export function storedOf(entry: Entry, { of }: Version): Copyable {
	return of === "original" && entry.kind === "prompt" && entry.original !== null ? entry.original : entry;
}

/** The text as the person sees it when the row is open: what each button copies. */
export function textOf(entry: Entry, version: Version): string {
	return version[version.of] ?? storedOf(entry, version).text;
}
