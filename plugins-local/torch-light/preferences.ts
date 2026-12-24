// Personal preference owned by Torch Light: whether light mode uses Torch or Pi's own colours.

import { oneOf } from "@earendil-works/pi-roam/v1";
import { torchLightPlugin } from "./plugin.ts";

/** The person's light-mode colour choice: Torch (default while this plugin is on) or Pi's own. */
export const LightColours = torchLightPlugin.preference<"torch" | "pi">("light-colours", {
	version: 1,
	schema: oneOf("torch", "pi"),
	default: "torch",
});
