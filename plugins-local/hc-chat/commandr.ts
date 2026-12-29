// Commandr, the coordinator session that directs all others: which agent it is. The name of its space decides, because a
// new start of it gets a new space id. `commandr.ts` of `tenant.hc-agents` and `tenant.hc-window` normalize a name in the
// same way: change them together. The engine gives the name, also that of a space that nobody named (`spaces.mjs`).

import type { Agent } from "./own.ts";

/** The name of the space of Commandr, in lower case. */
const NAME = "commandr";

/** The emoji at the start of a name, with what belongs to it. As in `tenant.hc-window`. */
// The part after `RGI_Emoji` takes the other ways to write one: U+FE0F where it is not needed, a joined one without it.
const EMOJI = /^\p{RGI_Emoji}(?:[\uFE0F\p{Emoji_Modifier}]|\u200D\p{Extended_Pictographic})*/v;

/** Whether `agent` is Commandr: a coordinator of this machine in the space with this name. */
export function isCommandr({ role, space, machine }: Agent): boolean {
	const plainName = space.trim().replace(EMOJI, "").trim().toLowerCase();
	return role === "coordinator" && machine === "" && plainName === NAME;
}
