// The copy of the extension of Pi (`extension/`) that a started Pi loads. A Pi reads the files again for each new session,
// and an update of this plugin can take its own folder away, so the copy is in the data folder and stays.

import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { pluginFile } from "@earendil-works/chord/plugins";
import { hcStartPlugin } from "./plugin.ts";

/**
 * The path of the extension in a copy below `dataDir`, made when it is not there. Its folder is named by the content: a
 * Pi that runs keeps the version that it started with.
 */
export async function keptExtension(dataDir: string): Promise<string> {
	const source = pluginFile("extension");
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
