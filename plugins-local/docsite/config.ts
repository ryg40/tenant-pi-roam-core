// The plugin's configuration file, `tenant.docsite.json`: the folders that hold the repositories, and the
// repository for operations.

import { homedir } from "node:os";
import { arr, obj, opt, str } from "@earendil-works/pi-roam/v1";
import { type ConfigState, defineConfigFile } from "@earendil-works/pi-roam/v1/server";

/**
 * `{ "folders": ["~/git", "/path/to/more"], "operations": "ops-docs" }`: the folders whose direct subfolders are the
 * repositories, and the name of the one with the documents of operations, as the page lists it.
 */
export const DocsiteFile = defineConfigFile({
	name: "tenant.docsite.json",
	format: "json",
	schema: obj({
		folders: opt(arr(str({ pattern: "^~?/" }), { max: 20 })),
		operations: opt(str({ min: 1, max: 4096 })),
	}),
	display: { "/folders": "value", "/operations": "value" },
	reporters: [],
});

type Written = { readonly folders?: readonly string[]; readonly operations?: string };

/** What the file says, with whole folders. `operations`: the name of a repository, which may not be there. */
export type Settings = { readonly folders: readonly string[]; readonly operations: string | undefined };

/** Where the repositories are without a setting. */
const DEFAULT: readonly string[] = ["~/git"];

/** The settings of the file, for each one the device policy's before the Pi's. */
export function settingsOf({ layers }: ConfigState<Written, Written>): Settings {
	const written = [layers.admin, layers.pi].flatMap((layer) => {
		const value = layer.kind === "read" ? layer.value : layer.kind === "unreadable" ? layer.held?.value : undefined;
		return value === undefined ? [] : [value];
	});
	const folders = written.find((value) => value.folders !== undefined)?.folders ?? DEFAULT;
	return {
		folders: folders.map((folder) => folder.replace(/^~/, () => homedir())),
		operations: written.find((value) => value.operations !== undefined)?.operations,
	};
}

/** `path` as a person reads it, with `~` for the home folder. */
export function withTilde(path: string): string {
	const home = homedir();
	return path === home || path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path;
}
