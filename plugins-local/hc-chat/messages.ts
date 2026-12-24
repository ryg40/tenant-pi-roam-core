// The page's texts.

import { formatTime, type MessagesOf, type Translator } from "@earendil-works/pi-roam/v1";
import { hcChatPlugin } from "./plugin.ts";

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

/** The plugin's texts. */
export const messages = hcChatPlugin.messages({
	en: {
		title: "Commandr",
		open: "Commandr: chat with the agents of hc",
		inbox: "Chats",
		allChats: "All chats",
		noSpace: "No space",
		choose: "Choose an agent",
		chooseWhat: "Its chat shows here.",
		noCommandr: "No Commandr runs. Its chat shows here when it does.",
		twoCommandrs: "More than one Commandr runs. Choose one.",
		commandrLeft: "Commandr is not in this terminal any more. What you wrote here stays here.",
		commandrGone: "This terminal of Commandr is gone. Copy your text before you leave it.",
		commandrGonePicture: "This terminal of Commandr is gone. What you left for it has no text.",
		dropsPictures: (count: number) =>
			count === 1 ? "“Drop it” drops a picture too." : `“Drop it” drops ${count} pictures too.`,
		openCommandr: "Open the new Commandr",
		reading: "Reading the agents…",
		noList: "The agents cannot be read",
		offline: "There is no connection to Pi.",
		messages: "Messages",
		none: "No agents",
		noneWhat: "No terminal of hc has an agent now.",
		listOf: (at: number) => `As of ${formatTime(at, EXACT)}`,
		listOld: (at: number) => `This list is old. It is from ${formatTime(at, EXACT)}.`,
		pageOffline: "No connection to Pi. What you see is from before.",
		notRead: "The chat cannot be read",
		connecting: "Reading the chat…",
		lost: "The link to this chat is lost. What you see is from before. It is read again by itself.",
		lostEmpty: "This chat cannot be read now. It is tried again by itself.",
		ended: "The terminal ended. What you see is the end of its chat.",
		again: "Read again",
		"state.working": "Working",
		"state.idle": "Idle",
		"state.done": "Done, not seen",
		"state.error": "Error",
		"state.unknown": "Status not known",
		"waits.question": "Waits for an answer",
		"waits.permission": "Waits for a permission",
		"waits.auth": "Waits for a login",
		"waits.": "Waits for you",
		inTerminal: "You cannot answer here. Answer it in the terminal.",
		moreInTerminal: "The terminal can have more choices.",
		sendCommand: "Commandr: send the message",
		message: "Message",
		messageHint: "Message. Enter sends it, Shift+Enter adds a line.",
		send: "Send",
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
		sendAnswer: "Send the answer",
		otherAnswer: "Another answer",
		answered: "The agent took the answer.",
		answerUnsure: (why: string) => `It is not known if the answer went in. ${why} Look in the terminal.`,
		lastAnswer: (text: string) => `Your last answer: ${text}`,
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
		"write.guessed": "You cannot write here: nothing proves that this chat is the one of this terminal.",
		"write.no_record": "You cannot write here: the terminal does not name its session.",
		/** For a Pi, in place of the two before. `+` is the button of `tenant.hc-start` in the title bar. */
		"write.unnamed_pi":
			"Read only: this Pi does not name its chat. Use the terminal now, and start the next Pi with +.",
		"write.no_session_file": "Read only: the file of this session is not there. Type your message in the terminal.",
		"write.unsupported_agent": "You cannot write here: this agent has no chat.",
		"write.other_machine": "You cannot write here: the agent runs on another machine.",
		terminal: "Open the terminal",
		guessed: "The terminal does not name its session. This chat is a guess and can be of another agent.",
		empty: "No messages yet",
		earlier: "Show earlier messages",
		notShown: (turns: number) =>
			turns === 1 ? "1 earlier turn is not shown." : `${turns} earlier turns of this session are not shown.`,
		toEnd: "Go to the end",
		/** When a message was written: the time, with the day when it is not today. */
		today: (at: number) => formatTime(at, CLOCK),
		dated: (at: number) => formatTime(at, DATED),
		you: "You",
		image: "Picture",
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
		imageLeft: "A picture did not reach Pi before this page opened. It is not in this message. Add it again.",
		copy: "Copy the answer",
		copied: "Copied",
		notCopied: "Not copied",
		steps: (count: number) => (count === 1 ? "1 step" : `${count} steps`),
		/** The same with how long they took. */
		stepsTook: (count: number, ms: number) => `${count === 1 ? "1 step" : `${count} steps`} in ${spanText(ms)}`,
		/** How long ago a chat changed, short: it stands at the end of a line. */
		ago: (ms: number) => (ms < 60_000 ? "now" : spanText(ms)),
		thinking: "Thinking",
		running: "running",
		failed: "failed",
		noResult: "no result seen",
		noOutput: "No output",
		gone: "This text is gone.",
		cut: "This text is not complete.",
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
