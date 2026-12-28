// The page side: loads the token and chrome stylesheets, keeps the person's colour preferences applied on `<html>`, and
// puts the Light colours and Dark colours choices under Appearance beside Theme.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { pageHold } from "@earendil-works/pi-roam/v1/web";
import { preferenceView } from "@earendil-works/pi-roam/v1/web/preferences";
import { ColoursHold, DarkColoursPicker, LightColoursPicker } from "./colours.tsx";
import { messages } from "./messages.ts";
import { DarkColours, LightColours } from "./preferences.ts";
import "./tokens.css";
import "./chrome.css";
import "./pages.css";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	pageHold(self, ColoursHold);
	preferenceView(self, {
		preference: LightColours,
		title: messages.message("lightColours"),
		group: messages.message("appearance"),
		component: LightColoursPicker,
	});
	preferenceView(self, {
		preference: DarkColours,
		title: messages.message("darkColours"),
		group: messages.message("appearance"),
		component: DarkColoursPicker,
	});
});
