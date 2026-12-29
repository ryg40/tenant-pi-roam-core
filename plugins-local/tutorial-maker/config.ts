// The plugin's configuration file, `tenant.tutorial-maker.json`: the one folder with the projects.

import { homedir } from "node:os";
import { obj, opt, str } from "@earendil-works/pi-roam/v1";
import { type ConfigState, defineConfigFile } from "@earendil-works/pi-roam/v1/server";

/** Where the projects are without a file. */
const DEFAULT = "~/tutorials/videos";

/** `{ "folder": "/path/to/videos" }`, or a folder below the home folder, `~/videos`. */
export const MakerFile = defineConfigFile({
	name: "tenant.tutorial-maker.json",
	format: "json",
	schema: obj({ folder: opt(str({ pattern: "^~?/" })) }),
	display: { "/folder": "value" },
	reporters: [],
});

type Settings = { readonly folder?: string };

/** The folder that the file names, the device policy's before the Pi's, else the default. */
export function folderOf({ layers }: ConfigState<Settings, Settings>): string {
	const named = [layers.admin, layers.pi].map((layer) =>
		layer.kind === "read" ? layer.value.folder : layer.kind === "unreadable" ? layer.held?.value.folder : undefined,
	);
	return (named.find((folder) => folder !== undefined) ?? DEFAULT).replace(/^~/, () => homedir());
}
