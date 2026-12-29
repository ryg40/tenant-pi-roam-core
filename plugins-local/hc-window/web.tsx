// The page side: the window, the team, their commands, and the owner's ways to it: the title bar and Home.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
	appView,
	Components,
	command,
	componentOf,
	GroupIcon,
	pageHold,
	ViewColumn2Icon,
} from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections, CodingScreen } from "@earendil-works/pi-roam/v1/web/coding";
import { homePart } from "@earendil-works/pi-roam/v1/web/home";
import { CodingChat, Projects } from "./coding-chat.tsx";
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
	for (const one of [NextAgent, PreviousAgent, NextNeedsYou]) command(self, one);
	command(self, GoToTab);
	command(self, StepTab);
	command(self, GoToSpace);
	for (const one of [...TERMINAL_COMMANDS, TypeFirstKey, SwitchChat, SwitchPage, OpenActions, ToggleRail, FoldPage])
		command(self, one);
	pageHold(self, WindowLink);
	self.contribute(Components, [componentOf(CodingScreen, CodingChat)]);
	self.contribute(CodingRailSections, [
		{ slot: "body", part: hcWindowPlugin.id("projects"), order: 5, component: Projects },
	]);
	if (IS_FIRST_PAGE)
		homePart(self, {
			slot: "coding",
			part: hcWindowPlugin.id("coding"),
			title: messages.message("open"),
			component: CodingWay,
		});
	self.contribute(Translations, messages.translations);
});
