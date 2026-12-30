// The keys of the list. They work inside the list and its filter only.

import { type Command, KeyboardArrowDownIcon } from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";
import { jiraPlugin } from "./plugin.ts";

/** Goes to the next issue. */
export const NextIssue: Command = {
	id: jiraPlugin.id("next-issue"),
	title: messages.message("nextIssue"),
	icon: KeyboardArrowDownIcon,
	keys: ["down"],
	repeats: true,
};

/** Goes to the issue before. */
export const PreviousIssue: Command = {
	id: jiraPlugin.id("previous-issue"),
	title: messages.message("previousIssue"),
	keys: ["up"],
	repeats: true,
};
