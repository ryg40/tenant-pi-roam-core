// The owner's switch of the measuring, a command in the command menu. It is off until the owner turns it on, on this
// device alone, and it stays on over a reload.

import { bool } from "@earendil-works/pi-roam/v1";
import { type Command, plugin, TerminalIcon, useAction, useCommand, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useLayoutEffect, useRef } from "react";
import { useOwner, useTerminals } from "./hold.ts";
import { messages } from "./messages.ts";
import { hcTerminalPlugin } from "./plugin.ts";
import { measure } from "./speed.ts";

/** Whether this device measures. */
const Measures = plugin(hcTerminalPlugin.name).pageSlot<boolean>("measures", {
	initial: false,
	stored: { version: 1, schema: bool() },
});

/** The commands of the switch: the menu lists the one that does something now. */
export const TurnOn: Command = {
	id: hcTerminalPlugin.id("measure-on"),
	title: messages.message("measureOn"),
	icon: TerminalIcon,
};
export const TurnOff: Command = {
	id: hcTerminalPlugin.id("measure-off"),
	title: messages.message("measureOff"),
	icon: TerminalIcon,
};

/** The switch; nothing to see. */
export function SpeedSwitch() {
	const isOwner = useOwner();
	const [isOn, setOn] = usePageSlot(Measures);
	useCommand(TurnOn, isOwner && !isOn ? () => setOn(true) : undefined);
	useCommand(TurnOff, isOwner && isOn ? () => setOn(false) : undefined);
	return isOwner && isOn ? <Measuring /> : null;
}

/** Holds the owners' object only while the page measures. */
function Measuring() {
	const hold = useTerminals();
	const { overlap } = useAction(hold.kind === "ready" ? hold.held.plain : undefined);
	const run = useRef(overlap);
	useLayoutEffect(() => {
		run.current = overlap;
	});
	const terminals = hold.kind === "ready" ? hold.held.plain : undefined;
	useEffect(() => {
		if (terminals === undefined) return;
		// A record that does not get there is lost: nothing waits for it.
		return measure((record) => void run.current((ctx) => terminals.measured(record, ctx)));
	}, [terminals]);
	return null;
}
