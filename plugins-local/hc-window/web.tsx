// The page side: the window, the team, their commands, and the owner's link to it in the title bar.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, command, GroupIcon, pageHold, ViewColumn2Icon } from "@earendil-works/pi-roam/v1/web";
import {
	FoldPage,
	GoToSpace,
	GoToTab,
	NextAgent,
	NextNeedsYou,
	OpenActions,
	PreviousAgent,
	StepTab,
	SwitchChat,
	SwitchPage,
	TERMINAL_COMMANDS,
	ToggleRail,
	TypeFirstKey,
} from "./commands.ts";
import { TeamApp, teamRoute, WindowApp, windowRoute } from "./hold.ts";
import { messages } from "./messages.ts";
import { WindowLink } from "./window-link.tsx";
import { TeamView, WindowView } from "./window-view.tsx";

export default defineFacet((_host, self) => {
	// Not listed: a listed app shows for everyone, and this one is for owners. They get the link in the title bar.
	appView(self, {
		id: WindowApp,
		title: messages.message("title"),
		icon: ViewColumn2Icon,
		component: WindowView,
		route: windowRoute,
		listed: false,
	});
	appView(self, {
		id: TeamApp,
		title: messages.message("team"),
		icon: GroupIcon,
		component: TeamView,
		route: teamRoute,
		listed: false,
	});
	command(self, NextAgent);
	command(self, PreviousAgent);
	command(self, NextNeedsYou);
	command(self, GoToTab);
	command(self, StepTab);
	command(self, GoToSpace);
	for (const one of TERMINAL_COMMANDS) command(self, one);
	command(self, TypeFirstKey);
	command(self, SwitchChat);
	command(self, SwitchPage);
	command(self, OpenActions);
	command(self, ToggleRail);
	command(self, FoldPage);
	pageHold(self, WindowLink);
	self.contribute(Translations, messages.translations);
});
