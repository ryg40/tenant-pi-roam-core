// The page side: the terminal page, and the owner's link to it in the title bar.

import { contribute, defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, pageHold, TerminalIcon } from "@earendil-works/pi-roam/v1/web";
import { TerminalApp, terminalRoute } from "./hold.ts";
import { followUse } from "./last-use.ts";
import { messages } from "./messages.ts";
import { hcTerminalPlugin } from "./plugin.ts";
import { TerminalPage } from "./terminal-page.tsx";
import { TerminalsLink } from "./terminals-link.tsx";

export default defineFacet((host, self) => {
	contribute(host, hcTerminalPlugin.id("last-use"), (part) => {
		part.open(
			async () => followUse(),
			(end) => end(),
		);
	});
	// Not listed: a listed app shows for everyone, and this one is for owners. They get the link in the title bar.
	appView(self, {
		id: TerminalApp,
		title: messages.message("title"),
		icon: TerminalIcon,
		component: TerminalPage,
		route: terminalRoute,
		listed: false,
	});
	pageHold(self, TerminalsLink);
	self.contribute(Translations, messages.translations);
});
