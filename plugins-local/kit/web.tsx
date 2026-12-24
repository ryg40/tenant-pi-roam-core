// The page side: the kit's part of Settings, and its texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { SettingsIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { KitKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { KitMake, KitSettings } from "./switches.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	thingPage(self, KitKind, {
		title: messages.message("title"),
		icon: SettingsIcon,
		views: [],
		configuration: true,
		make: { component: KitMake },
		settings: { component: KitSettings, read: ["off"] },
		hiddenLine: messages.message("hidden"),
	});
});
