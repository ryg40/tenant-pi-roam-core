// The page's texts. The names of harnesses, models and levels are not here: they are the same in each language.

import { formatTime } from "@earendil-works/pi-roam/v1";
import type { RefusedWhy, Run } from "./own.ts";
import { hcRolesPlugin } from "./plugin.ts";

const ROLES: Readonly<Record<string, string>> = {
	coordinator: "Coordinator",
	researcher: "Researcher",
	scout: "Scout",
	worker: "Worker",
	reviewer: "Reviewer",
};

const roleName = (role: string) => ROLES[role] ?? role.replace(/^reviewer(\d)$/, "Reviewer $1");

const WHY: Readonly<Record<RefusedWhy, string>> = {
	used: "Nothing was started: this preview is too old. Look at the new one.",
	set: "Nothing was started: the role models changed after the preview. Look at the new one.",
	space: "Nothing was started: the space changed after the preview. Look at the new one.",
	open: "Nothing was started: an earlier start with an unknown end can still run on this machine.",
	busy: "Nothing was started: another start or a change of an account still runs on this machine.",
	refusal: "Nothing was started. The helper refuses it:",
	failed: "Nothing was started. The check before the start failed:",
};

const RUN: Readonly<Record<Run["state"], string>> = {
	running: "The start runs…",
	done: "The start ended well.",
	failed: "The start failed:",
	unknown: "It is not known how the start ended. Look at the terminals before you start again.",
};

const TIME: Intl.DateTimeFormatOptions = { timeStyle: "medium" };
const DATE: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };

