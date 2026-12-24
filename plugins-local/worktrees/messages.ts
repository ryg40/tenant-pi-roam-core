// The page's texts.

import { formatTime, type MessagesOf, type Translator } from "@earendil-works/pi-roam/v1";
import type { Ahead, Blocker, Why } from "./own.ts";
import { worktreesPlugin } from "./plugin.ts";

const CLOCK: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" };

const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

const WHY: Readonly<Record<Why, string>> = {
	"no-folder": "This folder is not on this computer.",
	"no-repository": "This folder is in no Git repository.",
	elsewhere:
		"The Git folder of this checkout is at another place, as the one of a submodule. This page does not serve it.",
	"no-git": "The program git is not there.",
	timeout: "Git took too long.",
	failed: "Git refused it.",
	"cut-off": "Git was stopped before its end. A part of the folder can be gone already: look into it.",
	directory: "The folder for new worktrees cannot be used. Look at tenant.worktrees.json.",
	name: "Git does not take this name for a branch.",
	"branch-there": "Nothing was made: this branch is there already. Choose it as an existing branch.",
	"branch-gone": "Nothing was made: this branch is no longer there.",
	"checked-out": "Nothing was made: a worktree has this branch already.",
	"start-changed": "Nothing was made: the branch has another commit now. Look at the form again.",
	"place-changed": "Nothing was made: the worktree would go to another folder than the one that you saw.",
	"folder-taken": "Nothing was made: this folder is there already.",
	outside: "Nothing was made: a link leads this folder to another place.",
	"branch-only": "Git made the branch, but not the worktree. Choose the branch as an existing one to try again.",
	"not-listed": "Git has no such worktree any more.",
	changed: "Nothing happened: it changed in between.",
	blocked: "Nothing happened: it cannot be removed now.",
	"no-place": "Pi has no place where you can make a session.",
	"other-order": "Nothing happened: this order was used for something else.",
};

const BLOCKERS: Readonly<Record<Blocker["why"], (detail: string) => string>> = {
	main: () => "This is the main checkout of the repository.",
	locked: (detail) => (detail === "" ? "It is locked." : `It is locked: ${detail}`),
	prunable: () => "Its folder is gone. `git worktree prune` takes it off the list.",
	broken: () => "Its folder is not a worktree of this repository, so nothing in it was read.",
	changed: () => "It has changed or new files. Commit them, or take them away.",
	unwatched: (detail) => `Git is told not to look at ${detail}, so a change in it would be lost.`,
	unlisted: (detail) =>
		`Git does not say that ${detail} is there, so it would be lost. Look into it, then move it or delete it.`,
	unfinished: (detail) => `A merge, a rebase or a search is not finished there (${detail}).`,
	loose: (detail) => `Its commits are on no branch and would be lost. Make a branch at ${detail.slice(0, 9)} first.`,
	holds: (detail) => `Another worktree is in this folder: ${detail}`,
	used: () => "Someone works there. End it, or let it work in another folder.",
	"users-unknown": (detail) => `It is not known whether someone works there (${detail}).`,
};

