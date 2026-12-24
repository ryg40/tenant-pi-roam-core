// At most two streams of this user read terminals of other machines at a time, with those of the Herdr app together.
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

import { join } from "node:path";
import { claimFolder, isGone, takeFile } from "./claim-files.mjs";
import { BridgeError } from "./output.mjs";

const SLOTS = 2;

/** From this age on, a slot file that cannot be read counts as left behind. */
const UNREADABLE_MS = 10_000;

/** Takes a slot: `{ release }`. Throws a `BridgeError` when none is free. */
export function takeRemoteSlot() {
	const folder = claimFolder("remote-streams");
	const stale = (info, mark) => (mark === null ? Date.now() - info.mtimeMs >= UNREADABLE_MS : isGone(mark));
	for (let n = 0; n < SLOTS; n += 1) {
		const slot = takeFile(join(folder, `slot-${n}.lock`), stale, UNREADABLE_MS, { dropMark: true });
		if (slot === "no_folder")
			throw new BridgeError("internal", "The chat engine cannot open its folder for remote chats.");
		if (slot !== "taken") return slot;
	}
	throw new BridgeError("busy", `At most ${SLOTS} chats of other machines can be read at once.`);
}
