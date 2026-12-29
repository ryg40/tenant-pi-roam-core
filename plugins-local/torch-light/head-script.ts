// The active Torch theme before the page's first paint: a head script (`PageHeadScripts`, every page) that reads this
// browser's remembered choices (`remembered-choice.ts`), Pi's scheme attribute or remembered Theme, and the device color
// scheme, then sets `data-torch-light` or `data-torch-dark` on `<html>` iff that theme is active right now. That keeps
// Light, Dark, System, and Pi's own accurate on frame 1 with no flash, regardless of head-script order.

import { REMEMBERED_CHOICES } from "./remembered-choice.ts";

/** Root attribute present on `<html>` when the Torch theme of that scheme is active right now; never both. */
export const TORCH_ATTRS = { light: "data-torch-light", dark: "data-torch-dark" } as const;

/** Root attribute present while Light colours is `torch`, in light and dark: a servr page is light in both (`tokens.css`). */
export const TORCH_PAGES_ATTR = "data-torch-pages";

/** Root attribute of a load that starts on a servr page, until the first page is decided (`colours.tsx`, `chrome.css`). */
export const TORCH_START_ATTR = "data-torch-start";

/** The colour of the browser's own bar while a Torch theme is active, in both schemes: the band of `tenant.bar`. */
export const TORCH_BAR_COLOR = "#1a1446";

/** Marks this plugin's `theme-color` tag. It stands before Pi's: the browser takes the first tag that applies. */
export const TORCH_BAR_COLOR_ATTR = "data-torch-bar-color";

/** The pages of servr, by the `app` of their address. */
const SERVR_PAGES = [
	"tenant.artifacts.stored-pages",
	"tenant.servr.walkr",
	"tenant.servr.travelr",
	"tenant.configuratr.agent-setup",
	"tenant.hc-chat.chat",
	"tenant.memory.memory",
	"tenant.docsite.docs",
];

/** Pi chrome's `localStorage` key for the remembered Theme (`apps/roam/plugins/chrome/remembered-theme.ts`). */
const REMEMBERED_THEME = "pi.chrome.remembered-theme";

/**
 * The head script: finds the effective scheme (explicit `data-color-scheme`, else Pi's remembered Theme, else the
 * device's `prefers-color-scheme`), then sets that scheme's attribute on `<html>` iff its remembered choice is not
 * `"pi"`, and removes the other one. It also sets the two attributes for the pages of servr, and the colour of the
 * browser's own bar. Pi's head script may have put a tag for that colour first: a plugin of Pi runs before this one.
 */
export const TORCH_HEAD_SCRIPT = `(() => {
	const root = document.documentElement;
	const attrs = ${JSON.stringify(TORCH_ATTRS)};
	const choices = {};
	let theme;
	try {
		theme = localStorage.getItem(${JSON.stringify(REMEMBERED_THEME)});
		choices.light = localStorage.getItem(${JSON.stringify(REMEMBERED_CHOICES.light)});
		choices.dark = localStorage.getItem(${JSON.stringify(REMEMBERED_CHOICES.dark)});
	} catch {}
	const scheme = root.dataset.colorScheme || theme;
	const dark =
		scheme === "dark" ||
		(scheme !== "light" &&
			typeof window.matchMedia === "function" &&
			window.matchMedia("(prefers-color-scheme: dark)").matches);
	const active = dark ? "dark" : "light";
	root.removeAttribute(attrs[dark ? "light" : "dark"]);
	root.toggleAttribute(attrs[active], choices[active] !== "pi");
	if (choices[active] !== "pi") {
		const color = document.createElement("meta");
		color.name = "theme-color";
		color.content = ${JSON.stringify(TORCH_BAR_COLOR)};
		color.setAttribute(${JSON.stringify(TORCH_BAR_COLOR_ATTR)}, "");
		document.head.prepend(color);
	}
	root.toggleAttribute(${JSON.stringify(TORCH_PAGES_ATTR)}, choices.light !== "pi");
	const app = new URLSearchParams(location.search).get("app");
	root.toggleAttribute(${JSON.stringify(TORCH_START_ATTR)}, ${JSON.stringify(SERVR_PAGES)}.includes(app));
})();`;
