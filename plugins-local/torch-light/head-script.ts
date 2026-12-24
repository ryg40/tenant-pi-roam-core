// The active Torch Light state before the page's first paint: a head script (`PageHeadScripts`, every page) that reads
// this browser's remembered light-colours choice (`remembered-choice.ts`), Pi's scheme attribute or remembered Theme,
// and the device color scheme, then sets `data-torch-light` on `<html>` iff Torch Light is active right now. That keeps
// Light, Dark, System, and Pi's own accurate on frame 1 with no flash, regardless of head-script order.

import { REMEMBERED_CHOICE } from "./remembered-choice.ts";

/** Root attribute present on `<html>` when Torch Light is active right now. */
export const TORCH_LIGHT_ATTR = "data-torch-light";

/** Pi chrome's `localStorage` key for the remembered Theme (`apps/roam/plugins/chrome/remembered-theme.ts`). */
const REMEMBERED_THEME = "pi.chrome.remembered-theme";

/**
 * The head script: sets `data-torch-light` on `<html>` iff the remembered light-colours choice is not `"pi"` and the
 * effective scheme (explicit `data-color-scheme`, else Pi's remembered Theme, else the device's `prefers-color-scheme`)
 * is light.
 */
export const TORCH_LIGHT_HEAD_SCRIPT = `(() => {
	const root = document.documentElement;
	let choice;
	let theme;
	try {
		choice = localStorage.getItem(${JSON.stringify(REMEMBERED_CHOICE)});
		theme = localStorage.getItem(${JSON.stringify(REMEMBERED_THEME)});
	} catch {}
	if (choice === "pi") {
		root.removeAttribute(${JSON.stringify(TORCH_LIGHT_ATTR)});
		return;
	}
	const scheme = root.dataset.colorScheme || theme;
	const dark =
		scheme === "dark" ||
		(scheme !== "light" &&
			typeof window.matchMedia === "function" &&
			window.matchMedia("(prefers-color-scheme: dark)").matches);
	if (dark) root.removeAttribute(${JSON.stringify(TORCH_LIGHT_ATTR)});
	else root.setAttribute(${JSON.stringify(TORCH_LIGHT_ATTR)}, "");
})();`;
