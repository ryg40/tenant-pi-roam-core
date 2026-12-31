// The plugin's configuration file, `tenant.architecture.json`: another place for the database.

import { homedir } from "node:os";
import { contribute, type FacetHost, obj, opt, type PiRoamPrincipal, str } from "@earendil-works/pi-roam/v1";
import { type ConfigState, configFile, defineConfigFile, type LayerRead } from "@earendil-works/pi-roam/v1/server";
import { architecturePlugin } from "./plugin.ts";

const REPORTER = architecturePlugin.id("config");

/** An absolute path, or one below the home folder, without a part `.` or `..`. */
const PATH = "^(?:~|(?=/))(?:/(?!\\.{1,2}(?:/|$))[^/\\x00-\\x1f]+)+$";

type Written = { readonly database?: string | undefined };

/** The plugin's configuration file. */
export const ArchitectureFile = defineConfigFile({
	name: "tenant.architecture.json",
	format: "jsonc",
	schema: obj({ database: opt(str({ min: 1, max: 1024, pattern: PATH })) }),
	display: { "/database": "value" },
	reporters: [REPORTER],
});

/** Reports each generation of the file, also while no page is open. */
export function keepConfig(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, REPORTER, (own) => {
		const file = configFile(own, ArchitectureFile);
		own.on(own.follow(file.attach), ({ value: state }) => {
			file.report({ generation: state.generation, reporter: REPORTER, entries: [] });
		});
	});
}

/**
 * The path that the file names, the administrator's before the Pi's; `undefined` without one. `"unreadable"` while a
 * file cannot be read: no other database is opened in place of the one that it may name.
 */
export function databaseIn({ layers }: ConfigState<Written, Written>): string | "unreadable" | undefined {
	for (const layer of [layers.admin, layers.pi]) {
		const written = writtenIn(layer);
		if (written === "unreadable") return written;
		if (written?.database !== undefined) return written.database.replace(/^~/, () => homedir());
	}
	return undefined;
}

function writtenIn(layer: LayerRead<Written>): Written | "unreadable" | undefined {
	if (layer.kind === "absent") return undefined;
	return layer.kind === "read" ? layer.value : (layer.held?.value ?? "unreadable");
}
