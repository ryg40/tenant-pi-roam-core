// One stored page beside the coordinator, as `tenant.hc-window` shows it. That plugin has a copy of this contract
// (`stored-page.ts`), because a plugin cannot import from another one: change both together.

import { plugin } from "@earendil-works/pi-roam/v1/web";
import { artifactsPlugin } from "./plugin.ts";

/** The stored page `slug` as a small browser window: a line with its title and buttons, and below it the page. */
export const SplitPage = plugin(artifactsPlugin.name).component<{
	readonly slug: string;
	/** The person wants the list of the stored pages in its place. */
	readonly onBack: () => void;
	readonly onClose: () => void;
}>("split-page");
