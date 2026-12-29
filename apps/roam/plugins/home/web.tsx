// The home plugin's web facet (target §21, "Home"): the home app and the start app, its texts, Home's look for
// other pages (the components of `contract.web.ts`'s tokens), and the other plugins' parts of Home (`HomeParts`).

import { collectedByKey, defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { AppsIcon, appView, Components } from "@earendil-works/pi-roam/v1/web";
import { HomeApp, StartApp } from "./contract.ts";
import { HomeParts } from "./contract.web.ts";
import { HomeAppView } from "./home-app.tsx";
import { HOME_COMPONENTS } from "./home-components.ts";
import { messages } from "./messages.ts";
import { StartAppView } from "./start-app.tsx";

export default defineFacet((host, self) => {
	appView(self, { id: HomeApp, title: messages.message("app"), icon: AppsIcon, component: HomeAppView });
	// Not listed: it leads on at once, so nobody switches to it. Start app in Preferences offers it to owners where a
	// `coding` part has a title.
	appView(self, {
		id: StartApp,
		title: messages.message("app"),
		icon: AppsIcon,
		component: StartAppView,
		listed: false,
	});
	self.contribute(Translations, messages.translations);
	self.contribute(Components, HOME_COMPONENTS);
	host.serve(HomeParts, { compose: (table, { report }) => collectedByKey(table, (part) => part.part, report) });
});
