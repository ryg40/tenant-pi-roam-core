// The plugin's config file, `tenant.artifacts.json`: where the `artifactr` program is on this machine.

import { obj, opt, str } from "@earendil-works/pi-roam/v1";
import { type ConfigState, defineConfigFile } from "@earendil-works/pi-roam/v1/server";

/** `{ "artifactr": "/path/to/artifactr" }`; without it, `artifactr` of `PATH`, then `~/.local/bin/artifactr`. */
export const ArtifactsFile = defineConfigFile({
	name: "tenant.artifacts.json",
	format: "json",
	schema: obj({ artifactr: opt(str({ pattern: "^/" })) }),
	display: { "/artifactr": "value" },
	reporters: [],
});

type Settings = { readonly artifactr?: string };

/** The path that the file sets, the device policy's before the Pi's; `undefined`: none. */
export function programOf({ layers }: ConfigState<Settings, Settings>): string | undefined {
	for (const layer of [layers.admin, layers.pi]) {
		const value = layer.kind === "read" ? layer.value : layer.kind === "unreadable" ? layer.held?.value : undefined;
		if (value?.artifactr !== undefined) return value.artifactr;
	}
	return undefined;
}
