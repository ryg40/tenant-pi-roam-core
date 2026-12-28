// The person's colour choices as this browser last saw them: kept in the origin's `localStorage`, so a page starting
// before its connection answers draws the person's choice at once, with no flash of the other theme of that scheme.
// A hint only: the person's preference replaces it as soon as its hold answers.

import { torchLightPlugin } from "./plugin.ts";
import { type ColoursValue, DarkColours, LightColours } from "./preferences.ts";

/** A color scheme of the page; each has a colour choice of its own. */
export type Scheme = "light" | "dark";

/** Where each choice is kept; `localStorage` is the origin's, every plugin's, so the keys are the plugin's own names. */
export const REMEMBERED_CHOICES = {
	light: torchLightPlugin.id("remembered-light-colours"),
	dark: torchLightPlugin.id("remembered-dark-colours"),
} as const;

const DEFAULTS = { light: LightColours.default, dark: DarkColours.default } as const;

/** The choice for `scheme` this browser last saw for the person, else its preference's default (`"torch"`). */
export function rememberedChoice(scheme: Scheme): ColoursValue {
	const kept = storage()?.getItem(REMEMBERED_CHOICES[scheme]);
	// The device's storage is a trust boundary: anything may be there.
	return kept === "torch" || kept === "pi" ? kept : DEFAULTS[scheme];
}

/** Keeps `choice` for `scheme` for the next page's start. */
export function rememberChoice(scheme: Scheme, choice: ColoursValue): void {
	try {
		storage()?.setItem(REMEMBERED_CHOICES[scheme], choice);
	} catch {
		// Storage full or refused: the next start draws the default until the preference answers.
	}
}

/** The page's localStorage, or `undefined` where the browser refuses it (a sandboxed frame, a private mode). */
function storage(): Storage | undefined {
	try {
		return localStorage;
	} catch {
		return undefined;
	}
}
