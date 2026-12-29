// The page side: the terminal page, and the owner's link to it in the title bar.

import { contribute, defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, Components, command, componentOf, pageHold, TerminalIcon } from "@earendil-works/pi-roam/v1/web";
import { CopySelectOff, CopySelectOn, CopySwitch, ProgramsCopyOff, ProgramsCopyOn } from "./copy-switch.tsx";
import { Drawer } from "./drawer.ts";
import { DrawerView } from "./drawer-view.tsx";
import { EchoSwitch, ShowTypedOff, ShowTypedOn } from "./echo-switch.tsx";
import { TerminalApp, terminalRoute } from "./hold.ts";
import { followKept } from "./kept.ts";
import { followUse } from "./last-use.ts";
import { messages } from "./messages.ts";
import { hcTerminalPlugin } from "./plugin.ts";
import { followSpare, SpareHold } from "./spare.ts";
import { SpeedSwitch, TurnOff, TurnOn } from "./speed-switch.tsx";
import { TerminalPage } from "./terminal-page.tsx";
import { TerminalsLink } from "./terminals-link.tsx";

export default defineFacet((host, self) => {
	contribute(host, hcTerminalPlugin.id("last-use"), (part) => {
		part.open(
			async () => followUse(),
			(end) => end(),
		);
	});
	contribute(host, hcTerminalPlugin.id("kept"), (part) => {
		part.open(
			async () => followKept(),
			(end) => end(),
		);
	});
	contribute(host, hcTerminalPlugin.id("spare"), (part) => {
		part.open(
			async () => followSpare(),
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
	self.contribute(Components, [componentOf(Drawer, DrawerView)]);
	pageHold(self, TerminalsLink);
	pageHold(self, SpareHold);
	pageHold(self, SpeedSwitch);
	pageHold(self, CopySwitch);
	pageHold(self, EchoSwitch);
	command(self, TurnOn);
	command(self, TurnOff);
	command(self, CopySelectOn);
	command(self, CopySelectOff);
	command(self, ProgramsCopyOn);
	command(self, ProgramsCopyOff);
	command(self, ShowTypedOn);
	command(self, ShowTypedOff);
	self.contribute(Translations, messages.translations);
});
