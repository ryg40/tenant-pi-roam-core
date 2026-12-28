// Commandr, the coordinator session that directs all others: which terminal it is. The name of its space decides,
// because a new start of it gets a new space id. `tenant.hc-window` normalizes a name in the same way: change them
// together. But it decides for a space by its shown name, also one given in the layout, and this file for one
// coordinator by its own label or folder.

import type { Terminal } from "./wire.ts";

/** The name of the space of Commandr, in lower case. */
const NAME = "commandr";

/** Whether `terminal` is Commandr: a coordinator in the space with this name, on any machine. */
export function isCommandr(terminal: Terminal): boolean {
	const { role, pane } = terminal.labels;
	return pane && role === "coordinator" && plainName(spaceOf(terminal)).toLowerCase() === NAME;
}

/** The name of the space: the one in `<space> / <tab>`, which Herdr writes, else the folder where the terminal started. */
function spaceOf({ labels: { where }, launchFolder }: Terminal): string {
	const end = where.lastIndexOf(" / ");
	return end > 0 ? where.slice(0, end) : (launchFolder.split("/").findLast((part) => part !== "") ?? "");
}

/** A name without the spaces around it and the emoji at its start. */
function plainName(name: string): string {
	return name.trim().replace(EMOJI, "").trim();
}

/** The emoji at the start of a name, with what belongs to it. As in `tenant.hc-window`. */
// The part after `RGI_Emoji` takes the other ways to write one: U+FE0F where it is not needed, a joined one without it.
const EMOJI = /^\p{RGI_Emoji}(?:[\uFE0F\p{Emoji_Modifier}]|\u200D\p{Extended_Pictographic})*/v;
