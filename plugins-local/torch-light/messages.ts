// Texts of Torch Light: the preference's group (matching pi.chrome's Appearance), titles and choices.

import { torchLightPlugin } from "./plugin.ts";

/** The plugin's messages, by key. */
export const messages = torchLightPlugin.messages({
	en: {
		appearance: "Appearance",
		lightColours: "Light colours",
		darkColours: "Dark colours",
		torch: "Torch",
		pi: "Pi's own",
	},
});
