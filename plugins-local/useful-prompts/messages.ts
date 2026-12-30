// The page's texts.

import type { MessagesOf, Translator } from "@earendil-works/pi-roam/v1";
import type { StarsWanted } from "./filter.ts";
import type { Topic, Weight } from "./groups.ts";
import type { ShowBy } from "./order.ts";
import type { Stars } from "./own.ts";
import type { FindWhy } from "./own-finding.ts";
import { usefulPromptsPlugin } from "./plugin.ts";

/** Each topic, with the line below its title. */
const TOPIC_WORDS: Readonly<Record<Topic, { readonly title: string; readonly line: string }>> = {
	write: { title: "Write and explain", line: "Texts that people read" },
	explore: { title: "Explore an idea", line: "An advisor for a thought, before any work starts" },
	design: { title: "Design and architecture", line: "The shape before the code" },
	understand: { title: "Understand code", line: "How it works, and why it is so" },
	code: { title: "Write code", line: "Rules for the change itself" },
	debug: { title: "Find a cause", line: "From a symptom to its first fault" },
	check: { title: "Check and ship", line: "Prove it, attack it, hand it over" },
	measure: { title: "Measure speed", line: "Numbers that hold" },
	run: { title: "Long and parallel work", line: "Many agents, or a night" },
	steer: { title: "Give a task and steer", line: "Say what you want, and correct it" },
	teach: { title: "Teach your agents", line: "Rules, skills and lessons" },
	resume: { title: "Catch up and take over", line: "Where things stand" },
};

/** Each weight, with the line below its title. */
const WEIGHT_WORDS: Readonly<Record<Weight, { readonly title: string; readonly line: string }>> = {
	light: { title: "Light", line: "It shapes the next answer" },
	medium: { title: "Medium", line: "One agent works on it" },
	heavy: { title: "Heavy", line: "Several agents, or hours" },
};

const STAR_WORDS: Readonly<Record<Stars, string>> = {
	1: "Not for me",
	2: "Sometimes",
	3: "Good",
	4: "One of my best",
};

const WANTED_WORDS: Readonly<Record<StarsWanted, string>> = {
	any: "Any",
	4: "4",
	3: "3 or more",
	2: "2 or more",
	unrated: "Not rated",
};

const SHOW_BY_WORDS: Readonly<Record<ShowBy, string>> = {
	topic: "Topic",
	weight: "Weight",
	stars: "My stars",
	name: "Name",
};

