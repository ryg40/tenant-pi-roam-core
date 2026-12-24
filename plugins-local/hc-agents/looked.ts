// The one write of this plugin: the turn that a person looked at, in the label that all windows share, also those of
// Herdr.

import { CoreLink } from "./core-link.ts";

/** Tells the core at `path` that a person looked at the turn `turn` of the terminal at `address`. */
export async function markSeen(path: string, address: string, turn: number): Promise<void> {
	const link = await CoreLink.open(path, () => {});
	try {
		await link.call("terminal.label", { terminal: address, labels: { "herdr.seen": `${turn}` } });
	} finally {
		link.close();
	}
}
