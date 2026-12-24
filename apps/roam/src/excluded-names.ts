// What a host need not report about a plugin turned off (target §21, "On and off"): with a plugin excluded on purpose
// (off, denied), what other plugins contribute to its registries and what they wait for of its types is expected, not
// a mistake. Chord carries no names of absent plugins, so Pi Roam filters its own reporters (the server's, each
// worker's, the page's) by the names of the plugins the installed discovery excluded.

import type { HostError, PluginName, PluginRow } from "@earendil-works/pi-roam/v1";
import { switchedOff } from "./api/v1/shared/plugin-state.ts";

/**
 * Fork: the Radius plugin, which this build does not load (docs/branches.md, "Radius"). Other plugins still read its
 * registries and types, so its absence is expected on every host.
 */
const LEFT_OUT = "pi.radius" as PluginName;

/**
 * Whether `error` is about a name of a plugin in `excluded`: a registry no plugin serves (`registry_undeclared`), a
 * wait unbound for long (`unbound_long`) whose registry's or type's plugin, the name's part before its last dot (as
 * `plugin(...)` makes names), is excluded; in this fork also an object parked for long (`parked_long`) for the plugin
 * the build leaves out. Excluding `acme` never silences `acme.polls.vote`, and a name a plugin
 * serves outside its own (`pi.session-access`, the sessions plugin's) stays reported: it says what is missing.
 */
export function aboutExcluded(error: HostError, excluded: ReadonlySet<PluginName>): boolean {
	switch (error.kind) {
		case "registry_undeclared":
			return isOut(pluginOf(error.registry), excluded);
		case "unbound_long":
			return isOut(waitedFor(error.waitingFor), excluded);
		// Fork: Backup's Radius target waits for the registry of the left out plugin for as long as the Pi runs. A wait
		// for a plugin turned off is reported, as upstream does.
		case "parked_long":
			return waitedFor(error.waitingFor) === LEFT_OUT;
		default:
			return false;
	}
}

/** The plugin a report's `waitingFor` is of: a type's name, or `registry <name>`. */
function waitedFor(waitingFor: string): PluginName {
	return pluginOf(waitingFor.replace(/^registry /, ""));
}

/** Whether plugin `name` is absent on purpose: in `excluded`, or left out of the build. */
function isOut(name: PluginName, excluded: ReadonlySet<PluginName>): boolean {
	return name === LEFT_OUT || excluded.has(name);
}

/**
 * The names of the chosen plugins of `rows` (the installed discovery's) whose switch excludes them (off, denied),
 * sorted: what the hosts' reporters filter by and what `OffPlugins` tells the pages. A refused folder or a shadowed
 * copy is no plugin turned off.
 */
export function excludedNames(rows: readonly PluginRow[]): PluginName[] {
	const off: PluginName[] = [];
	for (const row of rows)
		if (row.verdict.kind === "chosen" && row.manifest !== null && switchedOff(row.switch))
			off.push(row.manifest.name);
	return off.sort();
}

/** The plugin a name of a registry or type belongs to: its part before the last dot. */
function pluginOf(name: string): PluginName {
	// `plugin(...)` makes every name `<plugin>.<short>`: the part before the last dot is the plugin's.
	return name.slice(0, name.lastIndexOf(".")) as PluginName;
}