const FIND_WHY: Readonly<Record<FindWhy, string>> = {
	"no-model": "No model is signed in.",
	"other-model": "Another model would answer now, so nothing was sent. Look at its name, and press again.",
	unguarded: "The tools of the session could not be blocked, so nothing was sent to the model.",
	silent: "The model gave no answer.",
	unfit: "The model gave no usable answer.",
	session: "The question could not be asked. The log of Pi says why.",
};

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
		selectMarked: "Useful prompts: select the marked row",
		topic: (topic: Topic) => TOPIC_WORDS[topic].title,
		topicLine: (topic: Topic) => TOPIC_WORDS[topic].line,
		weight: (weight: Weight) => WEIGHT_WORDS[weight].title,
		weightLine: (weight: Weight) => WEIGHT_WORDS[weight].line,
		showByLabel: "Show by",
		showBy: (by: ShowBy) => SHOW_BY_WORDS[by],
		filter: "Filter",
		filterCount: (count: number) => (count === 0 ? "Filter" : `Filter, ${count} on`),
		filterStars: "Stars",
		filterWeight: "Weight",
		filterTopic: "Topic",
		starsWanted: (wanted: StarsWanted) => WANTED_WORDS[wanted],
		clearFilters: "Clear",
		clearFiltersName: "Clear the filters",
		shownOf: ({ shown, all }: { readonly shown: number; readonly all: number }) => `${shown} of ${all}`,
		starsOf: ({ name, stars }: { readonly name: string; readonly stars: Stars | undefined }) =>
			stars === undefined ? `My stars for ${name}: none` : `My stars for ${name}: ${stars}, ${STAR_WORDS[stars]}`,
		star: (stars: Stars) => `${stars}: ${STAR_WORDS[stars]}`,
		starsWord: (stars: Stars) => STAR_WORDS[stars],
		starsHeading: (stars: Stars) => (stars === 1 ? "1 star" : `${stars} stars`),
		unrated: "Not rated",
		save: "Save",
		cancel: "Cancel",
		removeStars: "Remove my stars",
		starsFailed: "Your stars could not be read.",
		selectName: ({ name, at }: { readonly name: string; readonly at: number | undefined }) =>
			at === undefined ? `Select ${name}` : `Select ${name}, number ${at}`,
		selected: (count: number) => `${count} selected`,
		copyTogether: "Copy together",
		together: "The selected prompts",
		copiedTogether: "The selected prompts are copied",
		copiedBuilt: "The text is copied",
		putTogether: (chat: string | undefined) =>
			`Put the selected prompts in the chat${chat === undefined ? "" : ` “${chat}”`}`,
		clearSelection: "Clear",
		clearSelectionName: "Clear the selection",
		goesWellWith: "Goes well with",
		addName: (name: string) => `Add ${name} to the selection`,
		goWellTogether: "Go well together",
		setTip: ({ when, names }: { readonly when: string; readonly names: readonly string[] }) =>
			`${when}: ${names.join(", ")}`,
		builder: "Prompt Builder",
		request: "What an agent should do",
		requestHint: "What do you want an agent to do?",
		findPrompts: "Find prompts",
		findStop: "Stop",
		findWorking: "Looking for prompts that fit…",
		findStopped: "Stopped.",
		findLost: "The answer did not come. Press again.",
		findNone: "None fits.",
		findNoneKept: "None fits. Your list stays as it is.",
		findWhy: (why: FindWhy) => FIND_WHY[why],
		findBusy: "Another question of yours is at work.",
		findBeside: "You changed the list since. The model chose:",
		findTake: "Take these",
		findNotThere: "“Find prompts” is not there now. You can choose prompts by hand.",
		findReading: "Looking for a model…",
		findNoModel: "“Find prompts” needs a model, and none is signed in.",
		findModel: ({ name, provider }: { readonly name: string; readonly provider: string }) =>
			`Answers: ${name}, ${provider}. Your words, your stars and the texts of up to six prompts go there.`,
		findNoLight: "No light model is signed in, so it is the model of new sessions.",
		findChange: "Change",
		findChangeEnd: "Close",
		findChangeName: "Change the model that finds prompts",
		findUsual: "Use the usual model",
		findTickUse: "Answer without tools",
		moveUp: (name: string) => `Move ${name} up`,
		moveDown: (name: string) => `Move ${name} down`,
		removeName: (name: string) => `Remove ${name}`,
		seeText: "See the text",
		hideText: "Hide the text",
		seen: "The text as it leaves",
		size: ({ characters, kilobytes }: { readonly characters: number; readonly kilobytes: string }) =>
			`${characters} characters, ${kilobytes} KB`,
		putBuilt: (chat: string | undefined) => `Put the text in the chat${chat === undefined ? "" : ` “${chat}”`}`,
		send: "Send",
		sendTo: (space: string) => `Send to ${space}`,
		sendWhere: "Who gets it",
		sendChoose: "Choose a space",
		sending: "Sending…",
		/** About a text that does not stand there any more. */
		saidBefore: (words: string) => `Your earlier text: ${words}`,
		loading: "Reading the prompts…",
		failed: "The prompts could not be read.",
		again: "Try again",
		nothing: "Nothing has these words",
		nothingLeft: "The filters hide all of them",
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
		toCopy: "The text to copy",
		textOf: (name: string) => `Text of ${name}`,
		copyCard: "Copy the whole card",
		adapted: "Adapted to work with any agent.",
		showOriginal: "Show the original",
		showAdapted: "Show the adapted text",
		change: "You can change the text before you copy it. The change stays until you load the page again.",
		undoChange: "Undo my change",
		changed: "Changed",
		original: "Original",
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
