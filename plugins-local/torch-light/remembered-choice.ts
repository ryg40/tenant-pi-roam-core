// The person's light-colours choice as this browser last saw it: kept in the origin's `localStorage`, so a page
// starting before its connection answers draws the person's choice at once, with no flash of the other light theme.
// A hint only: the person's preference replaces it as soon as its hold answers.

import { torchLightPlugin } from "./plugin.ts";
import { LightColours } from "./preferences.ts";

/** The person's light-colours choice: the values `LightColours` takes. */
export type LightColoursValue = "torch" | "pi";

/** Where the choice is kept; `localStorage` is the origin's, every plugin's, so the key is the plugin's own name. */
export const REMEMBERED_CHOICE = torchLightPlugin.id("remembered-light-colours");

/** The choice this browser last saw for the person, else `LightColours`'s default (`"torch"`). */
export function rememberedChoice(): LightColoursValue {
	const kept = storage()?.getItem(REMEMBERED_CHOICE);
	// The device's storage is a trust boundary: anything may be there.
	return kept === "torch" || kept === "pi" ? kept : LightColours.default;
}

/** Keeps `choice` for the next page's start. */
export function rememberChoice(choice: LightColoursValue): void {
	try {
		storage()?.setItem(REMEMBERED_CHOICE, choice);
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
