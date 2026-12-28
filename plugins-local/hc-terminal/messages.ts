// The page's texts.

import type { MessagesOf, Translator } from "@earendil-works/pi-roam/v1";
import { hcTerminalPlugin } from "./plugin.ts";

/** The plugin's texts. */
export const messages = hcTerminalPlugin.messages({
	en: {
		title: "Terminal",
		open: "Terminals of hc",
		pick: "Terminals of hc",
		all: "All terminals",
		none: "No live terminals",
		noneWhat: "hc has no live terminal now.",
		reading: "Reading the terminals…",
		noLink: "No link to hc on this Pi's machine",
		input: "Terminal input",
		pageLost:
			"No connection to Pi. Keys go nowhere until it is back. What you typed in the last seconds before the loss can still run then.",
		linkLost:
			"No link to the terminal. Keys go nowhere until it is back. What you typed in the last seconds before the loss can still run then.",
		cutOff:
			"What you typed last may not have arrived, or not all of it. The terminal takes no more input until you press in it. Look at its input line before you go on.",
		"no-core": "hc does not run on this Pi's machine.",
		ended: "hc ended the link.",
		silent: "hc or the machine does not answer.",
		protocol: "hc gave an answer that this plugin cannot read.",
		machine: "hc cannot reach the machine.",
		programEnded: "The program has ended.",
		programEndedCode: (code: number) => `The program has ended with code ${code}.`,
		gone: "hc knows no terminal at this address.",
		again: "Attach again",
		copy: "Copy",
		copied: "Copied",
		copyRefused: "The browser does not let the page write to the clipboard.",
		copyBlockedUnfocused: "Not copied: this terminal does not have the focus.",
		copyBlockedHidden: "Not copied: the page is hidden.",
		copyBlockedLarge: "Not copied: the text is larger than 1 MB.",
		copySelectOn: "Copy selected terminal text: turn on",
		copySelectOff: "Copy selected terminal text: turn off",
		paste: "Paste",
		pasteKey: "The browser does not let the page read the clipboard. Paste with Ctrl+Shift+V, Shift+Insert or Cmd+V.",
		pasteTouch: "The browser does not let the page read the clipboard. Hold a finger on the terminal, then Paste.",
		linkClickWeb: "Click with Ctrl, Shift or Cmd to open in a new tab",
		linkClickFile: "Click with Ctrl, Shift or Cmd to open the file in a new tab",
		linkWeb: "Link in the terminal",
		linkFile: "File of the terminal's folder",
		linkKind: "Does not open: only http and https addresses open.",
		linkHides: "Does not open: its text or its user name shows another host than its target.",
		linkOpen: "Open",
		linkClose: "Close",
		dropHere: "Drop the files to store them for the terminal. Their paths are typed, without Enter.",
		dismiss: "Close",
		sending: (at: number, of: number) => (of === 1 ? "Sending the file…" : `Sending file ${at} of ${of}…`),
		typed: (count: number) =>
			count === 1
				? "The file is stored, and its path is typed."
				: `${count} files are stored, and their paths are typed.`,
		readingClipboard: "Waiting for the clipboard. The browser may ask you first.",
		typedWaits: "What you type waits until then.",
		cancel: "Cancel",
		untyped: "Stored, but not typed: the terminal took no input. The paths:",
		missed: "The files that came during the last upload are not stored. Send them again.",
		notSent_gone: "Not stored: the terminal has ended.",
		notSent_machine: "Not stored: hc does not reach the machine of the terminal.",
		notSent_refused: "Not stored: hc on the terminal's machine did not take the file.",
		notSent_unlinked: "Not stored: no link to hc.",
		notSent_folder: "A folder cannot be sent. Drop its files.",
		notSent_many: (most: number) => `Too many files. Send at most ${most} at a time.`,
		notSent_large: (megabytes: number) => `Too large. A file can have at most ${megabytes} MB.`,
		notSent_empty: "The file is empty.",
		notSent_offline: "The terminal takes no input now, so no file is sent.",
		notSent_cancelled: "Its path is not typed: the upload was cancelled, or the link was lost.",
		notSent_lost: "Not stored: the file did not get to Pi. Try again.",
		measureOn: "Measure the speed of the terminals: turn on",
		measureOff: "Measure the speed of the terminals: turn off",
		keys: "Terminal keys",
		ctrl: "Ctrl",
		alt: "Alt",
		esc: "Esc",
		tabKey: "Tab",
		shiftTab: "Shift+Tab",
		left: "Left",
		up: "Up",
		down: "Down",
		right: "Right",
	},
});

/** What `useMessages(messages)` gives to write the texts with. */
export type Words = Translator<(typeof messages)["namespace"], MessagesOf<typeof messages>>;
