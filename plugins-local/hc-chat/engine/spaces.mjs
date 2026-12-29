// The names of the spaces for the mode `list`. A terminal names its space only by an id (its label `herdr.space`). The
// names come from the document `herdr-app` of the core of this machine, else from the label `where` of the terminal
// (`<space> / <tab>`), else from the folder of the space in that document. Only a terminal whose space has no folder there
// gives the folder where it started. Pi Roam and Herdr share that document; no window of Herdr is asked.
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

import { basename } from "node:path";
import { hcCall } from "./hc.mjs";
import { splitAddress } from "./terminals.mjs";

/**
 * The spaces of the document, `{ spaces, done }`: `spaces` settles with a map from the id to `{ name, folder }`, `done`
 * when `hc` has ended.
 */
export function documentSpaces(signal) {
	// On macOS `hc connect` can restart a running core, when it repairs the login session of that core. `where` remains.
	if (process.platform === "darwin") return { spaces: Promise.resolve(new Map()), done: Promise.resolve() };
	const { answer, done } = hcCall("doc.get", { name: "herdr-app" }, signal);
	return { spaces: answer.then((result) => spacesOf(result?.value?.spaces)), done };
}

function spacesOf(spaces) {
	const known = (Array.isArray(spaces) ? spaces : []).filter((space) => typeof space?.id === "string");
	return new Map(known.map(({ id, name, folder }) => [id, { name: textOf(name), folder: textOf(folder) }]));
}

const textOf = (value) => (typeof value === "string" && value.trim() !== "" ? value : "");

/** The name of the space of `terminal`, or `null`. */
export function spaceName(terminal, spaces) {
	const id = terminal.labels?.["herdr.space"];
	if (typeof id !== "string" || id === "") return null;
	const where = terminal.labels.where;
	// The document has only the spaces of this machine.
	const space = splitAddress(terminal.address).machine === null ? spaces.get(id) : undefined;
	return space?.name || textOf(where).split(" / ")[0].trim() || basename(space?.folder || terminal.cwd || "") || null;
}
