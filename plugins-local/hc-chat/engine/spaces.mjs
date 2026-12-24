// The names of the spaces for the mode `list`. A terminal names its space only by an id (its label `herdr.space`). The
// names come from the document `herdr-app` of the core of this machine, which holds the spaces that someone named, and
// else from the label `where` of the terminal (`<space> / <tab>`). Pi Roam and Herdr share that document; no window of
// Herdr is asked.
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

import { hcCall } from "./hc.mjs";
import { splitAddress } from "./terminals.mjs";

/** The named spaces, `{ names, done }`: `names` settles with a map from the id to the name, `done` when `hc` has ended. */
export function spaceNames(signal) {
	// On macOS `hc connect` can restart a running core, when it repairs the login session of that core. `where` remains.
	if (process.platform === "darwin") return { names: Promise.resolve(new Map()), done: Promise.resolve() };
	const { answer, done } = hcCall("doc.get", { name: "herdr-app" }, signal);
	return { names: answer.then((result) => namesOf(result?.value?.spaces)), done };
}

function namesOf(spaces) {
	const named = (Array.isArray(spaces) ? spaces : []).filter(
		(space) => typeof space?.id === "string" && typeof space.name === "string" && space.name.trim() !== "",
	);
	return new Map(named.map(({ id, name }) => [id, name]));
}

/** The name of the space of `terminal`, or `null`. */
export function spaceName(terminal, names) {
	const id = terminal.labels?.["herdr.space"];
	if (typeof id !== "string" || id === "") return null;
	const where = terminal.labels.where;
	// The document names only the spaces of this machine.
	const known = splitAddress(terminal.address).machine === null ? names.get(id) : undefined;
	return known ?? ((typeof where === "string" && where.split(" / ")[0].trim()) || null);
}
