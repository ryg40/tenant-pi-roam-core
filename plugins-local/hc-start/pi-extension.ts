// The copies of the extension of Pi (`extension/`) that a started Pi loads: an update of this plugin can take its own folder
// away, and a Pi reads the files again at `/reload`. A shared file names one of them, for a Pi that starts elsewhere.

import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { lstat, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative } from "node:path";
import { pluginFile } from "@earendil-works/chord/plugins";
import { hcStartPlugin } from "./plugin.ts";

/**
 * The path of the extension in a copy below `dataDir`, made when it is not there. Its folder is named by the content: a
 * Pi that runs keeps the version that it started with.
 */
export async function keptExtension(dataDir: string, source = pluginFile("extension")): Promise<string> {
	const names = (await readdir(source)).sort();
	const files = await Promise.all(names.map(async (name) => ({ name, text: await readFile(join(source, name)) })));
	const hash = createHash("sha256");
	for (const { name, text } of files) hash.update(`${name}\n${text.length}\n`).update(text);
	const folder = join(dataDir, hcStartPlugin.name, `extension-${hash.digest("hex").slice(0, 16)}`);
	const path = join(folder, "pi-chat.ts");
	if (existsSync(path)) return path;
	await mkdir(dirname(folder), { recursive: true });
	const whole = await mkdtemp(`${folder}.`);
	await Promise.all(files.map(({ name, text }) => writeFile(join(whole, name), text)));
	try {
		await rename(whole, folder);
	} catch (error) {
		await rm(whole, { recursive: true, force: true });
		// Another start made it meanwhile.
		if (!existsSync(path)) throw error;
	}
	return path;
}

/** The first line of the shared file: with another one, the file is not ours. scripts/terminal-pi.sh compares it too: change both together. */
const OURS = "// Pi Roam (plugin tenant.hc-start) writes this file at each start.\n";

/** The shared file. The launcher of tenant-pi has the same rule, also on macOS: change both together. */
function sharedPath(): string {
	const set = process.env.XDG_DATA_HOME ?? "";
	return join(isAbsolute(set) ? set : join(homedir(), ".local", "share"), hcStartPlugin.name, "pi-chat.ts");
}

/** What is at the place of the shared file. A link is not ours, whatever it names. */
async function atShared(): Promise<"nothing" | "ours" | "other"> {
	try {
		if (!(await lstat(sharedPath())).isFile()) return "other";
		return (await readFile(sharedPath(), "utf8")).startsWith(OURS) ? "ours" : "other";
	} catch (error) {
		return (error as NodeJS.ErrnoException).code === "ENOENT" ? "nothing" : "other";
	}
}

/** The extension for a Pi that starts here: the shared file, so that a launcher adds no second one, else the copy. */
export async function extensionFor(dataDir: string): Promise<string> {
	return (await atShared()) === "ours" ? sharedPath() : await keptExtension(dataDir);
}

/** Lets the shared file name the copy of this Pi Roam. Only the usual Pi Roam of the person does it, not one with `--pi` or `--dir`. */
export async function shareExtension(dataDir: string, stateDir: string, source?: string): Promise<void> {
	if (process.platform === "win32" || dataDir === stateDir || !dataDir.endsWith("/pis/default")) return;
	const path = sharedPath();
	if ((await atShared()) === "other")
		throw new Error(`${path} is not a file of Pi Roam, so it stays. Move it away and restart Pi Roam.`);
	// Beside the file, not in `dataDir`: a Pi whose extension is gone does not start.
	const copy = await keptExtension(dirname(dirname(path)), source);
	const whole = `${path}.${process.pid}`;
	await writeFile(whole, `${OURS}export { default } from "./${relative(dirname(path), copy)}";\n`);
	await rename(whole, path);
}
