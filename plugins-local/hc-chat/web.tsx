// The page side: the page "Commandr", the owner's link to it in the title bar, and the ways of other plugins to a box and to a
// coordinator.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, Components, command, componentOf, ForumIcon, pageHold } from "@earendil-works/pi-roam/v1/web";
import { ToBox } from "./box-contract.ts";
import { ChatLink } from "./chat-link.tsx";
import { ChatView } from "./chat-view.tsx";
import { Send } from "./composer.tsx";
import { ToCoordinator } from "./coordinator-contract.ts";
import { messages } from "./messages.ts";
import { ProjectChat, ProjectChatView } from "./project-chat.tsx";
import { ChatApp, chatRoute } from "./route.ts";
import { ToBoxView } from "./to-box.tsx";
import { CoordinatorSends, ToCoordinatorView } from "./to-coordinator.tsx";

export default defineFacet((_host, self) => {
	// Not listed: a listed app shows for everyone, and this one is for owners. They get the link in the title bar.
	appView(self, {
		id: ChatApp,
		title: messages.message("title"),
		icon: ForumIcon,
		component: ChatView,
		route: chatRoute,
		listed: false,
	});
	self.contribute(Components, [
		componentOf(ToBox, ToBoxView),
		componentOf(ToCoordinator, ToCoordinatorView),
		componentOf(ProjectChat, ProjectChatView),
	]);
	command(self, Send);
	pageHold(self, ChatLink);
	pageHold(self, CoordinatorSends);
	self.contribute(Translations, messages.translations);
});
