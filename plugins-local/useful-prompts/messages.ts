// The page's texts.

import type { MessagesOf, Translator } from "@earendil-works/pi-roam/v1";
import { usefulPromptsPlugin } from "./plugin.ts";

/** The plugin's texts. */
export const messages = usefulPromptsPlugin.messages({
	en: {
		title: "Useful prompts",
		open: "Open the useful prompts",
		intro: "Find a prompt by what you want to happen. Copy it, and paste it into a message to an agent. A concept is one idea with a short prompt to fill in.",
		groups: "What the list shows",
		all: "All",
		prompts: "Prompts",
		concepts: "Concepts",
		concept: "Concept",
		search: "What do you want?",
		find: "Find a useful prompt",
		next: "Useful prompts: next row",
		previous: "Useful prompts: row before",
		copyMarked: "Useful prompts: copy the marked row",
		showMarked: "Useful prompts: show the text of the marked row",
		clear: "Useful prompts: empty the search",
		loading: "Reading the prompts…",
		failed: "The prompts could not be read.",
		again: "Try again",
		nothing: "Nothing has these words",
		copy: "Copy",
		copyName: (name: string) => `Copy ${name}`,
		copied: "Copied",
		copiedName: (name: string) => `${name} is copied`,
		put: "Put it in the chat",
		/** With the name of the chat, when there is one. */
		putIn: (chat: string | undefined) =>
			chat === undefined ? "Put it in the chat" : `Put it in the chat “${chat}”. It is not sent.`,
		putName: ({ name, chat }: { readonly name: string; readonly chat: string | undefined }) =>
			`Put ${name} in the chat${chat === undefined ? "" : ` “${chat}”`}`,
		asking: "Looking at the chat…",
		copyWithFiles: ({ count, kilobytes }: { readonly count: number; readonly kilobytes: number }) =>
			`Copy with its ${count === 1 ? "file" : `${count} files`} (${kilobytes} KB)`,
		noClipboard: "This page has no clipboard. The text is selected: copy it with the keys.",
		textOf: (name: string) => `Text of ${name}`,
		copyCard: "Copy the whole card",
		adapted: "Adapted to work with any agent.",
		showOriginal: "Show the original",
		showAdapted: "Show the adapted text",
		change: "You can change the text before you copy it. The change is not kept.",
		alone: "Works alone",
		names: ({ names, more }: { readonly names: readonly string[]; readonly more: number }) =>
			`names ${names.join(", ")}${more > 0 ? ` and ${more} more` : ""}`,
		hasFiles: (count: number) => (count === 1 ? "has 1 more file" : `has ${count} more files`),
		tooManyFiles: "The files are too many to copy: see the source.",
		cursor: "written for Cursor",
		subagents: "starts other agents",
		uses: (names: readonly string[]) => `uses ${names.join(", ")}`,
		marked: ({ name, at, of }: { readonly name: string; readonly at: number; readonly of: number }) =>
			`${name}, ${at} of ${of}`,
		source: "Source",
		from: "The texts are from",
		licence: ({ licence, commit }: { readonly licence: string; readonly commit: string }) =>
			`${licence}, commit ${commit.slice(0, 10)}`,
	},
});

/** Writes one of the texts. */
export type Words = Translator<(typeof messages)["namespace"], MessagesOf<typeof messages>>;
