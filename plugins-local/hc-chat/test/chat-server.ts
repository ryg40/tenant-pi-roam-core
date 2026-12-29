// A real test server with this plugin: `testPlugin` has no sign-ins, and the address for a new picture needs them.

import { copyFile, cp } from "node:fs/promises";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { testServer } from "@earendil-works/pi-roam/v1/testing";

/** The engine's folder in the copy of the plugin that `chatServer` makes in `folder`. */
export const engineIn = (folder: string) => join(folder, "plugin/engine");

/** Puts a copy of the plugin in `folder` and gives its path. */
export async function pluginCopy(folder: string): Promise<string> {
	const root = fileURLToPath(new URL("../", import.meta.url));
	const plugin = join(folder, "plugin");
	// Without `node_modules`: the Pi Roam in there holds plugins, and no plugin may lie inside another.
	await cp(root, plugin, { recursive: true, filter: (path) => basename(path) !== "node_modules" });
	return plugin;
}

/**
 * Starts it, with a copy of the plugin in `folder`, and with the program `engine` in place of the plugin's own when it is
 * given. The caller closes it and removes the folder.
 */
export async function chatServer(folder: string, engine?: URL) {
	const plugin = await pluginCopy(folder);
	if (engine !== undefined) await copyFile(engine, join(engineIn(folder), "main.mjs"));
	return await testServer({ plugins: [plugin] }, context);
}
