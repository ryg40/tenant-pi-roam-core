// A file from the browser, for the program of a terminal: hc writes it on the machine of the terminal, into a folder of
// its own that goes with the terminal, and types nothing.

import { CoreLink, LinkLost, Refused } from "./core-link.ts";
import type { NotPut, Put } from "./own.ts";

/** How long hc may take for one file: it can go on to another machine over a slow line. */
const PUT_MS = 60_000;

/** Stores `bytes` as `name` for the terminal at `address` of the core at `path`. */
export async function putFile(path: string, address: string, name: string, bytes: Buffer): Promise<Put> {
	let link: CoreLink | undefined;
	try {
		link = await CoreLink.open(path);
		const data = bytes.toString("base64");
		const stored = await link.call("terminal.put", { terminal: address, name, data }, PUT_MS);
		return typeof stored.path === "string" ? { kind: "put", path: stored.path } : { kind: "not", why: "refused" };
	} catch (error) {
		if (error instanceof Refused) return { kind: "not", why: whyOf(error.kind) };
		if (error instanceof LinkLost) return { kind: "not", why: "unlinked" };
		throw error;
	} finally {
		link?.close();
	}
}

function whyOf(kind: string): NotPut {
	switch (kind) {
		case "not_found":
		case "finished":
			return "gone";
		case "machine_unknown":
		case "unavailable":
			return "machine";
		default:
			return "refused";
	}
}
