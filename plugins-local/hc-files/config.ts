// The plugin's configuration file, `tenant.hc-files.json`: the names of the integration branches.

import { arr, contribute, type FacetHost, obj, opt, type PiRoamPrincipal, str } from "@earendil-works/pi-roam/v1";
import { type ConfigState, configFile, defineConfigFile, type LayerRead } from "@earendil-works/pi-roam/v1/server";
import { hcFilesPlugin } from "./plugin.ts";

const REPORTER = hcFilesPlugin.id("keeper");

const Settings = obj({
	/** Branches that count as the integration branch, before the default branch of `origin`; the first that exists. */
	integrationBranches: opt(arr(str({ min: 1, max: 200, pattern: "^[A-Za-z0-9][A-Za-z0-9._/-]*$" }), { max: 20 })),
});

type Written = { readonly integrationBranches?: string[] | undefined };

/** The plugin's configuration file. */
export const FilesFile = defineConfigFile({
	name: "tenant.hc-files.json",
	format: "jsonc",
	schema: Settings,
	display: { "/integrationBranches": "value" },
	reporters: [REPORTER],
});

/** What counts now. */
export type Setting = { readonly integrationBranches: string[] };

/** Reports each generation of the file, also while no page is open. */
export function keepConfig(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, REPORTER, (own) => {
		const file = configFile(own, FilesFile);
		own.on(own.follow(file.attach), ({ value: state }) => {
			file.report({ generation: state.generation, reporter: REPORTER, entries: [] });
		});
	});
}

/** The settings: each one from the administrator's file, else from the Pi's, else the default. */
export function settingOf({ layers }: ConfigState<Written, Written>): Setting {
	const admin = writtenIn(layers.admin);
	const own = writtenIn(layers.pi);
	return {
		integrationBranches: admin?.integrationBranches ?? own?.integrationBranches ?? [],
	};
}

/** What a layer says; the last good text of one that cannot be read now. */
function writtenIn(layer: LayerRead<Written>): Written | undefined {
	if (layer.kind === "absent") return undefined;
	return layer.kind === "read" ? layer.value : layer.held?.value;
}
