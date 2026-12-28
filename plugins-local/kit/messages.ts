// The texts that people see. Prompts and refusals for an agent are plain English beside their code.

import type { MessagesOf, Translator } from "@earendil-works/pi-roam/v1";
import type { Source } from "./own.ts";
import { kitPlugin } from "./plugin.ts";

/** The plugin's texts. */
export const messages = kitPlugin.messages({
	en: {
		title: "Owner's kit",
		hidden: "Disabled here: agents here and below get only the command rules.",
		tickRead: "See the switches",
		tickUse: "Use the kit",
		tickEdit: "Change the switches",
		note: "Agents get these only while nobody but owners can reach their session. One guest in this Pi takes them from each session that is not Private. The command rules apply in every session and have no switch.",
		language: "Language rules",
		languageLine: "Answers in plain language (ISO 24495-1:2023)",
		report: "Report form",
		reportLine: "The form of a report to a person",
		skills: "Skills",
		skillsLine: "The skills of tenant-pi that Pi does not list itself",
		memory: "Memory",
		memoryLine: "Search and read the notes of earlier work, without a change to them",
		sources: "Sources",
		checking: "Checking the sources",
		check: "Check again",
		source: (source: Source) =>
			({
				rules: "Command rules",
				language: "Language rules",
				report: "Report form",
				skills: "Skills",
				memory: "Memory",
			})[source],
		ready: "Ready",
		readyCount: (count: number) => `Ready, ${count} found`,
		failed: (why: string) => `Not available: ${why}`,
		rulesFailed: (why: string) => `Not available: ${why}. No agent can run a command.`,
	},
});

/** What `useMessages(messages)` gives to write the texts with. */
export type Words = Translator<(typeof messages)["namespace"], MessagesOf<typeof messages>>;
