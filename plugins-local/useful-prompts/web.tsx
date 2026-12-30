// The page side, which is all of this plugin: the page of the prompts, the owner's link to it in the title bar, the block
// for the rail of the window, and the commands.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, Components, command, componentOf, pageHold, SearchIcon } from "@earendil-works/pi-roam/v1/web";
import { COMMANDS } from "./commands.ts";
import { PromptsApp } from "./hold.ts";
import { messages } from "./messages.ts";
import { PromptsLink } from "./prompts-link.tsx";
import { PromptsView } from "./prompts-view.tsx";
import { RailPanel } from "./rail-contract.ts";
import { RailPanelView } from "./rail-panel.tsx";

export default defineFacet((_host, self) => {
	// Not listed: a listed app shows for everyone, and this one is for owners. They get the link in the title bar.
	appView(self, {
		id: PromptsApp,
		title: messages.message("title"),
		icon: SearchIcon,
		component: PromptsView,
		listed: false,
	});
	self.contribute(Components, [componentOf(RailPanel, RailPanelView)]);
	for (const one of COMMANDS) command(self, one);
	pageHold(self, PromptsLink);
	self.contribute(Translations, messages.translations);
});
