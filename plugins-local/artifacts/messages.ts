// The page's texts, and how it writes a time.

import { formatTime } from "@earendil-works/pi-roam/v1";
import type { Why } from "./own.ts";
import { artifactsPlugin } from "./plugin.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const DATE: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };

const WHY: Readonly<Record<Why, string>> = {
	config: "The configuration of artifactr can't be read.",
	"no-program": "The program is not on this Pi's machine.",
	"no-servr": "servr is not on the computer that holds the store.",
	timeout: "The computer that holds the store did not answer in time.",
	connection: "No connection to the computer that holds the store.",
	refused: "The store did not answer the request.",
	unreadable: "The answer is not one that this plugin can read.",
	gone: "This page is not in the store.",
	changed: "This page changed in the store.",
	interrupted: "An earlier replacement did not end. Repair it in a shell:",
	"too-large": "This page is too large to show here.",
	busy: "Too many pages are being read now.",
};

/** The plugin's texts. */
export const messages = artifactsPlugin.messages({
	en: {
		title: "Artifactr",
		openInBrowser: "Open in the browser",
		titleUnopened: (count: number | null) =>
			count === null
				? "Artifactr: not known how many pages you have not opened"
				: `Artifactr: ${count} ${count === 1 ? "page" : "pages"} not opened`,
		unopenedCount: (count: number) => `${count} ${count === 1 ? "page" : "pages"} not opened`,
		open: "Open",
		pages: "Pages",
		walkr: "Walkr",
		sections: "Sections",
		reading: "Reading the store…",
		pageOffline: "No connection to Pi. The list comes back with the connection.",
		notRead: "The list can't be read",
		stale: (at: number) => `The list can't be read now. This is the list of ${formatTime(at, DATE)}.`,
		staleStore: "The store can't be read now. This is the last list that came.",
		stalePage: "The store can't be read now. This page may be out of date.",
		stalePageMissing: "The store can't be read now. This page could not be checked.",
		offlineStore: "No connection to Pi. This is the last list that came. Nothing can be changed now.",
		failure: (why: Why, detail: string) => (detail === "" ? WHY[why] : `${WHY[why]} ${detail}`),
		retry: "Try again",
		refresh: "Read again",
		readAt: (at: number) => `Read ${formatTime(at)}`,
		untitled: "No title",
		created: (at: number) => formatTime(at, DATE),
		expires: (at: number) => `Expires ${formatTime(at, DATE)}`,
		stays: "Does not expire",
		archived: "Archived",
		archive: "Archive",
		restore: "Restore",
		notChanged: (code: string) =>
			code === "CHANGED" || code === "NOT_FOUND"
				? "The page changed in the store since this list. Look at it again."
				: `The store did not change the page (${code}).`,
		back: "All pages",
		backToList: "Back to the list",
		newTab: "Open in a new tab",
		closeSplit: "Close, and show the other views again",
		split: "Open beside the coordinator (Shift and click)",
		splitOf: (title: string) => `Open ${title} beside the coordinator (Shift and click)`,
		opening: "Opening the page…",
		notOpened: "The page can't be shown",
		reload: "Open again",
		frame: "The stored page",
		scriptsOff: "The scripts of this page are off. A script can send the text of the page to others.",
		runScripts: "Run its scripts",
		replaced: "This page was replaced.",
		showNewVersion: "Show the new version",
		left: "The page went away from its content",
		noSignIn: "Sign in to open a page.",
		noSessions: "No session waits for you",
		compare: "Compare",
		feedback: "Feedback",
		here: "this Pi's machine",
		opensOnly: (host: string) => `Opens only in a browser on ${host}:`,
		copyAddress: "Copy the address",
		/** How long ago, in the largest unit. */
		age: (ms: number) => {
			if (ms < MINUTE) return "<1m";
			if (ms < HOUR) return `${Math.floor(ms / MINUTE)}m`;
			if (ms < DAY) return `${Math.floor(ms / HOUR)}h`;
			return `${Math.floor(ms / DAY)}d`;
		},
	},
});
