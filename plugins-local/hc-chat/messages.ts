// The page's texts.

import { formatBytes, formatTime, type MessagesOf, type Translator } from "@earendil-works/pi-roam/v1";
import { hcChatPlugin } from "./plugin.ts";
import type { Action, Work } from "./steps.ts";

const CLOCK: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" };
const EXACT: Intl.DateTimeFormatOptions = { ...CLOCK, second: "2-digit" };
const DATED: Intl.DateTimeFormatOptions = { ...CLOCK, day: "numeric", month: "short" };

/** A time span in its largest unit: `12s`, `3m`, `5h`, `2d`. */
function spanText(ms: number): string {
	const seconds = Math.max(1, Math.round(ms / 1000));
	if (seconds < 60) return `${seconds}s`;
	const minutes = Math.floor(seconds / 60);
	if (minutes < 60) return `${minutes}m`;
	const hours = Math.floor(minutes / 60);
	return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
}

/** The verb of a step while it runs, when it is done, and when it failed or has no result. */
const VERBS = {
	edit: { running: "Changing", done: "Changed", open: "Change" },
	run: { running: "Running", done: "Ran", open: "Run" },
	read: { running: "Reading", done: "Read", open: "Read" },
	search: { running: "Searching", done: "Searched", open: "Search" },
	other: { running: "Running", done: "", open: "" },
} as const satisfies Record<Action, Record<"running" | "done" | "open", string>>;

const counted = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

function workText({ action, count }: Work, alone: boolean): string {
	switch (action) {
		case "edit":
			return `changed ${counted(count, "file")}`;
		case "run":
			return `ran ${counted(count, "command")}`;
		case "read":
			return `read ${counted(count, "file")}`;
		case "search":
			return `searched ${counted(count, "time")}`;
		case "other":
			return `took ${counted(count, alone ? "step" : "other step")}`;
		case "think":
			return "thought";
	}
}

