// The page's texts. The names of harnesses, files, keys and models are not here: they are the same in each language.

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

/** The plugin's texts. */
export const messages = configuratrPlugin.messages({
	en: {
		title: "Configuratr",
		sections: "Sections",
		skills: "Skills",
		extensions: "Extensions",
		roles: "Role models",
		settings: "Settings",
		accounts: "Accounts",
		hooks: "Hooks",
		modules: "Kit modules",
		reading: "Reading the setup…",
		readingModules: "Reading the state of the modules…",
		pageOffline: "No connection to Pi. The setup comes back with the connection.",
		notRead: "The setup can't be read",
		stale: (at: number) => `The setup can't be read now. This is the setup of ${formatTime(at, DATE)}.`,
		failure: (why: Why, detail: string) => (detail === "" ? WHY[why] : `${WHY[why]} ${detail}`),
		retry: "Try again",
		refresh: "Read again",
		readAt: (at: number) => `Read ${formatTime(at)}`,
		on: "On",
		off: "Off",
		notSet: "Not set",
		notKnown: "Not known",
		unread: (path: string) => `Not known: ${path} can't be read.`,
		skillsUnread: (path: string) => `The skills of Pi are not known: ${path} can't be read.`,
		hidden: "This value holds something that can be a secret, so it doesn't show and can't change here.",
		readOnly: "servr shows this key and doesn't change it.",
		fileState: (state: "ok" | "missing" | "not valid") =>
			state === "missing" ? "The file doesn't exist." : state === "ok" ? "" : "The file can't be read.",
		searchSkills: "Search skills",
		clear: "Clear the search",
		skill: "Skill",
		noSkills: "No skill matches",
		skillFor: (skill: string, harness: string) => `${skill} for ${harness}`,
		locked: (skill: string, harness: string, on: boolean | null) =>
			`${skill} for ${harness}: ${on === null ? "not known" : on ? "on" : "off"}, can't change here. Show why`,
		cannotChange: "Can't change here",
		extensionsWhat: "servr shows these and doesn't change them: they load code at the next start.",
		none: "None",
		all: "All that it offers",
		noExtensions: (harness: string) => `servr has no list of extensions for ${harness}.`,
		defaults: "Start values",
		rolesWhat: "The model of each role. A new pane reads it at its start.",
		role: "Role",
		slots: "Reviewer slots",
		slot: (slot: string) => `Slot ${slot}`,
		slotsWhat: "Slot 1 wins over the reviewer row for its harness. Slots 2 to 4 are extra reviewers.",
		settingsWhat: "A harness reads its settings at the start, so a new session gets a change.",
		more: (count: number) => `+${count} more`,
		active: "Active",
		loginOf: (login: "valid" | "expired" | "none" | "unknown", plan: string | null) => {
			const words = {
				valid: "Login valid",
				expired: "Login expired",
				none: "No login",
				unknown: "Login not reported",
			};
			return plan === null ? words[login] : `${words[login]}, plan ${plan}`;
		},
		accountsWhat: "Active is the account that a new session takes.",
		activeUnknown: "The active account is not known.",
		hooksWhat: "The program of each hook, without its command line. Hooks that a plugin brings are not here.",
		someProgram: "A command",
		eachTime: "Every time",
		pinned: (version: string) => `Pinned ${version}`,
		// The sheet of a change.
		turn: (skill: string, on: boolean) => `Turn ${skill} ${on ? "on" : "off"}`,
		change: (name: string) => `Change ${name}`,
		roleName: (role: string, harness: string) => `${role} for ${harness}`,
		valueNow: "Now",
		newValue: "New value",
		newList: "New value, one item on each line",
		range: (low: number, high: number) => `A whole number from ${low} to ${high}`,
		harness: "Harness",
		model: "Model",
		thinking: "Thinking",
		entry: "Model of the entry",
		noThinking: "Not set",
		removeEntry: "Remove the entry",
		remove: "Remove",
		review: "Review",
		reviewing: "Asking servr what would change…",
		file: "File",
		before: "Before",
		after: "After",
		steps: "What servr does",
		same: "The file already has this value.",
		copies: "Last saves",
		copiesOf: (path: string) => `Last saves of ${path}`,
		copiesWhat: "servr copies the file before each save. Choose a copy to see what taking it back would change.",
		readingCopies: "Reading the copies…",
		noCopies: "No copy yet. The first save makes one.",
		copyAt: (at: number) => formatTime(at, { dateStyle: "medium", timeStyle: "medium" }),
		copyChanged: (names: readonly string[] | null) =>
			names === null
				? "What changed after it is not known"
				: names.length === 0
					? "Nothing that shows here changed after it"
					: `Changed after it: ${names.join(", ")}`,
		copyUnread: "This copy can't be read.",
		copySame: "The file already has the values of this copy.",
		copyRest: "This copy also differs in keys that a save here doesn't change. They stay as they are now.",
		backupSetting: "servr first copies the file beside itself, then replaces it.",
		backupLink: "servr changes a link and its record of skills that are off. To undo it, turn the skill back.",
		save: "Save",
		back: "Back",
		close: "Close",
		saved: "Saved",
		savedPart: "Not all of it was saved",
		backup: (path: string) => `The file before the change: ${path}`,
		newSession: "A new session gets the change.",
	},
});