/** The plugin's texts. */
export const messages = hcRolesPlugin.messages({
	en: {
		title: "Role models",
		open: "Role models of the spaces",
		spaces: "Spaces",
		allSpaces: "All spaces",
		refresh: "Read again",
		reading: "Reading the spaces…",
		pageOffline: "No connection to Pi. The spaces come back with the connection.",
		lost: "No link to hc on this Pi's machine",
		"no-core": "hc does not run there. Start Herdr or a terminal of hc first.",
		ended: "hc ended the link.",
		silent: "hc does not answer.",
		protocol: "hc gave an answer that this plugin cannot read.",
		none: "No spaces",
		noneWhat: "Herdr has no space on the machines that hc reaches.",
		here: "This machine",
		partial: "This machine did not give its list of spaces. Only spaces with a terminal show.",
		readAt: (at: number) => `Tokens read at ${formatTime(at, TIME)}`,
		notConnected: (machine: string) => `${machine}: not connected in hc, so its spaces are not known.`,
		choose: "Choose a space",
		chooseWhat: "Its role models and its start show here.",
		gone: "This space is no longer there",
		coordinator: (name: string, address: string) => (name === "" ? `Coordinator ${address}` : `${name} (${address})`),
		noCoordinator: "No coordinator",
		tokens: (tokens: number) => `${Math.round(tokens / 1000)}k tokens`,
		tokensUnknown: "tokens not known",
		tokensFailed: (detail: string) => `The tokens could not be read: ${detail}`,
		ownSets:
			"Herdr keeps its own role models in its window. This page cannot read them, and changes here do not go there.",
		role: roleName,
		researcherAndScout: "Researcher and scout",
		mainReviewer: "Reviewer 1 (main)",
		reviewer: (slot: number) => `Reviewer ${slot}`,
		addReviewer: "Add a reviewer",
		model: "Model",
		level: "Thinking level",
		any: "Any",
		takeAway: "None",
		anyLevel: "Default",
		moveUp: "Move up",
		modelLabel: (name: string, harness: string, account: string) =>
			[name, harness, account].filter((part) => part !== "").join(" · "),
		leftOut: (roles: readonly string[]) =>
			`This edition does not have the kept models of: ${roles.map(roleName).join(", ")}. They count as "Any" here. The kept set stays as it is until you change it on this page.`,
		notAvailable: (name: string) => `${name} (not available)`,
		modelsReading: "Reading the models…",
		modelsFailed: (detail: string) => `The models could not be read: ${detail}`,
		changed: "Not kept: the role models changed in another window. Look at them again.",
		favorites: "Favorites",
		favoriteUse: "Use a favorite",
		favoriteNone: "Choose",
		favoriteKeep: "This set is a favorite",
		favoritesFull: (most: number) => `Not kept: there are ${most} favorites. Take one away first.`,
		accounts: "Accounts",
		accountsOf: (machine: string) => `Accounts on ${machine}`,
		accountsWhat: "For the new agents of all spaces of the machine.",
		account: (account: string) => `Account ${account}`,
		accountTitle: (family: string, to: string) => `Use account ${to} for ${family}?`,
		accountText: (family: string, from: string, machine: string) =>
			`Now it is account ${from}. New ${family} agents in all spaces of ${machine === "" ? "this machine" : machine} use the new one, also those that Herdr starts. Running agents keep theirs.`,
		accountUse: "Use it",
		accountUnknown:
			"It is not known whether the account changed. The row above shows the active one after the next read.",
		accountRefusal: (why: "used" | "account" | "busy" | "failed", detail: string) =>
			({
				used: "Nothing was changed: this question is too old. Choose again.",
				account: "Nothing was changed: the accounts changed after the question. Look at them again.",
				busy: "Nothing was changed: a start or another change still runs on this machine.",
				failed: `Nothing was changed: ${detail}`,
			})[why],
		paste: "Fill from a role models line",
		pasteLabel: "Line",
		pasteHint: "[Herdr app Role models] … or /handoff_coordinator …",
		pasteUse: "Use this line",
		pasteNone: "This is no role models line and no handoff command.",
		pasteLeft: (parts: string) => `Not taken over: ${parts}. Look at the roles before you start.`,
		preview: "Preview",
		checking: "Asking herdr-role-set…",
		checkedAt: (text: string, at: number) => `${text}. Checked at ${formatTime(at, TIME)}`,
		check: "Check again",
		checkShort: "Check",
		previewFailed: (detail: string) => `No preview: ${detail}`,
		nothing: "A start does nothing now: this space has no empty terminal in a role tab, and no handoff is due.",
		launch: (role: string, address: string) => `${ROLES[role] ?? "Agent"} in ${address}`,
		uses: (harness: string, model: string, level: string, account: string) =>
			[harness, model, level, account === "" ? "" : `account ${account}`].filter((part) => part !== "").join(", "),
		unasked: "Starts without permission questions: it runs commands and changes files without asking you.",
		handoff: (address: string) => `Handoff in ${address}`,
		handoffWhat: "The command for a new coordinator goes into the input of the old one. You press Enter there.",
		notice: (address: string) => `Message to the coordinator in ${address}`,
		noticeWhat: "It names these models of the other roles:",
		noticeRole: (role: string, uses: string) => `${role}: ${uses}`,
		start: "Start",
		startTitle: (space: string) => `Start in ${space}?`,
		startOpen: (until: number) =>
			`An earlier start on this machine has an unknown end and can still run. A new start is possible at ${formatTime(until, TIME)}.`,
		startText: (folder: string, machine: string) =>
			machine === "" ? `In ${folder}, once:` : `On ${machine} in ${folder}, once:`,
		noAnswer: "The start had no answer. The last start below says whether it runs.",
		refusal: (why: RefusedWhy, detail: string) => (detail === "" ? WHY[why] : `${WHY[why]} ${detail}`),
		set: "Set",
		setShows: (open: boolean) => (open ? "Hide the role models of this space" : "Show the role models of this space"),
		openPage: "Open the page of the role models",
		starOn: "This set is a favorite. Press to take it away.",
		starOff: "Keep this set as a favorite",
		starNone: "Choose a model for a role first: an empty set is no favorite",
		favoritesNone: "No favorites yet. The star keeps the set of a space as one.",
		setOf: (line: string) => (line === "" ? "No role has a model" : `The set of this space: ${line}`),
		accountOf: (family: string, account: string) => `${family}: account ${account} is active`,
		choiceOf: (role: string, uses: string) => `${roleName(role)}: ${uses}`,
		more: (count: number) => `+${count}`,
		colors: "Colors of the models",
		tokensShort: (tokens: number) => `${Math.round(tokens / 1000)}k`,
		tokensOf: (tokens: number, level: "neutral" | "warning" | "negative", at: number) =>
			`Coordinator: ${Math.round(tokens / 1000)}k tokens${{ neutral: "", warning: ", 240k or more", negative: ", 300k or more" }[level]}. Read at ${formatTime(at, TIME)}`,
		details: "Details",
		copyAll: "Copy All",
		copySubagents: "Copy Subagents",
		copied: "Copied",
		noClipboard: "This page has no clipboard. Copy the text here:",
		lastStart: "Last start",
		run: (state: Run["state"], detail: string) => (detail === "" ? RUN[state] : `${RUN[state]} ${detail}`),
		runAt: (at: number) => formatTime(at, DATE),
		staged: (address: string) => `Handoff command in ${address}`,
		stagedWhat: "It waits in the input. Add your text there and press Enter.",
		runPart: "The start ended, but it did not do everything:",
		missed: (what: Run["missed"][number]["what"], role: string, address: string) =>
			({
				launch: `${ROLES[role] ?? "Agent"} in ${address}: not started`,
				handoff: `Handoff in ${address}: the command is not in the input`,
				notice: `Coordinator in ${address}: did not get the role models`,
			})[what],
		missedWhat: "The helper left this terminal out. Look at it, then check again.",
		unsent: (detail: string) => `Started, but without its first message: ${detail}`,
		startedUnasked: "It has no permission questions: it runs commands and changes files without asking you.",
		elsewhere: (named: string) =>
			`The preview named ${named}, and the helper took this terminal. Look at what it does with it.`,
		nothingStarted: "No agent was started.",
		noticeState: (state: "sending" | "sent" | "failed" | "unknown", detail: string) =>
			({
				sending: "The role models are on their way.",
				sent: "Got the role models.",
				failed: `Did not get the role models: ${detail}`,
				unknown: `It is not known whether the role models arrived. ${detail}`.trim(),
			})[state],
	},
});
