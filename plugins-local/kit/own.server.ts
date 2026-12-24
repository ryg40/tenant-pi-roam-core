// The plugin's config file, `tenant.kit.json`: where tenant-pi is installed on this machine, and which of its folders
// hold skills.

import { arr, obj, opt, str } from "@earendil-works/pi-roam/v1";
import { type ConfigState, defineConfigFile } from "@earendil-works/pi-roam/v1/server";

/** `{ "source": "/path/to/tenant-pi", "skills": ["packages/tenantext/skills"] }` */
export const KitFile = defineConfigFile({
	name: "tenant.kit.json",
	format: "json",
	schema: obj({ source: opt(str({ pattern: "^/" })), skills: opt(arr(str({ min: 1 }), { max: 50 })) }),
	display: { "/source": "value", "/skills": "value" },
	reporters: [],
});

type Settings = { readonly source?: string; readonly skills?: readonly string[] };

/** The folders of skills when the file names none, below `source`. */
const SKILL_FOLDERS = ["packages/tenantext/skills"];

/** What the file sets, the device policy's before the Pi's; `source` is `undefined` while neither names one. */
export function settingsOf({ layers }: ConfigState<Settings, Settings>): {
	readonly source: string | undefined;
	readonly skills: readonly string[];
} {
	const [admin, pi] = [layers.admin, layers.pi].map((layer) =>
		layer.kind === "read" ? layer.value : layer.kind === "unreadable" ? layer.held?.value : undefined,
	);
	return { source: admin?.source ?? pi?.source, skills: admin?.skills ?? pi?.skills ?? SKILL_FOLDERS };
}
