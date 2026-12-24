// The plugin's configuration file, `tenant.hc-start.json`: the programs that the page offers.

import {
	arr,
	contribute,
	type FacetHost,
	obj,
	opt,
	type PiRoamPrincipal,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { type ConfigState, configFile, defineConfigFile } from "@earendil-works/pi-roam/v1/server";
import { DEFAULT_PROGRAMS, Options } from "./harnesses.ts";
import { hcStartPlugin } from "./plugin.ts";

const REPORTER = hcStartPlugin.id("keeper");

const Setting = obj({
	id: str({ pattern: "^[a-z0-9][a-z0-9._-]{0,63}$" }),
	name: str({ min: 1, max: 64 }),
	/** The program and its first arguments, each an element of its own. */
	run: arr(str({ min: 1, max: 4096 }), { min: 1, max: 64 }),
	/** Whose options for the model and the thinking level it takes; without it, none. */
	options: opt(Options),
	/** The models that the page offers, in place of the ones that the plugin finds. */
	models: opt(arr(str({ pattern: "^[^-\\s\\p{Cc}][^\\s\\p{Cc}]{0,199}$" }), { max: 200 })),
});

/** A program that the page can offer. */
export type ProgramSetting = Static<typeof Setting>;

const Settings = obj({ programs: opt(arr(Setting, { max: 64 })) });

type Setting = Static<typeof Settings>;

/** The plugin's configuration file. */
export const StartFile = defineConfigFile({
	name: "tenant.hc-start.json",
	format: "jsonc",
	schema: Settings,
	display: {},
	reporters: [REPORTER],
});

/** Reports each generation of the file, also while no page is open. */
export function keepConfig(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, REPORTER, (own) => {
		const file = configFile(own, StartFile);
		own.on(own.follow(file.attach), ({ value: state }) => {
			file.report({ generation: state.generation, reporter: REPORTER, entries: [] });
		});
	});
}

/** The programs of the strongest layer, the administrator's before the Pi's; none while its file cannot be read. */
export function programsOf({ layers }: ConfigState<Setting, Setting>): readonly ProgramSetting[] {
	for (const layer of [layers.admin, layers.pi]) {
		if (layer.kind === "absent") continue;
		const value = layer.kind === "read" ? layer.value : layer.held?.value;
		if (value === undefined) return [];
		if (value.programs !== undefined) return value.programs;
	}
	return DEFAULT_PROGRAMS;
}
