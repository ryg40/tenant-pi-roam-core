// The owner's switch for copying selected terminal output automatically, a command in the command menu. It is on by
// default on this device and stays over a reload.

import { bool } from "@earendil-works/pi-roam/v1";
import { type Command, plugin, TerminalIcon, useCommand, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useOwner } from "./hold.ts";
import { messages } from "./messages.ts";
import { hcTerminalPlugin } from "./plugin.ts";

/** Whether ending a mouse selection copies the selected output automatically on this device. */
export const CopyOnSelect = plugin(hcTerminalPlugin.name).pageSlot<boolean>("copy-on-select", {
	initial: true,
	stored: { version: 1, schema: bool() },
});

/** The commands of the switch: the menu lists the one that changes the state now. */
export const CopySelectOn: Command = {
	id: hcTerminalPlugin.id("copy-select-on"),
	title: messages.message("copySelectOn"),
	icon: TerminalIcon,
};
export const CopySelectOff: Command = {
	id: hcTerminalPlugin.id("copy-select-off"),
	title: messages.message("copySelectOff"),
	icon: TerminalIcon,
};

/** The switch; nothing to see. */
export function CopySwitch() {
	const isOwner = useOwner();
	const [isOn, setOn] = usePageSlot(CopyOnSelect);
	useCommand(CopySelectOn, isOwner && !isOn ? () => setOn(true) : undefined);
	useCommand(CopySelectOff, isOwner && isOn ? () => setOn(false) : undefined);
	return null;
}
