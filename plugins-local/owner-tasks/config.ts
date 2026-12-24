// The plugin's configuration file, `tenant.owner-tasks.json`: where the producers of owner tasks listen.

import { arr, obj, opt, type Static, str } from "@earendil-works/pi-roam/v1";
import { type ConfigState, defineConfigFile } from "@earendil-works/pi-roam/v1/server";

/** A producer: its WebSocket on loopback, and the name that hc has for its machine (none: the Pi's own machine). */
const Producer = obj({
	url: str({ pattern: "^ws://(?:127\\.0\\.0\\.1|localhost|\\[::1\\]):\\d{1,5}/[\\w/-]*$" }),
	machine: opt(str({ pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$" })),
});

/** A producer of owner tasks. */
export type Producer = Static<typeof Producer>;

const Settings = obj({ producers: opt(arr(Producer)) });

type Settings = Static<typeof Settings>;

/** `{ "producers": [{ "url": "ws://127.0.0.1:18766/a2ui", "machine": "laptop" }] }`. */
export const OwnerTasksFile = defineConfigFile({
	name: "tenant.owner-tasks.json",
	format: "jsonc",
	schema: Settings,
	display: { "/producers": "value" },
	reporters: [],
});

/** The place where the producer of tenant-pi listens when nothing else is set (`DEFAULT_PRODUCER_PORT` there). */
const USUAL: readonly Producer[] = [{ url: "ws://127.0.0.1:18766/a2ui" }];

/** The producers of the strongest layer that names some; `undefined`: the file cannot be read. */
export function producersOf({ layers }: ConfigState<Settings, Settings>): readonly Producer[] | undefined {
	for (const layer of [layers.admin, layers.pi]) {
		if (layer.kind === "absent") continue;
		const value = layer.kind === "read" ? layer.value : layer.held?.value;
		if (value === undefined) return undefined;
		if (value.producers !== undefined) return fits(value.producers) ? value.producers : undefined;
	}
	return USUAL;
}

/** Whether each address has a real port, and each machine one producer: what the schema cannot say. */
function fits(producers: readonly Producer[]): boolean {
	const machines = new Set(producers.map(({ machine = "" }) => machine));
	return machines.size === producers.length && producers.every(({ url }) => URL.canParse(url));
}
