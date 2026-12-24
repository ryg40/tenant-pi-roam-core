// The first step of a two-step key of this window, such as `Ctrl+B` of `Ctrl+B X`. A terminal keeps Ctrl with a letter
// for its program, so Pi Roam looks for no command outside of it then. `keyboard.ts` asks here, and lets the pane around
// the terminal have the focus for the second step.

import { useRegistry } from "@earendil-works/pi-roam/v1/web";
import {
	appleDevice,
	bindingsOf,
	Commands,
	KeyRules,
	pressedOf,
	pressedStep,
	stepIndexKey,
} from "@earendil-works/pi-roam/v1/web/kit";
import { useCallback } from "react";
import { hcWindowPlugin } from "./plugin.ts";

const OWN = `${hcWindowPlugin.name}.`;

/** Whether a press starts a two-step key of a command of this plugin that a terminal would keep. */
export function useStartsSequence(): (event: KeyboardEvent) => boolean {
	const commands = useRegistry(Commands);
	const rules = useRegistry(KeyRules);
	return useCallback(
		(event: KeyboardEvent) => {
			if (!event.ctrlKey || event.altKey || event.metaKey || event.repeat) return false;
			const apple = appleDevice();
			const { byFirstStep } = bindingsOf(commands, rules, apple);
			// By the name of the key and by its place, as Pi Roam's own dispatcher looks.
			const step = pressedStep(pressedOf(event), apple);
			return [step, { ...step, key: { kind: "code", code: event.code } as const }].some((one) =>
				byFirstStep
					.get(stepIndexKey(one, apple))
					?.some(({ bound: { command, steps } }) => steps.length === 2 && command.startsWith(OWN)),
			);
		},
		[commands, rules],
	);
}
