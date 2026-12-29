// The plugin's configuration file, `tenant.docsite.json`: the folders that hold the repositories.

import { homedir } from "node:os";
import { arr, obj, opt, str } from "@earendil-works/pi-roam/v1";
import { type ConfigState, defineConfigFile } from "@earendil-works/pi-roam/v1/server";

/** `{ "folders": ["~/git", "/path/to/more"] }`: the folders whose direct subfolders are the repositories. */
export const DocsiteFile = defineConfigFile({
	name: "tenant.docsite.json",
	format: "json",
	schema: obj({ folders: opt(arr(str({ pattern: "^~?/" }), { max: 20 })) }),
	display: { "/folders": "value" },
	reporters: [],
});

type Settings = { readonly folders?: readonly string[] };

/** Where the repositories are without a setting. */
const DEFAULT: readonly string[] = ["~/git"];

/** The folders that the file names, the device policy's before the Pi's. */
export function foldersOf({ layers }: ConfigState<Settings, Settings>): readonly string[] {
	const [named = DEFAULT] = [layers.admin, layers.pi].flatMap((layer) => {
		const value = layer.kind === "read" ? layer.value : layer.kind === "unreadable" ? layer.held?.value : undefined;
		return value?.folders === undefined ? [] : [value.folders];
	});
	return named.map((folder) => folder.replace(/^~/, () => homedir()));
}

/** `path` as a person reads it, with `~` for the home folder. */
export function withTilde(path: string): string {
	const home = homedir();
	return path === home || path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path;
}
