// The server side: declares the personal preference `LightColours` and contributes the first-paint head script.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { PageHeadScripts } from "@earendil-works/pi-roam/v1/server";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { TORCH_LIGHT_HEAD_SCRIPT } from "./head-script.ts";
import { LightColours } from "./preferences.ts";

export default defineFacet((_host, self) => {
	self.contribute(Preferences, [LightColours]);
	self.contribute(PageHeadScripts, { source: TORCH_LIGHT_HEAD_SCRIPT, when: "always" });
});
