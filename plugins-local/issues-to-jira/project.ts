// The repository of a folder on this computer: the `origin` of its checkout. It reads the `.git` entries and starts no
// program: a repository can name programs that Git would run.

import { lstat, readFile, realpath } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { isRepository, type Place } from "./own.ts";

/** The repository of `folder`. */
export async function placeOf(folder: string): Promise<Place> {
	const start = folder.startsWith("/") ? await realpath(folder).catch(() => undefined) : undefined;
	if (start === undefined) return { kind: "none", why: "no-folder" };
	for (let at = start; ; at = dirname(at)) {
		const entry = join(at, ".git");
		const found = await lstat(entry).catch(() => undefined);
		if (found?.isDirectory()) return originOf(entry);
		// The `.git` of a linked worktree is a small file that names its folder in the main checkout.
		if (found?.isFile() && found.size <= 8_192) {
			const named = /^gitdir: (.+)$/m.exec(await readFile(entry, "utf8").catch(() => ""))?.[1];
			if (named === undefined) return { kind: "none", why: "unreadable" };
			const own = resolve(at, named);
			return originOf(/^(\/.+\/\.git)\/worktrees\/[^/]+$/.exec(own)?.[1] ?? own);
		}
		if (dirname(at) === at) return { kind: "none", why: "no-repository" };
	}
}

/** The most characters of a Git configuration that are read. */
const CONFIG_MAX = 256 * 1024;

/** The most characters of the address of a remote. */
const URL_MAX = 2000;

async function originOf(git: string): Promise<Place> {
	const file = join(git, "config");
	const info = await lstat(file).catch(() => undefined);
	if (!info?.isFile() || info.size > CONFIG_MAX) return { kind: "none", why: "unreadable" };
	const text = await readFile(file, "utf8").catch(() => "");
	const part = /^[ \t]*\[remote "origin"\]([^[]*)/m.exec(text)?.[1];
	const line = part === undefined ? undefined : /^[ \t]*url[ \t]*=([^\n]*)/m.exec(part)?.[1];
	const url = line?.trim().replace(/^"|"$/g, "") ?? "";
	const repository = url === "" || url.length > URL_MAX ? undefined : repositoryOf(url);
	return repository === undefined ? { kind: "none", why: "no-origin" } : { kind: "repository", repository };
}

/** The repository that the address of a remote names; a name and a password in it are left out. */
export function repositoryOf(url: string): string | undefined {
	const whole = /^(?:https?|ssh|git):\/\/(?:[^/@]*@)?([^/:]+)(?::\d+)?\/(.+)$/.exec(url);
	const short = whole ?? /^(?:[^/@:]+@)?([^/:]+):(?!\/\/)(.+)$/.exec(url);
	if (short === null) return undefined;
	const path = short[2]!.replace(/^\/+|\/+$/g, "").replace(/\.git$/, "");
	const repository = `${short[1]!.toLowerCase()}/${path}`;
	return isRepository(repository) ? repository : undefined;
}
