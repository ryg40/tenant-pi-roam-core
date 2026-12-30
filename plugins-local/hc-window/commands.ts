// The window's commands. Their first keys are those of Herdr on Linux, as far as a page gets them; a person changes
// them in Pi Roam's keys editor.

import { int, str } from "@earendil-works/pi-roam/v1";
import {
	AddIcon,
	CallSplitIcon,
	ChatBubbleIcon,
	CloseIcon,
	type Command,
	DockToRightIcon,
	GroupIcon,
	type KeyBinding,
	KeyboardArrowDownIcon,
	MoreHorizIcon,
	OpenInFullIcon,
	SubdirectoryArrowRightIcon,
	WarningIcon,
} from "@earendil-works/pi-roam/v1/web";
import type { PaneDirection } from "@earendil-works/pi-roam/v1/web/layout";
import { messages } from "./messages.ts";
import { hcWindowPlugin } from "./plugin.ts";

const NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
const number = int({ min: 1, max: 9 });

/** The next agent in the order of the rail, round. */
export const NextAgent: Command = {
	id: hcWindowPlugin.id("next-agent"),
	title: messages.message("nextAgent"),
	icon: KeyboardArrowDownIcon,
	keys: ["alt+down"],
	repeats: true,
};

/** The agent before, round. */
export const PreviousAgent: Command = {
	id: hcWindowPlugin.id("previous-agent"),
	title: messages.message("previousAgent"),
	keys: ["alt+up"],
	repeats: true,
};

/** The next agent that waits for the person. */
export const NextNeedsYou: Command = {
	id: hcWindowPlugin.id("next-needs-you"),
	title: messages.message("nextNeedsYou"),
	icon: WarningIcon,
	keys: ["alt+shift+down"],
};

/** The nth tab of the space. */
export const GoToTab: Command<number> = {
	id: hcWindowPlugin.id("tab"),
	title: messages.message("goToTab"),
	args: number,
	keys: NUMBERS.flatMap((args): KeyBinding[] => [
		{ key: `mod+${args}`, args },
		{ key: `mod+shift+${args}`, args, platform: "other" },
	]),
};

/** The tab after or before the shown one, round. */
export const StepTab: Command<string> = {
	id: hcWindowPlugin.id("step-tab"),
	title: messages.message("stepTab"),
	args: str({ pattern: "^(next|previous)$" }),
	keys: [
		{ key: "alt+]", args: "next" },
		{ key: "alt+[", args: "previous" },
	],
};

/** The nth space of the rail. */
export const GoToSpace: Command<number> = {
	id: hcWindowPlugin.id("space"),
	title: messages.message("goToSpace"),
	args: number,
	keys: NUMBERS.map((args) => ({ key: `alt+${args}`, args })),
};

/** A shell to the right of the terminal that has the keyboard. */
export const SplitRight: Command = {
	id: hcWindowPlugin.id("split-right"),
	title: messages.message("newRight"),
	icon: CallSplitIcon,
	keys: ["mod+shift+d", "ctrl+b v"],
};

/** A shell below the terminal that has the keyboard. */
export const SplitDown: Command = {
	id: hcWindowPlugin.id("split-down"),
	title: messages.message("newBelow"),
	icon: SubdirectoryArrowRightIcon,
	keys: ["mod+shift+e", "mod+alt+shift+d", "ctrl+b -"],
};

/** The keyboard to the terminal beside the one that has it, by direction. */
export const GoBeside: Readonly<Record<PaneDirection, Command>> = {
	left: {
		id: hcWindowPlugin.id("go-left"),
		title: messages.message("goLeft"),
		keys: ["alt+h", "alt+left", "mod+alt+shift+left"],
		repeats: true,
	},
	down: {
		id: hcWindowPlugin.id("go-down"),
		title: messages.message("goDown"),
		keys: ["alt+j", "mod+alt+shift+down"],
		repeats: true,
	},
	up: {
		id: hcWindowPlugin.id("go-up"),
		title: messages.message("goUp"),
		keys: ["alt+k", "mod+alt+shift+up"],
		repeats: true,
	},
	right: {
		id: hcWindowPlugin.id("go-right"),
		title: messages.message("goRight"),
		keys: ["alt+l", "alt+right", "mod+alt+shift+right"],
		repeats: true,
	},
};

