// What the bar knows of the page under it.

import { plugin } from "@earendil-works/pi-roam/v1/web";

/** Whether the right rail of `tenant.hc-window` lists all pages now, also while it is folded. */
export const PagesInRail = plugin("tenant.hc-window").pageSlot<boolean>("pages-in-rail", { initial: false });
