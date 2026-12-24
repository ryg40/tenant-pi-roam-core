// The page's texts, and how it writes a length of time and an amount.

import type { MessagesOf, Translator } from "@earendil-works/pi-roam/v1";
import { quotaPlugin } from "./plugin.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** An amount of dollars, with cents below 100. */
function money(dollars: number): string {
	const size = Math.abs(dollars);
	return `${dollars < 0 ? "-" : ""}$${size < 100 ? size.toFixed(2) : Math.round(size)}`;
}

/** The plugin's texts. The names of accounts and windows are not here: they are the same in each language. */
export const messages = quotaPlugin.messages({
	en: {
		title: "Quota",
		open: "Quota",
		openState: (state: string) => `Quota, worst state: ${state}`,
		normal: "Normal",
		low: "Low",
		/** From 10 % down to 0: the words fit an amount that is left, and none. */
		exhausted: "Very low",
		unavailable: "Not available",
		stale: "Stale",
		error: "Error",
		active: "Active",
		plan: (plan: string) => `Plan ${plan}`,
		percentLeft: (percent: number) => `${Math.round(percent)}% left`,
		dollarsLeft: (dollars: number) => `${money(dollars)} left`,
		unlimited: "No metered quota",
		resetsIn: (time: string) => `Resets in ${time}`,
		resetsAt: (time: string) => `Resets ${time}`,
		resetPassed: "Reset passed",
		resetPassedAt: (time: string) => `Reset passed ${time}`,
		exactTimes: "Exact times",
		timeLeft: "Time left",
		staleWhat: "The last reading is old.",
		errorWhat: "The last reading failed.",
		none: "No quota reading",
		noneWhat: "No program on this Pi's machine wrote a reading in the last day.",
		pageOffline: "No connection to Pi. The rows come back with the connection.",
		railWaiting: "Reading the quota…",
		railOffline: "No connection to Pi",
		chipPercent: (label: string, percent: number) => `${label} ${Math.round(percent)}%`,
		chipDollars: (label: string, dollars: number) => `${label} ${money(dollars)}`,
		chipUnavailable: (label: string) => `${label} n/a`,
		windowDetail: (label: string, left: string) => `${label}: ${left}`,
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
