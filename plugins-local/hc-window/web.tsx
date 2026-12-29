// The page side: the window, the team, their commands, and the owner's ways to it: the title bar and Home.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, command, GroupIcon, pageHold, ViewColumn2Icon } from "@earendil-works/pi-roam/v1/web";
import { homePart } from "@earendil-works/pi-roam/v1/web/home";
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
import { IS_FIRST_PAGE } from "./first-look.ts";
import { TeamApp, teamRoute, WindowApp, windowRoute } from "./hold.ts";
import { messages } from "./messages.ts";
import { hcWindowPlugin } from "./plugin.ts";
import { CodingWay, WindowLink } from "./window-link.tsx";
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
	// An older Pi Roam reads only the slot "tile" of its Home: there Coding goes on to open the coding app.
	homePart(self, {
		slot: "coding",
		part: hcWindowPlugin.id("coding"),
		...(IS_FIRST_PAGE ? { title: messages.message("open") } : {}),
		component: CodingWay,
	});
	self.contribute(Translations, messages.translations);
});
