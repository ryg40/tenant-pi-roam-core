// The entries that the page shows, as `import.mjs` writes them into `prompts.json`, and what the page reads out of one.

import type { Topic, Weight } from "./groups.ts";

/** What a text names that is not in it (`needs.mjs`). */
export type Needs = {
	/** Other prompts of this list, by name. */
	readonly prompts: readonly string[];
	/** Skills and playbooks that are not in this list. */
	readonly skills: readonly string[];
	readonly files: readonly string[];
	readonly programs: readonly string[];
	/** Tools or folders of Cursor, for which the texts were written. */
	readonly cursor: boolean;
	/** The agent has to start other agents. */
	readonly subagents: boolean;
	/** Code in the text that the import does not know. */
	readonly unknown: readonly string[];
};

/** A text to copy. */
export type Copyable = {
	readonly text: string;
	readonly needs: Needs;
	readonly fileCount: number;
	/** Its own files, by their path beside it; `null`: too many to copy. */
	readonly files: readonly { readonly path: string; readonly text: string }[] | null;
};

/** What each entry of the list has. `text` is what "Copy" gives. */
type Common = Copyable & {
	readonly name: string;
	readonly title: string;
	/** One line: what it is for. */
	readonly description: string;
	readonly topic: Topic;
	readonly weight: Weight;
	/** More words that people search it by. They do not show. */
	readonly also: string;
	/** Where it comes from: a path below the folder of the source, for a concept with its heading. */
	readonly source: string;
};

/** A skill as a prompt. `original`: the text of the source, when `text` is adapted to work without its program. */
export type Prompt = Common & { readonly kind: "prompt"; readonly original: Copyable | null };

/** One idea of the guide, with a short prompt to fill in. */
export type Concept = Common & { readonly kind: "concept"; readonly idea: string };

/** One entry of the list. */
export type Entry = Prompt | Concept;

/** Entries that go well together. `names`: in the order in which an agent should take them. */
export type PromptSet = {
	readonly title: string;
	/** One line: when to use it. */
	readonly when: string;
	readonly names: readonly string[];
};

/** All entries, their sets, and where they come from. */
export type Library = {
	readonly source: {
		readonly repository: string;
		readonly folder: string;
		readonly commit: string;
		/** The name of the licence. */
		readonly licence: string;
	};
	readonly sets: readonly PromptSet[];
	readonly entries: readonly Entry[];
};

/** A name as the page shows it: the kind of a text says nothing in a short line. */
export function shortName(title: string): string {
	return title.replace(/^principle-/, "");
}

/** What the search reads of an entry: a name too that it does not show, and the idea of a concept. */
export function searchedOf(entry: Entry) {
	const { name, title, also, description, text } = entry;
	return {
		name: `${title} ${name}`,
		also,
		description,
		text: entry.kind === "concept" ? `${entry.idea} ${text}` : text,
	};
}

/** Whether a text needs nothing that is not in it. */
export function worksAlone({ needs, fileCount }: Copyable): boolean {
	const { cursor, subagents, ...names } = needs;
	return fileCount === 0 && !cursor && !subagents && Object.values(names).every((some) => some.length === 0);
}

/** A text with its files below it, each with its name. */
export function withFiles({ text, files }: Copyable): string {
	return [text, ...(files ?? []).map((file) => `\n===== ${file.path} =====\n\n${file.text}`)].join("");
}

/** A concept as a whole, with the prompt as it stands in the field. */
export function cardOf({ title, description, idea }: Concept, prompt: string): string {
	return `# ${title}\n\nWhen to use it: ${description}\n\n${idea}\n\n## Prompt\n\n${prompt}`;
}

/** The page of an entry in the repository that it comes from. */
export function sourceOf({ source }: Entry, { repository, commit, folder }: Library["source"]): string {
	return `${repository}/blob/${commit}/${folder}/${source}`;
}
