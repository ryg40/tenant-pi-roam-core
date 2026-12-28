// The page's texts, and how it writes a length of time.

import type { MessagesOf, Translator } from "@earendil-works/pi-roam/v1";
import type { Why } from "./own.ts";
import type { NotSaved, SaveRefused } from "./page-lists.ts";
import { hcWindowPlugin } from "./plugin.ts";
import type { TeamTab } from "./team.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const NOBODY: { readonly [tab in TeamTab]: string } = {
	coordinator: "No coordinator in this space",
	scouts: "No scouts or researchers now",
	workers: "No workers now",
	reviewers: "No reviewers now",
	other: "No other terminals now",
};

const NOT_ARRANGED: { readonly [why in Why]: string } = {
	lost: "The change was not saved: there is no link to hc.",
	unknown: "hc did not answer. The change may not be saved.",
	gone: "The change was not saved: a view is no longer in this tab.",
	conflict: "The change was not saved: another screen changed the layout at the same time. Try again.",
	refused: "The change was not saved.",
};

const PAGES_NOT_SAVED: { readonly [why in NotSaved]: string } = {
	fixed: "Not saved: the administrator of this Pi sets these pages.",
	fault: "Not saved: tenant.hc-window.json has a fault. Correct it first.",
	comment: "Not saved: tenant.hc-window.json has a comment inside “pages”. Move the comment out of there first.",
	unwritable: "Not saved: the file could not be written.",
	unread: "The file was written, but Pi cannot use it.",
};