/** The terminal that has the keyboard and the one beside it change their places, by direction. A held key does it once. */
export const SwapBeside: Readonly<Record<PaneDirection, Command>> = {
	left: { id: hcWindowPlugin.id("swap-left"), title: messages.message("swapLeft"), keys: ["alt+shift+h"] },
	down: { id: hcWindowPlugin.id("swap-down"), title: messages.message("swapDown"), keys: ["alt+shift+j"] },
	up: { id: hcWindowPlugin.id("swap-up"), title: messages.message("swapUp"), keys: ["alt+shift+k"] },
	right: { id: hcWindowPlugin.id("swap-right"), title: messages.message("swapRight"), keys: ["alt+shift+l"] },
};

/** The view that has the keyboard fills its tab, or shows the others again. */
export const ZoomView: Command = {
	id: hcWindowPlugin.id("zoom"),
	title: messages.message("zoomView"),
	icon: OpenInFullIcon,
	keys: ["mod+shift+z", "mod+shift+enter"],
};

/** A shell in a new tab, in the folder of the terminal that has the keyboard. */
export const NewTab: Command = {
	id: hcWindowPlugin.id("new-tab"),
	title: messages.message("newTabAtOnce"),
	icon: AddIcon,
	keys: ["mod+shift+t", "ctrl+b c"],
};

/** Ends the terminal that has the keyboard: a plain shell at once, anything else after a question. */
export const CloseTerminal: Command = {
	id: hcWindowPlugin.id("close-terminal"),
	title: messages.message("closeInUse"),
	icon: CloseIcon,
	keys: ["mod+shift+w", "mod+shift+x", "ctrl+b x"],
};

/** The commands that act on the terminal that has the keyboard: the browser and the program never get their keys. */
export const TERMINAL_COMMANDS: readonly Command[] = [
	SplitRight,
	SplitDown,
	CloseTerminal,
	...Object.values(GoBeside),
	...Object.values(SwapBeside),
	ZoomView,
	NewTab,
];

/** Types the first key of a sequence into the terminal: with `Ctrl+B` twice, the program gets one. */
export const TypeFirstKey: Command = {
	id: hcWindowPlugin.id("type-first-key"),
	title: messages.message("typeFirstKey"),
	keys: ["ctrl+b ctrl+b"],
};

/** The terminal in use as a chat, and back. */
export const SwitchChat: Command = {
	id: hcWindowPlugin.id("switch-chat"),
	title: messages.message("switchChat"),
	icon: ChatBubbleIcon,
	keys: ["mod+shift+m"],
};

/** The menu of the terminal in use and of its tab. */
export const OpenActions: Command = {
	id: hcWindowPlugin.id("actions"),
	title: messages.message("actions"),
	icon: MoreHorizIcon,
	keys: ["alt+shift+m"],
};

/** Shows or hides the rail; on a phone, opens the drawer. */
export const ToggleRail: Command = {
	id: hcWindowPlugin.id("toggle-rail"),
	title: messages.message("toggleRail"),
	icon: DockToRightIcon,
	keys: ["mod+shift+b"],
};

/** Folds the page that stands beside or over the terminals, or opens again the one that was folded last. */
export const FoldPage: Command = {
	id: hcWindowPlugin.id("fold-page"),
	title: messages.message("foldPage"),
	icon: CloseIcon,
	keys: ["alt+shift+f"],
};

/** From the window to the team of its space, and back. */
export const SwitchPage: Command = {
	id: hcWindowPlugin.id("switch-page"),
	title: messages.message("switchPage"),
	icon: GroupIcon,
	keys: ["alt+shift+t"],
};