/** The plugin's texts. */
export const messages = hcChatPlugin.messages({
	en: {
		title: "Commandr",
		openInBrowser: "Open in the browser",
		open: "Commandr: chat with the agents of hc",
		inbox: "Inbox",
		allChats: "Back to inbox",
		openConversations: "Open conversations",
		closeConversations: "Close conversations",
		foldRail: "Fold rail",
		expandRail: "Expand rail",
		filterConversations: "Filter conversations",
		oldestWaiting: "Oldest waiting",
		waitingPanesCount: (count: number) => (count === 1 ? "1 waiting pane" : `${count} waiting panes`),
		refreshList: "Refresh list",
		refreshing: "Refreshing",
		retry: "Retry",
		noMatches: "No matches.",
		noActiveAgents: "No active agent terminals.",
		noSpace: "Other",
		remotePrefix: (machine: string) => `Remote · ${machine}`,
		waitingMeta: (count: number) => `${count} waiting`,
		waitingShort: (count: number) => `${count} wait`,
		paneCount: (count: number) => (count === 1 ? "1 pane" : `${count} panes`),
		coordinatorCount: (count: number) => (count === 1 ? "1 coordinator" : `${count} coordinators`),
		railOpen: "OPEN",
		openThread: "Open thread",
		listAgo: (ms: number) => {
			const seconds = Math.max(0, Math.floor(ms / 1000));
			return seconds < 60 ? `${seconds}s ago` : `${spanText(ms)} ago`;
		},
		copyAddress: "Copy address",
		copyMarkdown: "Copy Markdown",
		copyFailed: "Copy failed. Select the text to copy it.",
		endedTexts: "Not sent, chat ended",
		endedText: (who: string) => `Text for ${who}`,
		endedUnsure: "It is not known if this message went in.",
		endedPicture: "A picture without a text.",
		keptInList: "What you did not send is in the list of chats, under “Not sent, chat ended”.",
		unsentAnswers: "Kept answers",
		answerNotSent: "Not sent",
		answerNotSentFor: (address: string) => `${address} · Not sent`,
		answerNotKnown: "Not known if this went in. Look in the terminal.",
		answerNotKnownFor: (address: string) => `${address} · Not known if this went in. Look in the terminal.`,
		copyText: "Copy",
		noClipboard: "The browser did not copy it. The text is selected: copy it with the keys or the menu.",
		noCommandr: "No Commandr runs. Its chat shows here when it does.",
		twoCommandrs: "More than one Commandr runs. Choose one.",
		commandrRuns: "Commandr runs now.",
		commandrLeft: "Commandr is not in this terminal. What you wrote here stays here.",
		commandrLeftIdle: "Commandr is not in this terminal.",
		commandrGone: "This terminal is gone. Copy your text before you leave it.",
		commandrGoneIdle: "This terminal is gone.",
		commandrGonePicture: "This terminal is gone. What you left for it has no text.",
		dropsPictures: (count: number) =>
			count === 1 ? "“Drop it” drops a picture too." : `“Drop it” drops ${count} pictures too.`,
		openCommandr: "Open the new Commandr",
		tookOver: (name: string) => `${name} took over.`,
		openNewChat: "Open the new chat",
		takeAlong: "Take it along",
		draftChanged: "The text changed. Nothing was copied.",
		reading: "Reading the agents…",
		noList: "Cannot read the pane list",
		offline: "There is no connection to Pi.",
		messages: "Messages",
		noneWhat: "No terminal of hc runs an agent now.",
		listOf: (at: number) => `List updated (${formatTime(at, EXACT)})`,
		listOld: (at: number) => `List check failed (${formatTime(at, EXACT)}). Showing a stale list.`,
		pageOffline: "No connection to Pi. What you see is from before.",
		notRead: "The chat cannot be read",
		connecting: "Connecting",
		live: "Live",
		disconnected: "Disconnected",
		lost: "The link to this chat is lost. What you see is from before. It is read again by itself.",
		lostEmpty: "This chat cannot be read now. It is tried again by itself.",
		ended: "The terminal ended. What you see is the end of its chat.",
		agentAway: "No agent with a chat runs in this terminal now. What you see is from before.",
		awayState: "Not running",
		endedState: "Ended",
		again: "Read again",
		"state.blocked": "Waiting",
		"state.working": "Working",
		"state.idle": "Idle",
		"state.done": "Done, not seen",
		"state.error": "Error",
		"state.unknown": "Unknown",
		"tag.question": "WAIT",
		"tag.permission": "PERM",
		"tag.auth": "AUTH",
		"tag.working": "RUN",
		"tag.error": "ERR",
		"tag.done": "DONE",
		"tag.idle": "Idle",
		"tag.unknown": "",
		"waits.question": "Waits for an answer",
		"waits.permission": "Waits for a permission",
		"waits.auth": "Waits for a login",
		"waits.": "Waits for you",
		asksYou: "Asks you",
		questionsCount: (count: number) => `${count} questions`,
		pickOneOrMore: "Pick one or more options.",
		permissionBadge: "Permission",
		loginBadge: "Login",
		loginInTerminal: "Complete the login in the terminal.",
		inTerminal: "You cannot answer here. Answer it in the terminal.",
		moreInTerminal: "The terminal can have more choices.",
		sendCommand: "Commandr: send the message",
		message: "Message",
		messageHint: "Message…",
		sendKeyHint: "Enter sends. Shift+Enter adds a line.",
		send: "Send",
		model: "Change model",
		level: "Thinking level",
		sendAfter: "Send after this turn",
		held: "Sends after this turn while this chat is open. Close it and the message waits until you reopen it.",
		editHeld: "Edit",
		stop: "Stop",
		sending: "Sending…",
		delivered: "Delivered.",
		notSent: (why: string) => `Not sent. ${why}`,
		noRoom: "The browser has no room to keep this message.",
		unsure: (why: string) =>
			`It is not known if this message went in. ${why} Look in the chat or the terminal before you send it again.`,
		/** The box has another text now, or none. */
		unsettled: (text: string) => `That message was: ${text}`,
		commandWaits: "A command to this agent is still on its way.",
		offered: "A text from another page waits. It goes into the box when this message is settled.",
		/** What came of a text for the box of the chat with this name. It stays on the page, so it tells what happened then. */
		"box.put": (chat: string) => `Put into the message box of “${chat}”. You send it there.`,
		"box.added": (chat: string) =>
			`Put into the message box of “${chat}”, below the text that was there. You send it there.`,
		"box.there": (chat: string) => `Nothing added: it stood in the message box of “${chat}” already.`,
		"box.refused": ({ chat, why }: { readonly chat: string; readonly why: string }) =>
			`Not put in the chat “${chat}”. ${why}`,
		"box.none": "No chat was open on this page. Open one first.",
		"box.empty": "The text was empty.",
		"box.unsettled": "A message there was on its way, or it was not known if it went in.",
		"box.noRoom": "The browser had no room to keep the text.",
		"box.otherTerminal": "The box had a text for another terminal with the same address.",
		"box.unread": "This page had not read the chat, or could not read it.",
		"box.ended": "Its terminal ended.",
		"box.noAgent": "No agent ran in its terminal.",
		"box.noList": "The agents could not be read.",
		"box.offline": "There was no connection to Pi.",
		"box.readOnly": "This chat took no text.",
		"box.wasReadOnly": "It took no text when this page showed it. Open it to look again.",
		"box.blocked": "The agent waited for an answer from you.",
		/** What came of a text that another plugin sent to the coordinator of the space with this name. */
		"to.sent": (space: string) => `Sent to “${space}”.`,
		"to.refused": ({ space, why }: { readonly space: string; readonly why: string }) =>
			`Not sent to “${space}”. ${why}`,
		"to.unknown": ({ space, why }: { readonly space: string; readonly why: string }) =>
			`It is not known if the message reached “${space}”. ${why} Look in the chat or the terminal before you send it again.`,
		/** Why a coordinator takes no message now. */
		"to.empty": "The text is empty.",
		"to.offline": "There is no connection to Pi.",
		"to.notRead": "Its chat cannot be read now.",
		"to.gone": "The list of agents has no coordinator with this address now, or it cannot be read.",
		"to.ended": "Its terminal ended.",
		"to.unsettled": "A message there is on its way, or it is not known if it went in. Look in its chat.",
		"to.written": "A text of yours that is not sent stands in its chat. Send it or take it away first.",
		sendAgain: "Send again",
		takeBack: "Put it in the box",
		drop: "Drop it",
		answerFirst: "The agent waits for you. Answer that first.",
		notStopped: (why: string) => `The turn can still run. ${why}`,
		// An agent can put the prompt of a turn that was stopped before any answer back into its own input.
		stopped:
			"Stopped. If the agent had not answered yet, its own input can hold your message again, and the next one is added to it. Look in the terminal first.",
		stopUnclear: "The stop key went out. It is not known if the turn stopped.",
		allow: "Allow",
		deny: "Deny",
		sendAnswer: "Send answer",
		other: "Other",
		otherOptional: "Other (optional)",
		otherAnswer: "Other answer",
		answered: "The agent took the answer.",
		/** `why` is `""` when nobody knows a cause. */
		answerUnsure: (why: string) =>
			`It is not known if the answer went in. ${why === "" ? "" : `${why} `}Look in the terminal.`,
		lastAnswer: (text: string) => `Your last answer: ${text}`,
		lastAnswerFor: (address: string, text: string) => `Your last answer to ${address}: ${text}`,
		dismiss: "Close",
		"why.waits": "An earlier command to this agent was still on its way.",
		"why.not_live": "The chat was not live at that moment.",
		"why.guessed": "This chat is a guess.",
		"why.read_only": "This chat takes no text.",
		"why.other_session": "The agent has another session now.",
		"why.other_turn": "Another turn runs now.",
		"why.gone": "The request is gone or has changed.",
		"why.too_long": "The text is too long.",
		"why.lost": "The link was lost before the answer came.",
		"why.silent": "The chat engine gave no answer in time.",
		"write.guessed": "Read only. The bridge could not confirm the session.",
		"write.no_record":
			"Read only: the agent in the terminal does not name this chat now. Go on in the terminal. A Pi can name its chat again when it has finished and you write your next prompt there, or type /reload.",
		/** For a Pi, in place of the two before. `+` is the button of `tenant.hc-start` in the title bar. */
		"write.unnamed_pi":
			"Read only: this Pi does not name its chat. Use the terminal now, and start the next Pi with +.",
		"write.no_session_file": "Read only. Send the first prompt in the terminal.",
		"write.unsupported_agent": "Read only. The bridge does not support this agent.",
		"write.other_machine": "Read only. The terminal is on another machine.",
		terminal: "Screen",
		openTerminal: "Open the terminal",
		paneChip: "pane",
		fromHc: (who: string) => `From hc · ${who}`,
		guessed: "The terminal does not name its session. This chat is a guess and can be of another agent.",
		empty: "No messages yet",
		earlier: "Show earlier messages",
		handoff: (from: string, to: string) => `${from} handed over to ${to}`,
		priorMissing: "The earlier chat file is missing or can't be read.",
		priorRemote: "The earlier chat is on another machine.",
		notShown: (turns: number) => `Earlier turns not shown: ${turns}`,
		toEnd: "Go to the end",
		/** When a message was written: the time, with the day when it is not today. */
		today: (at: number) => formatTime(at, CLOCK),
		dated: (at: number) => formatTime(at, DATED),
		you: "You",
		showFull: "Show full message",
		showLess: "Show less",
		image: "Picture",
		pictureRemoved: ({ type, bytes }: { readonly type: string; readonly bytes: number }) =>
			`Picture removed (${type.replace(/^image\//, "").toUpperCase()}, ${formatBytes(bytes)})`,
		showImage: "Show the picture large",
		imageLoading: "Reading the picture…",
		imageUnread: "The picture was not read.",
		noImage: "This picture cannot be shown. Its file is gone, or it is no PNG, JPEG, WebP or GIF of at most 5 MB.",
		addImage: "Add a picture",
		takeAway: "Take the picture away",
		imageAdding: "The picture is on its way to Pi. The message waits for it.",
		imageKind: "Not added. Only a PNG, JPEG, WebP or GIF can go with a message.",
		imageLarge: "Not added. The picture is larger than 5 MB.",
		imageSecond: "The second picture was not added. One was on its way already, and a message takes one.",
		imageLost: "Not added. The picture did not reach Pi. Add it again.",
		imageKept: "Not added. The picture did not reach Pi. The box still has it.",
		imageAgain: "Send the picture again",
		changeWaits: "The message waits for your changed picture.",
		sendWithout: "To send without a picture, take it away.",
		imageLeft: "A picture did not reach Pi before this page opened. It is not in this message. Add it again.",
		copied: "Copied",
		step: (action: Action, phase: "running" | "done" | "open", what: string) =>
			`${VERBS[action][phase]} ${what}`.trimStart(),
		/** What a run of `count` steps did. */
		steps: (work: readonly Work[], count: number) => {
			const did = work.map((each) => workText(each, work.length === 1)).join(", ");
			return did === "" ? counted(count, "step") : did[0]!.toUpperCase() + did.slice(1);
		},
		took: (ms: number) => `· ${spanText(ms)}`,
		moreRunning: (count: number) => `and ${count} more`,
		/** How long ago a chat changed, short: it stands at the end of a line. */
		ago: (ms: number) => (ms < 60_000 ? "now" : spanText(ms)),
		thinking: "Thinking",
		failed: "failed",
		noResult: "no result seen",
		noOutput: "No output",
		gone: "This text is gone.",
		cut: "This text is not complete.",
		htmlPage: "Page from the agent",
		htmlNoScripts: "Page from the agent, without its scripts",
		htmlDraw: "Draw the page",
		htmlCode: "Code",
		htmlCopy: "Copy the HTML",
		htmlLarger: "Larger",
		htmlTooMuch: "This page is too large to draw. Here is its code.",
		question: "Question",
		answer: (text: string) => `Answer: ${text}`,
		cancelled: "Cancelled",
		screenAt: (at: number) =>
			`No chat to show. This is the screen of the terminal at ${formatTime(at, EXACT)}, not live.`,
		screenCut: "Only the end of the screen is shown.",
		screenEmpty: "The screen is empty.",
		screenFailed: "There is no chat record, and the screen cannot be read.",
		"problem.silent": "The chat engine gave no answer in time.",
		"problem.ended": "The chat engine ended by itself.",
		"problem.protocol": "The chat engine gave an answer that this plugin cannot read.",
		"problem.other": (text: string) => `The chat engine has a problem: ${text}`,
		"problem.no_terminal": "hc has no such terminal, or it ended.",
		"problem.unsupported_agent": "No agent with a chat runs in this terminal.",
		"problem.other_machine": "This agent runs on another machine, and its chat cannot be read from here.",
		"problem.busy": "Two chats of other machines are open already. At most two are read at once.",
		"problem.no_hc": "The command hc is not on the PATH of the Pi.",
		"problem.no_core": "hc does not run on the Pi's machine.",
		"problem.hc_failed": "hc ended the read.",
		"problem.hc_timeout": "hc did not answer in time.",
		"problem.unsupported": "The chat engine does not run on this system.",
		"problem.read_failed": "The record of this chat cannot be read now.",
	},
});

/** What `useMessages(messages)` gives to write the texts with. */
export type Words = Translator<(typeof messages)["namespace"], MessagesOf<typeof messages>>;
