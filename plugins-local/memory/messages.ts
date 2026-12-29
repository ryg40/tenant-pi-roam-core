// The page's texts.

import { formatTime } from "@earendil-works/pi-roam/v1";
import type { Why } from "./own.ts";
import { memoryPlugin } from "./plugin.ts";

const DATE: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };

const WHY: Readonly<Record<Why, string>> = {
	config: "This Pi has no usable address of an OpenViking server.",
	unreachable: "No connection to the OpenViking server.",
	timeout: "The OpenViking server did not answer in time.",
	denied: "The OpenViking server refused the key.",
	"not-found": "OpenViking has no such memory.",
	refused: "The OpenViking server refused the request.",
	unreadable: "The answer of the OpenViking server is not one that this plugin can read.",
	"too-large": "The answer of the OpenViking server is too large.",
	busy: "Too many requests are running now.",
};

/** The plugin's texts. */
export const messages = memoryPlugin.messages({
	en: {
		title: "Memory",
		openInBrowser: "Open in the browser",
		reading: "Reading the memory…",
		offline: "No connection to Pi. The memory comes back with the connection.",
		notRead: "The memory can't be read",
		unread: "The memory is not read yet",
		failure: (why: Why) => WHY[why],
		stale: (at: number) => `The memory can't be read now. This is the list of ${formatTime(at, DATE)}.`,
		partial: "OpenViking has more memories than one read takes. The newest ones can be missing.",
		retry: "Try again",
		refresh: "Read again",
		checkedAt: (at: number) => `Checked ${formatTime(at, DATE)}`,
		listAt: (at: number) => `List of ${formatTime(at, DATE)}`,
		reachable: (host: string) => `${host} answers`,
		unreachable: (host: string) => `${host} does not answer`,
		noServer: "No server",
		version: (version: string) => `OpenViking ${version}`,
		user: (user: string) => `User ${user}`,
		notReady: (parts: string) => `Not ready: ${parts}`,
		lastError: (at: number, why: Why) => `Last error ${formatTime(at, DATE)}: ${WHY[why]}`,
		search: "Search the memory",
		submit: "Search",
		clear: "Clear the search",
		by: "Search by",
		meaning: "Meaning",
		text: "Text",
		searching: "Searching…",
		notSearched: "The search failed",
		noneFound: (more: boolean) =>
			more ? "Nothing found, but the search did not look at everything" : "Nothing found",
		found: (count: number, more: boolean) => (more ? `${count} found, not all results` : `${count} found`),
		none: "No memories",
		project: "Project",
		kind: "Kind",
		everyProject: "Every project",
		everyKind: "Every kind",
		own: "Of the user",
		noKind: "No kind",
		count: (count: number) => (count === 1 ? "1 memory" : `${count} memories`),
		more: "Show more",
		back: "All memories",
		opening: "Opening the memory…",
		notOpened: "The memory can't be shown",
		changed: (at: number) => `Changed ${formatTime(at, DATE)}`,
		copy: "Copy the address in OpenViking",
		links: "Other memories it names",
		empty: "This memory has no text.",
		about: "What the memory knows about this",
		ask: "Search for the name of the session, or for your own words.",
	},
});
