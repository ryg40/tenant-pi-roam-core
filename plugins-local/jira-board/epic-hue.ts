// Steady display colour for an epic when Jira leaves its hue grey.

import type { Epic, Hue } from "./own.ts";

const PALETTE: readonly Exclude<Hue, "grey">[] = ["purple", "orange", "teal", "red", "blue", "yellow", "green"];

/** Display hue for an epic: its own when Jira sets a colour, else a steady palette hue derived from its key. */
export function epicHueOf(epic: Pick<Epic, "key" | "hue"> | undefined): Hue | undefined {
	if (epic === undefined) return undefined;
	if (epic.hue !== "grey") return epic.hue;
	let sum = 17;
	for (const letter of epic.key) sum = (sum * 31 + (letter.codePointAt(0) ?? 0)) % 9973;
	return PALETTE[sum % PALETTE.length];
}
