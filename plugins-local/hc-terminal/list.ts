// The live terminals for the picker, read from the core once per call.

import { CoreLink, json, LinkLost } from "./core-link.ts";
import type { Listed, TerminalRow } from "./own.ts";
import { whyOver } from "./terminal-link.ts";

/** The live terminals of the core at `path`, or why they are not known. */
export async function listTerminals(path: string): Promise<Listed> {
	let link: CoreLink | undefined;
	try {
		link = await CoreLink.open(path);
		const { terminals } = await link.call("terminal.list", {});
		return { kind: "live", terminals: Array.isArray(terminals) ? terminals.map(rowOf) : [] };
	} catch (error) {
		const over = whyOver(error);
		return { kind: "lost", why: over instanceof LinkLost ? over.why : "protocol" };
	} finally {
		link?.close();
	}
}

/** A terminal of hc as a row; hc's words are checked here, once. */
function rowOf(value: unknown): TerminalRow {
	const { address, name, title, foreground, argv, cwd } = json(value);
	const front = json(foreground);
	return {
		address: text(address),
		title: text(title) || text(name),
		program: baseName(text(front.name) || text(first(front.argv)) || text(first(argv))),
		folder: text(front.cwd) || text(cwd),
	};
}

function text(value: unknown): string {
	return typeof value === "string" ? value : "";
}

function first(value: unknown): unknown {
	return Array.isArray(value) ? value[0] : undefined;
}

function baseName(program: string): string {
	return program.slice(program.lastIndexOf("/") + 1);
}
