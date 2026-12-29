// The texts of the Travelr and Walkr host shells and shared error reasons.

import { formatTime } from "@earendil-works/pi-roam/v1";
import type { Why } from "./own.ts";
import { servrPlugin } from "./plugin.ts";

const DATE: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };

const WHY: Readonly<Record<Why, string>> = {
	config: "The configuration of servr can't be read.",
	"no-program": "A program is missing:",
	timeout: "The computer that holds the data of servr did not answer in time.",
	connection: "No connection to the computer that holds the data of servr.",
	failed: "The program that asks servr ended with an error.",
	unreadable: "The answer is not one that this plugin can read.",
	"too-large": "The answer is too large.",
	"no-servr":
		"servr is not on the computer that holds its data. If it is, name its folder in tenant.servr.json (key servr).",
	"old-servr": "The version of servr or Walkr there does not fit this plugin.",
	"no-data": "Travelr has no data yet: no session is processed.",
	"bad-data": "servr can't read the data of Travelr.",
	"no-walkr": "Walkr or Node is not on the computer that holds the data of servr.",
	"walkr-closed": "The live server of Walkr does not answer.",
	refused: "Walkr refused this.",
	gone: "Walkr does not have this session or page.",
	busy: "An answer to this session is on its way.",
};

/** `count` with its word. */
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

const time = (at: number) => formatTime(at, DATE);

/** The plugin's texts. */
export const messages = servrPlugin.messages({
	en: {
		travelr: "Travelr",
		walkr: "Walkr",
		walkrWaiting: (count: number | null) =>
			count === null
				? "Walkr: not known how many sessions wait for you"
				: `Walkr: ${plural(count, "session")} ${count === 1 ? "waits" : "wait"} for you`,
		waitingCount: (count: number) => `${plural(count, "session")} ${count === 1 ? "waits" : "wait"} for you`,
		waiting: "Waiting",
		open: "Open",
		openInBrowser: "Open in the browser",
		untitled: "No title",
		answerSent: "Answer sent",
		requestSent: "Request sent",
		notConfirmed: "Not confirmed",
		answerFailed: "Could not send answer",
		working: "Working…",
		retryAction: "Retry",
		close: "Close",
		reading: "Reading the data of servr…",
		offline: "No connection to Pi. The page comes back with the connection.",
		old: (at: number) => `The last read failed. This is of ${time(at)}.`,
		failure: (why: Why, detail: string) => (detail === "" ? WHY[why] : `${WHY[why]} ${detail}`),
		retry: "Try again",
		copied: "Copied",
		walkrProtocol: (expected: number, actual: number) =>
			`Walkr protocol mismatch: this bundle expects protocol ${expected}, but Walkr uses ${actual < 0 ? "unknown" : actual}. Rebuild with: node plugins-local/servr/walkr-ui/build.mjs <packages/walkr>`,
		notInWalkr: "Not in Walkr",
		copyWords: "Copy",
		discardWords: "Discard",
	},
});
