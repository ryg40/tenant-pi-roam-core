// The commands of the search. The one that opens it works from everywhere, also from a terminal; the search field listens
// for the others itself. A person changes all of their keys in Pi Roam's keys editor.

import type { Command } from "@earendil-works/pi-roam/v1/web";
import { SearchIcon } from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";
import { usefulPromptsPlugin } from "./plugin.ts";

/** The focus to the search: in the rail of the window when it is there, else on the page. */
export const FindPrompt: Command = {
	id: usefulPromptsPlugin.id("find"),
	title: messages.message("find"),
	icon: SearchIcon,
	keys: ["alt+shift+p"],
};

/** Marks the next row. */
export const NextRow: Command = {
	id: usefulPromptsPlugin.id("next"),
	title: messages.message("next"),
	keys: ["down"],
	repeats: true,
};

/** Marks the row before. */
export const PreviousRow: Command = {
	id: usefulPromptsPlugin.id("previous"),
	title: messages.message("previous"),
	keys: ["up"],
	repeats: true,
};

/** Copies the marked row. */
export const CopyRow: Command = {
	id: usefulPromptsPlugin.id("copy"),
	title: messages.message("copyMarked"),
	keys: ["enter"],
};

/** Opens or closes the text of the marked row. */
export const ShowRow: Command = {
	id: usefulPromptsPlugin.id("show"),
	title: messages.message("showMarked"),
	keys: ["mod+enter"],
};

/** Selects the marked row, or takes it out of the selection. */
export const SelectRow: Command = {
	id: usefulPromptsPlugin.id("select"),
	title: messages.message("selectMarked"),
	keys: ["shift+enter"],
};

/** Empties the search. */
export const ClearSearch: Command = {
	id: usefulPromptsPlugin.id("clear"),
	title: messages.message("clear"),
	keys: ["escape"],
};

/** All of them. */
export const COMMANDS: readonly Command[] = [
	FindPrompt,
	NextRow,
	PreviousRow,
	CopyRow,
	ShowRow,
	SelectRow,
	ClearSearch,
];
