// Finds the package servr of tenant-pi on this computer, when no configuration file of the plugin names it. Every plugin
// that runs modules of servr has this same file, because a plugin cannot import from another one: change all of them
// together.

import { access, readdir, readFile, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, dirname, isAbsolute, join } from "node:path";

/**
 * The folder of servr that has the module `module`: that of the program `servr` or `artifactr` in `PATH` or
 * `~/.local/bin`, else that of the kit that a profile of Pi names. `undefined`: there is none.
 */
export async function servrHere(module: string): Promise<string | undefined> {
	const has = (folder: string) => isThere(join(folder, "server", module));
	const places = [...(process.env.PATH ?? "").split(delimiter), join(homedir(), ".local", "bin")];
	for (const name of ["servr", "artifactr"]) {
		for (const place of places) {
			if (place === "") continue;
			const program = await realpath(join(place, name)).catch(() => undefined);
			if (program === undefined) continue;
			for (const path of [program, ...(await namedIn(program))]) {
				const found = await above(path, has);
				if (found !== undefined) return found;
			}
		}
	}
	for (const folder of await kitsOfProfiles()) if (await has(folder)) return folder;
	return undefined;
}

/** How far a program of servr lies below the folder of servr at most. */
const DEPTH = 6;

async function above(path: string, has: (folder: string) => Promise<boolean>): Promise<string | undefined> {
	let at = path;
	for (let up = 0; up < DEPTH; up += 1) {
		at = dirname(at);
		if (await has(at)) return at;
	}
	return undefined;
}

/** The most bytes of a small text that starts the real program. */
const STARTER_MAX = 8192;

/** The programs that the starter `program` names, with their real paths. */
async function namedIn(program: string): Promise<string[]> {
	try {
		const { size } = await stat(program);
		if (size >= STARTER_MAX) return [];
		const named = (await readFile(program, "utf8")).match(/\/[^\s"'$]*\/(?:servr|artifactr)(?=["'\s]|$)/g) ?? [];
		return await Promise.all(named.map((path) => realpath(path).catch(() => path)));
	} catch {
		return [];
	}
}

/** What the installer of tenant-pi writes into each profile of Pi, behind the folder of the kit. */
const OF_KIT = /\/packages\/tenantext\/?$/;

/**
 * The folder of servr in each kit that a profile of Pi names, the profile that changed last first. The kit has these
 * files also when its installer left out the module servr, which then has no program.
 */
async function kitsOfProfiles(): Promise<string[]> {
	const profiles = join(homedir(), ".pi", "profiles");
	const names = await readdir(profiles).catch(() => []);
	const found = await Promise.all(
		names.map(async (name) => {
			const path = join(profiles, name, "settings.json");
			try {
				return { at: (await stat(path)).mtimeMs, folders: kitsIn(JSON.parse(await readFile(path, "utf8"))) };
			} catch {
				// No profile, or one that cannot be read: it names no kit.
				return { at: 0, folders: [] };
			}
		}),
	);
	return found.sort((a, b) => b.at - a.at).flatMap(({ folders }) => folders);
}

/** The folders of servr by the list `packages` of `settings`, which is a file of another program. */
function kitsIn(settings: unknown): string[] {
	const packages = isRecord(settings) ? settings.packages : undefined;
	if (!Array.isArray(packages)) return [];
	return packages.flatMap((entry: unknown) => {
		const source = isRecord(entry) ? entry.source : entry;
		if (typeof source !== "string" || !isAbsolute(source) || !OF_KIT.test(source)) return [];
		return [source.replace(OF_KIT, "/packages/servr")];
	});
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function isThere(path: string): Promise<boolean> {
	return access(path).then(
		() => true,
		() => false,
	);
}
