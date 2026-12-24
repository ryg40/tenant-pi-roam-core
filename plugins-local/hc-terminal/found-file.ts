// The file that a word of a terminal names, as the page of `tenant.hc-files` shows it: below the repository of the
// terminal's folder, or below the folder itself. Only its place is told, never what is in it.

import { lstat, realpath, stat } from "node:fs/promises";
import { homedir, hostname } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CoreLink, json, LinkLost, Refused } from "./core-link.ts";
import type { FoundFile } from "./own.ts";

/** What a word can name: a path, and the line behind it. */
type Reading = { readonly path: string; readonly line: number | null };

/** `file:12`, also with more behind it as compilers and `grep` print it, and `file#L12`. */
const WITH_LINE = /^([^:]+)(?::|#L)([1-9]\d{0,8})(?!\d)/;

/** The first of `names` that is there for the terminal at `address` of the core at `core`; none for another machine. */
export async function findFile(
	core: string,
	address: string,
	names: readonly string[],
): Promise<FoundFile | undefined> {
	if (address.includes("/")) return undefined;
	const cwd = await folderOf(core, address);
	const folder = cwd === undefined ? undefined : await realpath(cwd).catch(() => undefined);
	if (folder === undefined) return undefined;
	const root = await rootOf(folder);
	for (const { path, line } of names.flatMap(readings)) {
		const real = await realpath(resolve(folder, path)).catch(() => undefined);
		if (real === undefined || (real !== root && !real.startsWith(root === "/" ? root : `${root}/`))) continue;
		const found = await stat(real).catch(() => undefined);
		const isFolder = found?.isDirectory() === true;
		if (isFolder || found?.isFile())
			return { path: relative(root, real), folder: isFolder, line: isFolder ? null : line };
	}
	return undefined;
}

/** Where the program of the terminal works now. */
async function folderOf(core: string, address: string): Promise<string | undefined> {
	let link: CoreLink | undefined;
	try {
		link = await CoreLink.open(core);
		const answer = await link.call("terminal.get", { terminal: address });
		const front = json(answer.foreground).cwd;
		const cwd = typeof front === "string" && front !== "" ? front : answer.cwd;
		return typeof cwd === "string" && cwd !== "" ? cwd : undefined;
	} catch (error) {
		if (error instanceof Refused || error instanceof LinkLost) return undefined;
		throw error;
	} finally {
		link?.close();
	}
}

/** The nearest folder from `folder` upward with a `.git`, else `folder`. */
async function rootOf(folder: string): Promise<string> {
	for (let at = folder; ; at = dirname(at)) {
		if ((await lstat(join(at, ".git")).catch(() => undefined)) !== undefined) return at;
		if (dirname(at) === at) return folder;
	}
}

/** The ways to read `name`, the whole of it first: a file can have a `:` in its name. */
function readings(name: string): Reading[] {
	const path = pathOf(name);
	if (path === undefined || path.includes("\0")) return [];
	const [, before, line] = WITH_LINE.exec(path) ?? [];
	const whole = { path, line: null };
	return before === undefined ? [whole] : [whole, { path: before, line: Number(line) }];
}

/** `name` as a path: `~` is the home folder, and a `file:` address counts only for this machine. */
function pathOf(name: string): string | undefined {
	if (name === "~" || name.startsWith("~/")) return join(homedir(), name.slice(1));
	if (!/^file:/i.test(name)) return name;
	const url = URL.parse(name);
	if (url === null || !["", "localhost", hostname().toLowerCase()].includes(url.hostname)) return undefined;
	try {
		return `${fileURLToPath(`file://${url.pathname}`)}${/^#L\d+$/.test(url.hash) ? url.hash : ""}`;
	} catch {
		// An encoded slash is no path.
		return undefined;
	}
}