/** The plugin's texts. */
export const messages = worktreesPlugin.messages({
	en: {
		title: "Worktrees",
		open: "Git worktrees of this computer",
		projects: "Projects",
		projectsWhat: "Repositories on this computer in which a terminal, a session or a project works.",
		noProjects: "No projects",
		noProjectsWhat: "Nothing works in a Git repository of this computer now. Open a folder below.",
		linked: (n: number) => (n === 0 ? "no worktree" : count(n, "worktree", "worktrees")),
		folder: "Another folder",
		folderHint: "/path/to/project",
		openFolder: "Open",
		allProjects: "All projects",
		reading: "Reading…",
		pageOffline: "No connection to Pi.",
		old: (at: number) => `This is old. It is from ${formatTime(at, CLOCK)}.`,
		projectsUnknown: (detail: string) => `This list may not be whole (${detail}).`,
		usersUnknown: (detail: string) =>
			`Who works in the folders is not wholly known (${detail}). Until it is, nothing can be removed.`,
		why: (why: Why, detail: string) => (detail === "" ? WHY[why] : `${WHY[why]} (${detail})`),

		main: "main checkout",
		bare: "repository without a checkout",
		detached: (head: string) => (head === "" ? "no commit yet" : `no branch, at ${head.slice(0, 9)}`),
		locked: (reason: string) => (reason === "" ? "locked" : `locked: ${reason}`),
		prunable: "folder is gone",
		clean: "no changes",
		changed: (n: number) => count(n, "changed file", "changed files"),
		changedUnknown: "changes not known",
		ahead: (ahead: Ahead) => {
			switch (ahead.kind) {
				case "count":
					return ahead.count === 0
						? `all commits are in ${ahead.of}`
						: `${count(ahead.count, "commit", "commits")} not in ${ahead.of}`;
				case "alone":
					return "";
				case "unknown":
					return "commits not known";
			}
		},
		users: (n: number) => `${n} at work`,
		userTerminal: (name: string, address: string) => (name === "" ? address : `${name} (${address})`),
		userSession: (name: string) => (name === "" ? "A private session of another person" : `Session “${name}”`),

		copied: "Copied",
		copyFailed: "Not copied",
		actions: (name: string) => `Actions for ${name}`,
		atWork: "At work there",
		copy: "Copy the folder",
		startThere: "Start an agent or a program",
		filesThere: "Files and changes, by terminal",
		terminalOf: (name: string) => `Terminal ${name}`,
		session: "New Pi session here",
		remove: "Remove the worktree",
		removeTitle: (name: string) => `Remove the worktree ${name}?`,
		removeNot: "It cannot be removed",
		removeWhat: "Git deletes this folder.",
		branchStays: (branch: string) => `The branch ${branch} stays.`,
		noBranchStays: "It is on no branch. Its commit is also on a branch or a tag, so it stays.",
		files: (n: number) => count(n, "changed or new file", "changed or new files"),
		ignored: (n: number) =>
			`${count(n, "entry", "entries")} that Git ignores ${n === 1 ? "goes" : "go"} away with it, with all that is inside`,
		more: (n: number) => `and ${n} more`,
		notWhole: "The removal did not end well",
		leftOver:
			"Git took the worktree off its list, but the folder is still there. This page does not show it any more.",
		endedBadly: "The worktree and its folder are gone, but Git ended with an error.",
		gitSaid: (detail: string) => `Git said: ${detail}`,
		again: "Nothing happened: the worktree changed since you saw it. This is how it is now.",
		close: "Close",
		cancel: "Cancel",

		newWorktree: "New worktree",
		branch: "Branch",
		newBranch: "New branch",
		existingBranch: "Existing branch",
		branchName: "Name of the branch",
		branchHint: "topic/name",
		start: "Starts at",
		startMain: (branch: string) => `Main checkout (${branch})`,
		choose: "Choose a branch",
		noFree: "Each local branch has a worktree.",
		moreBranches: "Only the 200 newest branches are listed.",
		goesTo: "Folder",
		noPlace: "The configuration names no folder for new worktrees. Look at tenant.worktrees.json.",
		hook: "Git runs the repository's hook post-checkout and its filters, as in Herdr.",
		make: "Make the worktree",
		made: (path: string) => `The worktree is there: ${path}`,
		warned: (detail: string) => `Git ended with an error, maybe of a hook: ${detail}`,
		show: "What to do there",

		noAnswer: "No answer came, so it is not known whether it happened. Ask again: it never happens twice.",
		askAgain: "Ask again",
		leave: "Leave it",
		blocker: ({ why, detail }: Blocker) => BLOCKERS[why](detail),
	},
});

/** Says the plugin's texts in the reader's language. */
export type Words = Translator<(typeof messages)["namespace"], MessagesOf<typeof messages>>;