/** The plugin's texts. */
export const messages = hcWindowPlugin.messages({
	en: {
		title: "Window",
		open: "Window of hc",
		"needs-you": "Needs you",
		done: "Done, not seen",
		working: "Working",
		idle: "Idle",
		shell: "Shell",
		stateOld: "State not known now",
		needYou: (count: number) => (count === 1 ? "1 needs you" : `${count} need you`),
		toLookAt: (count: number) => `${count} to look at`,
		spaces: "Spaces and agents",
		railSpaces: "Spaces",
		overview: "Overview",
		overviewNeeds: (count: number) =>
			`Overview: ${count === 1 ? "1 agent needs you" : `${count} agents need you`}. Go to the first one.`,
		overviewAgents: "Overview: open the page of all agents",
		overviewNone: "Overview: no agent needs you now",
		blocks: "Blocks of the rail",
		prompts: "Prompts",
		quota: "Quota",
		hosts: "Hosts",
		agents: "Agents",
		newSpace: "New terminal or agent…",
		newOn: (machine: string) => `New space on ${machine}…`,
		thisComputer: "This computer",
		commandr: "Commandr",
		notFound: "not found",
		commandrNone: "No space with the name commandr on a connected machine",
		commandrStart: "Open the start page: the agent has to start in a folder with the name commandr.",
		coordinatorSet: (name: string) => `Coordinator: ${name}`,
		detached: "(detached)",
		ahead: (count: number) => `${count} ahead`,
		behind: (count: number) => `${count} behind`,
		terminalsOf: (space: string, count: number) =>
			`${count === 1 ? "1 terminal" : `${count} terminals`} in ${space}: show or hide`,
		loose: "In no space",
		none: "No terminals",
		noneWhat: "hc has no live terminal now.",
		closedView: "View closed. A click opens it.",
		pinned: "Pinned",
		foldMachine: (machine: string) => `Spaces of ${machine}`,
		moveSpace: (space: string) => `Move ${space}`,
		moveSpaceWhat: "Drag to move, or use the up and down arrow keys",
		spaceMoved: (at: { readonly space: string; readonly place: number; readonly count: number }) =>
			`${at.space}: ${at.place} of ${at.count}`,
		tabs: "Tabs of the space",
		pages: "Pages",
		roamPages: "Roam",
		servrPages: "Servr",
		otherPages: "Other",
		editPages: "Edit Pages",
		savePages: "Save",
		discardPages: "Discard Changes",
		inactivePages: "Inactive",
		noActivePages: "No active pages",
		noSectionPages: "No pages",
		noInactivePages: "No inactive pages",
		activate: (page: string) => `Show ${page} in the menu`,
		deactivate: (page: string) => `Take ${page} out of the menu`,
		movePage: (page: string) => `Move ${page}`,
		movePageWhat: "Drag to move, or use the up and down arrow keys",
		pageMoved: (at: {
			readonly page: string;
			readonly list: string;
			readonly place: number;
			readonly count: number;
		}) => `${at.page}: ${at.list}, ${at.place} of ${at.count}`,
		pagesFixed: "The administrator of this Pi sets these pages.",
		pagesFault: (fault: string) =>
			`tenant.hc-window.json has a fault (${fault}). The last good order shows, or all pages.`,
		pagesUnknown: "The saved order could not be read. All pages show.",
		pagesOffline: "No connection to Pi. Save when it is back.",
		pagesNotSaved: ({ why, detail }: SaveRefused) =>
			detail === "" ? PAGES_NOT_SAVED[why] : `${PAGES_NOT_SAVED[why]} (${detail})`,
		pagesFailed: (error: string) => `Not saved: ${error}`,
		asChat: "Show the chat",
		asTerminal: "Show the terminal",
		allClosed: "All views of this tab are closed",
		allClosedWhat: "The terminals run on.",
		openAll: "Open them",
		notArranged: ({ why, detail }: { readonly why: Why; readonly detail: string }) => {
			const words = detail === "" ? NOT_ARRANGED[why] : `${NOT_ARRANGED[why]} (${detail})`;
			// Without a link nobody knows the layout of now; the notice of the lost link says so.
			return why === "lost" ? words : `${words} The page shows the layout as hc has it.`;
		},
		noKeyboard: "No terminal has the keyboard. Choose one to type in it.",
		noPlugin: (name: string) => `The plugin ${name} is not installed on this Pi`,
		openAlone: "Open on its own",
		pageFailed: "This page stopped with an error. Close it, or open it on its own.",
		closeBeside: "Close the page beside the terminals",
		foldPage: "Fold the page beside the terminals",
		fold: "Fold",
		foldBack: "Fold the page: back to the terminals, team and pages",
		viewsCovered: "The other views are hidden while a page is open over them. Fold or close it first.",
		besideWidth: "Width of the page beside the terminals",
		railWidth: "Width of the left rail",
		rightRailWidth: "Width of the right rail",
		connecting: "Reading the terminals…",
		pageOffline: "No connection to Pi. What you see is old.",
		lost: "No link to hc on this Pi's machine. What you see is old.",
		lostEmpty: "No link to hc on this Pi's machine",
		"no-core": "hc does not run there.",
		ended: "hc ended the link.",
		silent: "hc does not answer.",
		protocol: "hc gave an answer that this plugin cannot read.",
		connected: "connected",
		"machine-connecting": "connecting",
		"needs-login": "needs a login",
		unreachable: "unreachable",
		actions: "Actions for the terminal and its tab",
		actionsFor: (title: string) => `Actions for ${title}`,
		tab: (name: string) => `Tab ${name}`,
		markSeen: "Mark as seen",
		splitRight: "Split right…",
		splitDown: "Split down…",
		moveOrRename: "Move, rename or pin…",
		files: "Files of its folder",
		todos: "To-do list of its folder",
		notes: "Notes",
		closeTerminal: "Close the terminal…",
		renameTab: "Rename the tab…",
		newTab: (space: string) => `New tab in ${space}…`,
		closeTab: "Close the tab…",
		dialogFailed: "This could not be opened. Nothing happened.",
		notTyped: "What you typed for the terminal was not typed. Choose a terminal to type in it.",
		noShell: (why: string) => `${why} What you typed for the new terminal was not typed.`,
		noPlace: "A terminal in no space cannot be split.",
		noTabPlace: "A terminal in no space can have no new tab beside it.",
		swapLarge: "Nothing was swapped: one terminal fills the tab. Show all again first.",
		swapTeam: "Nothing was swapped: the team keeps the order of the starts. Swap in the window.",
		zoomStack: "The coordinators are below each other, and none can fill the tab. Fold the others.",
		notClosed: (why: string) => `${why} No terminal was closed.`,
		team: "Team",
		teamOf: (space: string) => `Team of ${space}`,
		toWindow: "Window",
		toWindowWhat: "Back to the window with the tabs of Herdr",
		chooseSpace: (space: string) => `Space ${space}. Choose another one.`,
		spaceGone: "This space has no terminals now",
		spaceGoneWhat: "Choose another space above. It shows here again when a terminal starts in it.",
		coordinator: "Coordinator",
		scouts: "Scouts and researchers",
		workers: "Workers",
		reviewers: "Reviewers",
		other: "Other",
		nobody: (tab: TeamTab) => NOBODY[tab],
		role: (role: "scout" | "researcher") => (role === "scout" ? "Scout" : "Researcher"),
		nobodyWhat: "An agent shows here when it starts with this role.",
		tookOver: (name: string) => `Took over from ${name}`,
		handedOver: (name: string) => `Handed over to ${name}`,
		startedBy: (name: string) => `Started by ${name}`,
		hasStarted: (name: string) => `Started ${name}`,
		active: "Active",
		endedState: "Ended",
		handoff: "Handoff…",
		handoffWhat: "Opens the role models of this space: a preview, then the command in the coordinator's input line",
		large: (name: string) => `Make ${name} large`,
		small: (name: string) => `Make ${name} small again`,
		openTile: (name: string) => `Open ${name}`,
		foldTile: (name: string) => `Fold ${name}`,
		switchPage: "Switch window and team",
		nextAgent: "Next agent",
		previousAgent: "Previous agent",
		nextNeedsYou: "Next agent that needs you",
		goToTab: "Go to a tab of the space",
		stepTab: "Next or previous tab of the space",
		goToSpace: "Go to a space",
		newRight: "New terminal to the right",
		newBelow: "New terminal below",
		goLeft: "Go to the terminal on the left",
		goDown: "Go to the terminal below",
		goUp: "Go to the terminal above",
		goRight: "Go to the terminal on the right",
		swapLeft: "Swap with the terminal on the left",
		swapDown: "Swap with the terminal below",
		swapUp: "Swap with the terminal above",
		swapRight: "Swap with the terminal on the right",
		zoomView: "Make the terminal in use large, or show all again",
		newTabAtOnce: "New tab with a terminal",
		closeInUse: "Close the terminal in use",
		typeFirstKey: "Type the first key of a sequence into the terminal",
		switchChat: "Switch terminal and chat",
		toggleRail: "Show or hide the spaces",
		rightRail: "Team and pages",
		toggleRightRail: "Show or hide team and pages",
		/** How long, in the largest unit. */
		time: (ms: number) => {
			if (ms < MINUTE) return "<1m";
			if (ms < HOUR) return `${Math.floor(ms / MINUTE)}m`;
			if (ms < DAY) return `${Math.floor(ms / HOUR)}h`;
			return `${Math.floor(ms / DAY)}d`;
		},
	},
});

/** What `useMessages(messages)` gives to write the texts with. */
export type Words = Translator<(typeof messages)["namespace"], MessagesOf<typeof messages>>;
