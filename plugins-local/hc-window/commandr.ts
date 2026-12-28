// Commandr, the coordinator session that directs all others: which space is its own, and its place before all others in
// the list of spaces. Pure functions. The shown name decides (`nameOf` in `layout.ts`), because a new start of Commandr
// gets a new space id. Nothing here goes into the shared layout of hc.

import type { Live, Space } from "./own.ts";

/** The name of the space of Commandr, in lower case. */
const NAME = "commandr";

/** Whether `space` is that of Commandr. The case, outer spaces and an emoji at the start of its name do not count. */
export function isCommandr({ kind, name }: Space): boolean {
	return kind === "space" && plainName(name.trim()).toLowerCase() === NAME;
}

/**
 * `live` with the spaces of Commandr before all others: that of this computer, then the others in the order of the
 * machines. `live` itself when there is none.
 */
export function withCommandrFirst(live: Live): Live {
	const own = live.spaces.filter(isCommandr);
	if (own.length === 0) return live;
	// This computer is not among the machines, so its place is -1.
	const placeOf = ({ machine }: Space) => live.machines.findIndex(({ name }) => name === machine);
	return {
		...live,
		spaces: [
			...own.toSorted((a, b) => placeOf(a) - placeOf(b)),
			...live.spaces.filter((space) => !isCommandr(space)),
		],
	};
}

/** The emoji at the start of a name, with what belongs to it. */
export function emojiOf(name: string): string | undefined {
	return EMOJI.exec(name)?.[0];
}

/** A name without the emoji at its start. */
export function plainName(name: string): string {
	return name.slice(emojiOf(name)?.length ?? 0).trim();
}

// The part after `RGI_Emoji` takes the other ways to write one: U+FE0F where it is not needed, a joined one without it.
const EMOJI = /^\p{RGI_Emoji}(?:[\uFE0F\p{Emoji_Modifier}]|\u200D\p{Extended_Pictographic})*/v;
