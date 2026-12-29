// The outer page's texts (loading, offline, failed and stale states). servr's own compiled UI carries its texts.

import { formatTime } from "@earendil-works/pi-roam/v1";
import type { Why } from "./own.ts";
import { configuratrPlugin } from "./plugin.ts";

const DATE: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };

const WHY: Readonly<Record<Why, string>> = {
	"no-servr": "servr is not on this Pi's machine. Set its folder in tenant.configuratr.json.",
	"no-program": "A program is not on this Pi's machine:",
	timeout: "The read took too long.",
	failed: "A program ended with an error:",
	unreadable: "The answer is not one that this plugin can read.",
	"too-large": "The answer is too large.",
	refused: "servr refused this.",
	hidden: "Nothing changed. A part of the value is hidden here, so it can't change here. Edit the file by hand.",
	"unknown-end": "The save gave no answer. It may have been made: look at the value, then review again.",
	"no-review": "Nothing changed. This review was used or is gone: review the change again.",
	busy: "Nothing changed. Another change is being saved: try again.",
};

/** Formats `failure` with the plugin's plain-English reason text. */
export function failureText(failure: { readonly why: Why; readonly detail: string }): string {
	return failure.detail === "" ? WHY[failure.why] : `${WHY[failure.why]} ${failure.detail}`;
}

/** The plugin's texts. */
export const messages = configuratrPlugin.messages({
	en: {
		title: "Configuratr",
		openInBrowser: "Open in the browser",
		reading: "Reading the setup…",
		pageOffline: "No connection to Pi. The setup comes back with the connection.",
		notRead: "The setup can't be read",
		stale: (at: number) => `The setup can't be read now. This is the setup of ${formatTime(at, DATE)}.`,
		failure: (why: Why, detail: string) => failureText({ why, detail }),
		retry: "Retry",
	},
});
