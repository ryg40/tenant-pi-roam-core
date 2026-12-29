// The person's switches for the clipboard, on this device: copying what the mouse selects, and clipboard writes of
// programs. Both are on until a person turns them off, by commands of a terminal that has the focus.

import { bool } from "@earendil-works/pi-roam/v1";
import { type Command, useCommand, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";
import { terminalsPlugin } from "./plugin.ts";
import { terminalsWeb } from "./web-plugin.ts";

/** Whether the end of a selection with the mouse copies it. */
export const CopyOnSelect = terminalsWeb.pageSlot<boolean>("copy-on-select", {
	initial: true,
	stored: { version: 1, schema: bool() },
});

/** Whether programs may write to the clipboard (OSC 52). */
export const ProgramsCopy = terminalsWeb.pageSlot<boolean>("programs-copy", {
	initial: true,
	stored: { version: 1, schema: bool() },
});

const CopySelectOn: Command = { id: terminalsPlugin.id("copy-select-on"), title: messages.message("copySelectOn") };
const CopySelectOff: Command = { id: terminalsPlugin.id("copy-select-off"), title: messages.message("copySelectOff") };
const ProgramsCopyOn: Command = {
	id: terminalsPlugin.id("programs-copy-on"),
	title: messages.message("programsCopyOn"),
};
const ProgramsCopyOff: Command = {
	id: terminalsPlugin.id("programs-copy-off"),
	title: messages.message("programsCopyOff"),
};

/** The commands of the switches, for the page to register. */
export const COPY_COMMANDS: readonly Command[] = [CopySelectOn, CopySelectOff, ProgramsCopyOn, ProgramsCopyOff];

/** Handles the switches' commands in the scope around it: the command menu lists the one that changes the state now. */
export function useCopySwitches(): void {
	const [copies, setCopies] = usePageSlot(CopyOnSelect);
	useCommand(CopySelectOn, copies ? undefined : () => setCopies(true));
	useCommand(CopySelectOff, copies ? () => setCopies(false) : undefined);
	const [mayWrite, setMayWrite] = usePageSlot(ProgramsCopy);
	useCommand(ProgramsCopyOn, mayWrite ? undefined : () => setMayWrite(true));
	useCommand(ProgramsCopyOff, mayWrite ? () => setMayWrite(false) : undefined);
}
