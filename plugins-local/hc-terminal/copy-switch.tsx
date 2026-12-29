// The owner's switches for the clipboard, commands in the command menu: copying selected terminal output automatically,
// and clipboard writes of programs. Both are on by default on this device and stay over a reload.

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

/** Whether programs may write to the clipboard (OSC 52) on this device. */
export const ProgramsCopy = plugin(hcTerminalPlugin.name).pageSlot<boolean>("programs-copy", {
	initial: true,
	stored: { version: 1, schema: bool() },
});

/** The commands of that switch. */
export const ProgramsCopyOn: Command = {
	id: hcTerminalPlugin.id("programs-copy-on"),
	title: messages.message("programsCopyOn"),
	icon: TerminalIcon,
};
export const ProgramsCopyOff: Command = {
	id: hcTerminalPlugin.id("programs-copy-off"),
	title: messages.message("programsCopyOff"),
	icon: TerminalIcon,
};

/** The switches; nothing to see. */
export function CopySwitch() {
	const isOwner = useOwner();
	const [isOn, setOn] = usePageSlot(CopyOnSelect);
	useCommand(CopySelectOn, isOwner && !isOn ? () => setOn(true) : undefined);
	useCommand(CopySelectOff, isOwner && isOn ? () => setOn(false) : undefined);
	const [mayCopy, setMayCopy] = usePageSlot(ProgramsCopy);
	useCommand(ProgramsCopyOn, isOwner && !mayCopy ? () => setMayCopy(true) : undefined);
	useCommand(ProgramsCopyOff, isOwner && mayCopy ? () => setMayCopy(false) : undefined);
	return null;
}
