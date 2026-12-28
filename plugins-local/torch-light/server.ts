// The server side: declares the personal preferences `LightColours` and `DarkColours` and contributes the first-paint head script.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { PageHeadScripts } from "@earendil-works/pi-roam/v1/server";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { TORCH_HEAD_SCRIPT } from "./head-script.ts";
import { DarkColours, LightColours } from "./preferences.ts";

export default defineFacet((_host, self) => {
	self.contribute(Preferences, [LightColours, DarkColours]);
	self.contribute(PageHeadScripts, { source: TORCH_HEAD_SCRIPT, when: "always" });
});
