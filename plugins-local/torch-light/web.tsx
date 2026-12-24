// The page side: loads Torch Light's token and chrome stylesheets, keeps the person's Light colours preference applied
// on `<html>`, and puts the Light colours choice under Appearance beside Theme.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { pageHold } from "@earendil-works/pi-roam/v1/web";
import { preferenceView } from "@earendil-works/pi-roam/v1/web/preferences";
import { LightColoursHold, LightColoursPicker } from "./light-colours.tsx";
import { messages } from "./messages.ts";
import { LightColours } from "./preferences.ts";
import "./tokens.css";
import "./chrome.css";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	pageHold(self, LightColoursHold);
	preferenceView(self, {
		preference: LightColours,
		title: messages.message("lightColours"),
		group: messages.message("appearance"),
		component: LightColoursPicker,
	});
});
