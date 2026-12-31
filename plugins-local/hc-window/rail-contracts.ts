// The components of other plugins in the rail, by their names. Each contract is that of the plugin that exports it, written
// down again: a plugin cannot import from another one. The last one is a place of this plugin that another one can fill.

import { plugin } from "@earendil-works/pi-roam/v1/web";
import { hcWindowPlugin } from "./plugin.ts";

/** A space by its id in `own.ts`: with its machine before it for another machine (`laptop/s1`). */
export type OfSpace = { readonly space: string };

/** The role models of a space. */
export const RolesPanel = plugin("tenant.hc-roles").component<OfSpace>("rail-panel");

/**
 * The start of a space. Its two elements have the marks `data-hc-roles-rail="buttons"` ("Set" and "Start") and `"line"`
 * (the preview).
 */
export const RolesStart = plugin("tenant.hc-roles").component<OfSpace>("rail-start");

/** The tokens of the coordinator of a space. */
export const RolesTokens = plugin("tenant.hc-roles").component<OfSpace>("rail-tokens");

/** What is left of each account. */
export const QuotaPanel = plugin("tenant.quota").component<object>("rail-panel");

/** The page of these accounts: while it has no entry, there is no panel either. */
export const QuotaApp = plugin("tenant.quota").app("quota");

/** The machines. */
export const HostsPanel = plugin("tenant.hc-machines").component<object>("rail-panel");

/** The agents of all spaces. */
export const AgentsPanel = plugin("tenant.hc-agents").component<{
	/** The person chose the terminal at this address of hc. */
	readonly onUse: (address: string) => void;
}>("rail-panel");

/** The place for a block with texts to copy. This plugin has none: without a plugin that gives one, the place is not there. */
export const PromptsPanel = plugin(hcWindowPlugin.name).component<object>("rail-prompts");
