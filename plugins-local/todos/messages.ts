// The page's texts.

import { dayNumber } from "./day.ts";
import { LIST_MAX } from "./own.ts";
import { todosPlugin } from "./plugin.ts";

/** The day `day` with `parts` of it, in English as the other texts. */
const written = (day: string, parts: Intl.DateTimeFormatOptions) =>
	new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", ...parts });

/** `day` as the panel of Herdr writes it; `late`: what a day before yesterday is. */
function near(day: string, today: string, late: (days: number) => string): string {
	const days = (dayNumber(day) ?? 0) - (dayNumber(today) ?? 0);
	if (days === 0) return "Today";
	if (days === 1) return "Tomorrow";
	if (days === -1) return "Yesterday";
	if (days < 0) return late(-days);
	return written(day, days < 7 ? { weekday: "short" } : { month: "short", day: "numeric" });
}

/** The plugin's texts. */
export const messages = todosPlugin.messages({
	en: {
		title: "To-do",
		open: "To-do",
		openLate: (late: number) => (late === 1 ? "To-do, 1 is late" : `To-do, ${late} are late`),
		count: (count: number) => `${count}`,
		offline: "No connection to Pi. The lists come back with the connection.",
		list: "List",
		all: "All",
		listName: (name: string, open: number) => `${name} (${open})`,
		newList: "New list",
		addTo: (name: string) => `New to-do in ${name}`,
		addHint: "New to-do, @fri",
		add: "Add",
		chooseList: "Choose a list to add a to-do.",
		none: "Nothing to do",
		noneWhat: "A date is a word in the text: @today, @tomorrow, @fri or @2027-01-04.",
		due: (day: string, today: string) => near(day, today, (days) => `${days}d late`),
		dueWhat: (day: string, late: boolean) => (late ? `Late, due on ${day}` : `Due on ${day}`),
		doneOn: (day: string, today: string) => near(day, today, () => written(day, { month: "short", day: "numeric" })),
		done: (count: number) => `Done (${count})`,
		tick: (text: string) => `Done: ${text}`,
		edit: "Edit",
		editText: "The to-do",
		save: "Save",
		cancel: "Cancel",
		send: "Send to an agent",
		sendWhat: "Choose the agent. Its chat opens with this text in the box, and you send it there.",
		sendReading: "Reading the agents",
		sendNoPlugin:
			"The agents come from the plugin tenant.hc-chat. It does not answer: it is missing, off, or has another version.",
		sendNoList: "The agents cannot be read now.",
		sendNoAgents: "No agents",
		sendBlocked: "Waits for you",
		remove: "Delete",
		removeAsk: "Delete this to-do?",
		editChanged: (now: string) => `It changed on another page: ${now}`,
		editGone: "It was deleted on another page.",
		editMine: "Take mine",
		addAgain: "Add it again",
		import: "Import",
		importWhat: "Paste the text of a list file of Herdr. What is in this list already is not added again.",
		importText: "Text of the file",
		importOf: (project: string) => `The file is the list of ${project}.`,
		importInto: (project: string) => `Import into ${project}`,
		importNew: (count: number) => (count === 1 ? "1 to-do comes in" : `${count} to-dos come in`),
		importThere: (count: number) => `${count} in this list already`,
		importOthers: (count: number) =>
			count === 1 ? "1 line is no to-do and stays out" : `${count} lines are no to-dos and stay out`,
		importMore: (count: number) => `and ${count} more`,
		importTake: (count: number) => (count === 1 ? "Add 1 to-do" : `Add ${count} to-dos`),
		importDone: (count: number) => (count === 1 ? "1 to-do added." : `${count} to-dos added.`),
		importLarge: "The text is too large. Paste it in parts.",
		close: "Close",
		copy: "Copy",
		copyFailed: "The browser did not copy it. Copy the text here:",
		copyText: "The list as Markdown",
		projects: "Projects of this Pi",
		projectsNone: "No projects",
		freeName: "Another name",
		freeNameWhat: "A name without a slash, or the full path of a folder.",
		openList: "Open",
		nowhere: "This session works in no folder.",
		openPage: "All lists",
		gone: "This to-do is gone. It was deleted on another page.",
		changed: "Not changed: another page changed this to-do. Look at it again.",
		full: `A list has room for ${LIST_MAX} to-dos.`,
		empty: "A to-do needs a text.",
		manyFiles: "This is the text of more than one file. Paste one file at a time.",
		noProject: "This is no name for a list.",
	},
});
