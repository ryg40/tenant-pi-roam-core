// Personal preferences owned by Torch Light: whether light mode, and whether dark mode, uses Torch or Pi's own colours.

import { oneOf } from "@earendil-works/pi-roam/v1";
import { torchLightPlugin } from "./plugin.ts";

/** A colour choice for one scheme: Torch or Pi's own. */
export type ColoursValue = "torch" | "pi";

/** The person's light-mode colour choice: Torch (default while this plugin is on) or Pi's own. */
export const LightColours = torchLightPlugin.preference<ColoursValue>("light-colours", {
	version: 1,
	schema: oneOf("torch", "pi"),
	default: "torch",
});

/** The person's dark-mode colour choice: Torch (default while this plugin is on) or Pi's own. */
export const DarkColours = torchLightPlugin.preference<ColoursValue>("dark-colours", {
	version: 1,
	schema: oneOf("torch", "pi"),
	default: "torch",
});
