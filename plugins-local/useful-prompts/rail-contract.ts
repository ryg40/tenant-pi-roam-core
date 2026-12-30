// The place of the block in the rail. The declaration is that of `tenant.hc-window`, written down again: a plugin cannot
// import from another one.

import { plugin } from "@earendil-works/pi-roam/v1/web";

/** The place "Prompts" in the left rail of the window. */
export const RailPanel = plugin("tenant.hc-window").component<object>("rail-prompts");
