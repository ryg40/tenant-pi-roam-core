// The plugin's configuration file, `tenant.worktrees.json`: the folder in which new worktrees get their folders.

import { homedir } from "node:os";
import { contribute, type FacetHost, obj, opt, type PiRoamPrincipal, str } from "@earendil-works/pi-roam/v1";
import { type ConfigState, configFile, defineConfigFile, type LayerRead } from "@earendil-works/pi-roam/v1/server";
import { worktreesPlugin } from "./plugin.ts";

const REPORTER = worktreesPlugin.id("keeper");

/** An absolute path, or one below the home folder, without a part `.` or `..`. */
const DIRECTORY = "^(?:~|(?=/))(?:/(?!\\.{1,2}(?:/|$))[^/\\x00-\\x1f]+)*/?$";

const Settings = obj({ directory: opt(str({ min: 1, max: 1024, pattern: DIRECTORY })) });

type Written = { readonly directory?: string | undefined };

/** Herdr's own default (`worktrees.directory` of its settings). */
const DEFAULT = "~/.herdr/worktrees";

/** The plugin's configuration file. */
export const WorktreesFile = defineConfigFile({
	name: "tenant.worktrees.json",
	format: "jsonc",
	schema: Settings,
	display: { "/directory": "value" },
	reporters: [REPORTER],
});

/** Reports each generation of the file, also while no page is open. */
export function keepConfig(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, REPORTER, (own) => {
		const file = configFile(own, WorktreesFile);
		own.on(own.follow(file.attach), ({ value: state }) => {
			file.report({ generation: state.generation, reporter: REPORTER, entries: [] });
		});
	});
}

/**
 * The directory, whole: the administrator's before the Pi's, else Herdr's default; `undefined` while a file that sets it
 * cannot be read, so that no worktree goes to another place than the one that the owner wrote.
 */
export function directoryOf({ layers }: ConfigState<Written, Written>): string | undefined {
	for (const layer of [layers.admin, layers.pi]) {
		const written = writtenIn(layer);
		if (written === "unreadable") return undefined;
		if (written?.directory !== undefined) return whole(written.directory);
	}
	return whole(DEFAULT);
}

function writtenIn(layer: LayerRead<Written>): Written | "unreadable" | undefined {
	if (layer.kind === "absent") return undefined;
	return layer.kind === "read" ? layer.value : (layer.held?.value ?? "unreadable");
}

function whole(directory: string): string {
	return directory.replace(/^~/, () => homedir()).replace(/(?<=.)\/+$/, "");
}
