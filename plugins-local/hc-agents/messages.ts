// The page's texts, and how it writes a length of time.

import type { MessagesOf, Translator } from "@earendil-works/pi-roam/v1";
import { hcAgentsPlugin } from "./plugin.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** The plugin's texts. */
export const messages = hcAgentsPlugin.messages({
	en: {
		title: "Agents",
		open: "Agents of hc",
		openNeedsYou: (count: number) => (count === 1 ? "1 agent needs you" : `${count} agents need you`),
		"needs-you": "Needs you",
		done: "Done, not seen",
		working: "Working",
		idle: "Idle",
		count: (count: number) => `${count}`,
		pinned: "Pinned",
		terminal: (title: string) => `Terminal of ${title}`,
		chat: (title: string) => `Chat of ${title}`,
		commandr: "Commandr",
		commandrNone: "Not found: no coordinator in a space commandr on a connected machine.",
		commandrStart: "Open the start page",
		none: "No agents",
		noneWhat: "No terminal of hc has an agent now.",
		connecting: "Reading the agents…",
		pageOffline: "No connection to Pi. The list comes back with the connection.",
		lost: "No link to hc on this Pi's machine",
		lostSince: (since: string) => `Lost ${since} ago. The list comes back with the link.`,
		"no-core": "hc does not run there.",
		ended: "hc ended the link.",
		silent: "hc does not answer.",
		protocol: "hc gave an answer that this plugin cannot read.",
		connectingMachine: (name: string) => `${name}: connecting`,
		needsLogin: (name: string) => `${name}: not reachable, needs a login`,
		unreachable: (name: string) => `${name}: not reachable`,
		noAgentsShown: "Its agents are not shown.",
		railOffline: "No connection to Pi",
		railUnavailable: "Not available",
		moreIdle: (count: number) => `+${count} idle`,
		fewerIdle: "Fewer idle",
		called: (why: "needs-you" | "done", title: string) => (why === "done" ? `Done: ${title}` : `Needs you: ${title}`),
		notices: "Sound and notices in this browser",
		noticesWhat:
			"For an agent that needs you or is done while you look elsewhere. Helpers and task agents of a coordinator are quiet.",
		sound: "Sound",
		notice: "System notice",
		noticeTry: "Notices are on",
		noticeTryWhat: "An agent that needs you shows like this.",
		noticeInsecure: "Sound and notices need a secure address (https).",
		noticeMissing: "This browser shows no notices of an open page.",
		noticeDenied:
			"The browser blocks notices of this page. Allow them in the site settings, at the icon beside the address.",
		noticeNoAnswer: "The browser has no permission yet. Turn the switch on again and allow notices.",
		/** How long, in the largest two units. */
		time: (ms: number) => {
			if (ms < MINUTE) return "<1m";
			if (ms < HOUR) return `${Math.floor(ms / MINUTE)}m`;
			if (ms < DAY) return `${Math.floor(ms / HOUR)}h ${Math.floor((ms % HOUR) / MINUTE)}m`;
			return `${Math.floor(ms / DAY)}d ${Math.floor((ms % DAY) / HOUR)}h`;
		},
	},
});

/** What `useMessages(messages)` gives to write the texts with. */
export type Words = Translator<(typeof messages)["namespace"], MessagesOf<typeof messages>>;
