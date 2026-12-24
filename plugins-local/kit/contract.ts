// The kit's kind (`tenant.kit.tools`): which parts of the kit the agents at and below a place get. The plugin seeds one
// in Pi with every part on; "Override here" in a session is that session's switch. The command rules are no part: they
// have no switch.

import { admin, arr, bool, method, obj, oneOf, type Static, viewer } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { kitPlugin } from "./plugin.ts";

/** The parts with a switch, in the order that Settings shows them. */
export const PARTS = ["language", "report", "skills", "memory"] as const;

/** A part with a switch. */
export const Part = oneOf(...PARTS);

/** A part with a switch. */
export type Part = Static<typeof Part>;

/** The parts that are off. */
export const Off = arr(Part);

/** The kit's switches. A person needs Admin to change them: they decide what an owner's agent is told. */
export const KitKind = kitPlugin.thing("tools", {
	version: 1,
	make: { for: "people", atLeast: admin },
	override: true,
	state: { off: Off },
	methods: { switchPart: method(obj({ part: Part, on: bool() })) },
	ticks: {
		read: { label: messages.message("tickRead"), for: "people", gives: ["off"], atLeast: viewer },
		use: { label: messages.message("tickUse"), for: "agents", gives: ["off"], atLeast: viewer },
		edit: { label: messages.message("tickEdit"), for: "people", gives: ["read", "switchPart"], atLeast: admin },
	},
	input: obj({ off: Off }),
	seed: { name: "Owner's kit", input: { off: [] } },
});
