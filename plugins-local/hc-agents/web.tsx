// The page side: the Agents page, the owner's link to it in the title bar, what tells hc which agents were looked at, and
// the sound and the notice for an agent.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, pageHold, SmartToyIcon } from "@earendil-works/pi-roam/v1/web";
import { AgentsLink } from "./agents-link.tsx";
import { AgentsView } from "./agents-view.tsx";
import { AgentsApp } from "./hold.ts";
import { Looks } from "./looks.tsx";
import { messages } from "./messages.ts";
import { Notices } from "./notices.tsx";

export default defineFacet((_host, self) => {
	// Not listed: a listed app shows for everyone, and this one is for owners. They get the link in the title bar.
	appView(self, {
		id: AgentsApp,
		title: messages.message("title"),
		icon: SmartToyIcon,
		component: AgentsView,
		listed: false,
	});
	pageHold(self, AgentsLink);
	pageHold(self, Looks);
	pageHold(self, Notices);
	self.contribute(Translations, messages.translations);
});
