// The components of other plugins in the rail, by their names. Each contract is that of the plugin that exports it, written
// down again: a plugin cannot import from another one.

import { plugin } from "@earendil-works/pi-roam/v1/web";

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

/** The machines. */
export const HostsPanel = plugin("tenant.hc-machines").component<object>("rail-panel");

/** The agents of all spaces. */
export const AgentsPanel = plugin("tenant.hc-agents").component<{
	/** The person chose the terminal at this address of hc. */
	readonly onUse: (address: string) => void;
}>("rail-panel");
