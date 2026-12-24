// The plugin's config file, `tenant.servr.json`: where servr's package is on the computer that holds its data.

import { obj, opt, str } from "@earendil-works/pi-roam/v1";
import { type ConfigState, defineConfigFile } from "@earendil-works/pi-roam/v1/server";

/** `{ "servr": "/path/to/packages/servr" }`; without it, the package is found by the program `servr` there. */
export const ServrFile = defineConfigFile({
	name: "tenant.servr.json",
	format: "json",
	schema: obj({ servr: opt(str({ pattern: "^/" })) }),
	display: { "/servr": "value" },
	reporters: [],
});

type Settings = { readonly servr?: string };

/** The folder that the file sets, the device policy's before the Pi's; `undefined`: none. */
export function folderOf({ layers }: ConfigState<Settings, Settings>): string | undefined {
	for (const layer of [layers.admin, layers.pi]) {
		const value = layer.kind === "read" ? layer.value : layer.kind === "unreadable" ? layer.held?.value : undefined;
		if (value?.servr !== undefined) return value.servr;
	}
	return undefined;
}
