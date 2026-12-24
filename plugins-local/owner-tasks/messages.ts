// The page's texts, and how it writes a length of time.

import { ownerTasksPlugin } from "./plugin.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** The words for each refusal of a click (`Refusal` in `desk.ts`). */
const REFUSED: Readonly<Record<string, string>> = {
	lost: "Not sent: there is no link to the coordinator's machine.",
	gone: "Not sent: this task is gone.",
	changed: "Not sent: the task changed. Look at it again.",
	busy: "Not sent: the click before is still on its way.",
	unknown:
		"No effect seen. It is not known whether this click counted. Look at the task or the chat before you try again.",
};

/** The plugin's texts. */
export const messages = ownerTasksPlugin.messages({
	en: {
		title: "Owner tasks",
		open: "Owner tasks",
		openCount: (count: number) => (count === 1 ? "1 task waits for you" : `${count} tasks wait for you`),
		count: (count: number) => `${count}`,
		none: "No open tasks",
		noneWhat: "No coordinator waits for you now.",
		connecting: "Reading the tasks…",
		pageOffline: "No connection to Pi. The tasks come back with the connection.",
		unreadable: "The configuration has an error",
		unreadableWhat: "tenant.owner-tasks.json cannot be read.",
		lost: (machine: string) =>
			machine === "" ? "No link to the owner tasks here" : `No link to the tasks of ${machine}`,
		lostSince: (since: string) => `Lost ${since} ago. Its tasks are not shown.`,
		"no-producer":
			"No producer takes a link there. Only the full edition of tenant-pi has one. It starts with the next report of a coordinator, and it takes four links at once. Without it, answer a coordinator in its chat or its terminal. The notices about agents work without it.",
		ended: "The producer ended the link.",
		silent: "The producer does not answer.",
		protocol: "The producer sent something that this plugin cannot read.",
		connectingTo: (machine: string) => (machine === "" ? "Reading the tasks…" : `Reading the tasks of ${machine}…`),
		noSpace: "No space",
		chat: "Chat",
		terminal: "Terminal",
		since: (time: string) => `for ${time}`,
		sinceWhat: "Since this Pi first saw the task",
		ownAnswer: "Own answer",
		ownAnswerTo: (label: string) => `Own answer to ${label}`,
		use: "Use text",
		confirm: "Confirm",
		answered: "Answered, not sent",
		undo: "Change",
		undoOf: (label: string) => `Change the answer to ${label}`,
		close: "Close without an answer",
		refused: (why: string) => REFUSED[why] ?? why,
		notices: "Notices on this device",
		noticeTasks: "A new task",
		noticeBlocked: "An agent is blocked",
		noticeDone: "An agent is done",
		noticeCoordinators: "Done: only coordinators",
		noticeWhat: "A notice shows the name of the space and nothing else.",
		noticeInsecure: "Notices need a secure address (https).",
		noticeMissing: "This browser has no notices here. On an iPhone or iPad, add Pi to the home screen first.",
		noticeDenied: "Notices are blocked in the settings of the browser.",
		noticeFailed: "The browser gave no address for notices.",
		noSignIn: "Notices need a person's sign-in.",
		noPushService: "The push service of this browser is not known to this plugin.",
		/** How long, in the largest two units. */
		time: (ms: number) => {
			if (ms < MINUTE) return "<1m";
			if (ms < HOUR) return `${Math.floor(ms / MINUTE)}m`;
			if (ms < DAY) return `${Math.floor(ms / HOUR)}h ${Math.floor((ms % HOUR) / MINUTE)}m`;
			return `${Math.floor(ms / DAY)}d ${Math.floor((ms % DAY) / HOUR)}h`;
		},
	},
});
