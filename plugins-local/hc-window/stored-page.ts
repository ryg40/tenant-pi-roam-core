// The line and the content of one stored page, which `tenant.artifacts` draws. The contract is that of its `split-page.ts`,
// written down again: a plugin cannot import from another one. Without that plugin there is no component.

import { plugin } from "@earendil-works/pi-roam/v1/web";

/** The stored page `slug` as a small browser window: a line with its title and buttons, and below it the page. */
export const SplitPage = plugin("tenant.artifacts").component<{
	readonly slug: string;
	/** The person wants the list of the stored pages in its place. */
	readonly onBack: () => void;
	readonly onClose: () => void;
}>("split-page");
