// The host names of an account's SSH configuration, also through `Include`. Names only: no address, user or key leaves
// this file. The rules are those of Herdr.
//
// Parts from a fork of Herdr (Apache-2.0, see plugins-local/hc-chat/engine/LICENSE), changed for Pi Roam.

import { constants } from "node:fs";
import { glob, open } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { type Hosts, isHost } from "./own.ts";

/** ssh stops at this depth of `Include`. */
const DEPTH = 16;

/** More files, or a longer file, are no configuration that a person wrote. */
const FILES = 200;
const FILE_BYTES = 1024 * 1024;

/** The first usable name of each `Host` line, in the order of the files. A pattern and a name like an option are none. */
export async function sshHosts(home = homedir()): Promise<Hosts> {
	const folder = join(home, ".ssh");
	const hosts = new Set<string>();
	const seen = new Set<string>();
	const read = async (path: string, depth: number) => {
		if (seen.has(path) || seen.size >= FILES) return;
		seen.add(path);
		for (const line of (await textOf(path)).split("\n")) {
			const [, keyword = "", value = ""] = /^\s*([^\s#=]+)\s*=?\s*(.*)$/.exec(line) ?? [];
			// As in ssh, a word that starts with an unquoted `#` ends the line.
			const words = (value.match(/"[^"]*"|#.*|\S+/g) ?? [])
				.filter((word) => !word.startsWith("#"))
				.map((word) => word.replace(/^"|"$/g, ""));
			if (keyword.toLowerCase() === "host") {
				const name = words.find(isHost);
				if (name !== undefined) hosts.add(name);
			} else if (keyword.toLowerCase() === "include" && depth < DEPTH) {
				for (const word of words)
					for (const file of await filesOf(word, home, folder)) await read(file, depth + 1).catch(() => {});
			}
		}
	};
	try {
		await read(join(folder, "config"), 0);
	} catch (error) {
		// Only the first file ends here: an included one that can't be read is left out, as ssh does.
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") return { kind: "failed" };
	}
	return { kind: "read", hosts: [...hosts] };
}

/** The files that a word of `Include` names: `~` is the home folder, and a relative path is under `~/.ssh`. */
async function filesOf(word: string, home: string, folder: string): Promise<string[]> {
	const path = word.startsWith("~/") ? join(home, word.slice(2)) : isAbsolute(word) ? word : join(folder, word);
	if (!/[*?[]/.test(path)) return [path];
	const files: string[] = [];
	for await (const file of glob(path)) files.push(file);
	return files.sort();
}

/** The text of a plain file: a pipe or a device would never end. */
async function textOf(path: string): Promise<string> {
	const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
	try {
		const facts = await file.stat();
		if (!facts.isFile() || facts.size > FILE_BYTES) throw new Error("no configuration file");
		return await file.readFile("utf8");
	} finally {
		await file.close();
	}
}
