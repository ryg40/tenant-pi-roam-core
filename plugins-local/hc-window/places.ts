// Where each terminal is, and the order in which the page steps through them.

import { addressesOf } from "./grid.ts";
import { GROUPS, type Group, type Live, type Space, type Tab, type Terminal } from "./own.ts";

/** A terminal with its space and tab. */
export type Place = { readonly terminal: Terminal; readonly space: Space; readonly tab: Tab };

/** Every terminal by address, in the order of the rail. */
export type Places = ReadonlyMap<string, Place>;

/** The places of a view. */
export function placesOf({ spaces, terminals }: Live): Places {
	const byAddress = new Map(terminals.map((terminal) => [terminal.address, terminal]));
	const places = new Map<string, Place>();
	for (const space of spaces)
		for (const tab of space.tabs)
			for (const address of addressesOf(tab)) {
				const terminal = byAddress.get(address);
				if (terminal !== undefined) places.set(address, { terminal, space, tab });
			}
	return places;
}

/** The agent after `from` in the order of the rail, or before it with `step` -1, round; `only`: one in that state. */
export function agentFrom(places: Places, from: string | undefined, step: 1 | -1, only?: Group): string | undefined {
	const all = [...places.values()];
	const at = all.findIndex(({ terminal }) => terminal.address === from);
	const start = at < 0 && step < 0 ? 0 : at;
	for (let count = 1; count <= all.length; count++) {
		const { terminal } = all[(start + step * count + all.length * 2) % all.length]!;
		if (terminal.group !== null && (only === undefined || terminal.group === only)) return terminal.address;
	}
	return undefined;
}

/** The agents that need the person, in the order in which "Overview" goes to them: the pinned ones first, as in Herdr. */
export function waitingIn(places: Places): readonly string[] {
	const waiting = [...places.values()].flatMap(({ terminal }) => (terminal.group === "needs-you" ? [terminal] : []));
	return [...waiting.filter(({ pinned }) => pinned), ...waiting.filter(({ pinned }) => !pinned)].map(
		({ address }) => address,
	);
}

/** The most urgent state among `addresses`; `null` without an agent. */
export function worstOf(places: Places, addresses: readonly string[]): Group | null {
	const groups = new Set(addresses.map((address) => places.get(address)?.terminal.group));
	return GROUPS.find((group) => groups.has(group)) ?? null;
}

/** The terminal to use in `tabs`: the one used last there that is open, else the first open one, else the first. */
export function firstIn(tabs: readonly Tab[], recent: readonly string[]): string | undefined {
	const open = tabs.flatMap(({ nodes }) =>
		nodes.flatMap(({ kind, address, closed }) => (kind === "pane" && !closed ? [address] : [])),
	);
	return recent.find((address) => open.includes(address)) ?? open[0] ?? tabs.flatMap(addressesOf)[0];
}
