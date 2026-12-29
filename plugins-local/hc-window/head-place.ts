// The place for a page's own button in the head of its panel, beside "Open on its own". The page of another plugin draws
// into it, by its own copy of this contract (`pop-out.tsx` of the plugins with a page of servr): change them together.

import { namedContext } from "@earendil-works/pi-roam/v1/web";

/** `undefined`: the page is in no panel. `null`: the head is not there yet. */
export const HeadPlace = namedContext<HTMLElement | null | undefined>("tenant.hc-window.head-place", undefined);
