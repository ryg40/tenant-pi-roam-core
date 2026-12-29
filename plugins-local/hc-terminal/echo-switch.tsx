// The owner's switch for showing typed characters at once on slow links, a command in the command menu. It is on by
// default in this browser and stays over a reload.

import { bool } from "@earendil-works/pi-roam/v1";
import { type Command, plugin, TerminalIcon, useCommand, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useOwner } from "./hold.ts";
import { messages } from "./messages.ts";
import { hcTerminalPlugin } from "./plugin.ts";

/** Whether typed characters show at once in the local overlay on slow links in this browser. */
export const ShowTypedAtOnce = plugin(hcTerminalPlugin.name).pageSlot<boolean>("show-typed-at-once", {
	initial: true,
	stored: { version: 1, schema: bool() },
});

/** The commands of the switch: the menu lists the one that changes the state now. */
export const ShowTypedOn: Command = {
	id: hcTerminalPlugin.id("show-typed-on"),
	title: messages.message("showTypedOn"),
	icon: TerminalIcon,
};
export const ShowTypedOff: Command = {
	id: hcTerminalPlugin.id("show-typed-off"),
	title: messages.message("showTypedOff"),
	icon: TerminalIcon,
};

/** The switch; nothing to see. */
export function EchoSwitch() {
	const isOwner = useOwner();
	const [isOn, setOn] = usePageSlot(ShowTypedAtOnce);
	useCommand(ShowTypedOn, isOwner && !isOn ? () => setOn(true) : undefined);
	useCommand(ShowTypedOff, isOwner && isOn ? () => setOn(false) : undefined);
	return null;
}
