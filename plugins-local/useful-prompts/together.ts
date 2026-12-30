// Several entries as one text, and what goes well with the ones that are selected.

import { type Copyable, type Entry, type Library, shortName } from "./library.ts";

/** How many entries the bar offers. */
const OFFERED = 3;

/** A text with its title, as a person has it now. */
export type TextPart = { readonly title: string; readonly text: string };

/** The request of a person with the texts of `parts` below it. Without a request it is `togetherOf`. */
export function builtOf(request: string, parts: readonly TextPart[]): string {
	const words = request.trim();
	if (words === "") return togetherOf(parts);
	if (parts.length === 0) return words;
	const line =
		parts.length === 1 ? "Use this prompt for it." : `Use these ${parts.length} prompts for it, in this order.`;
	return [words, line, ...sectionsOf(parts)].join("\n\n");
}

/** The texts as one, each below its place and its title; one text alone stays as it is. */
export function togetherOf(parts: readonly TextPart[]): string {
	const [first, ...more] = parts;
	if (first === undefined) return "";
	if (more.length === 0) return first.text;
	return [`Follow these ${parts.length} prompts together, in this order.`, ...sectionsOf(parts)].join("\n\n");
}

const sectionsOf = (parts: readonly TextPart[]) =>
	parts.map(
		({ title, text }, at) => `===== ${at + 1}. ${shortName(title)} =====\n\n${text.replace(/^\n+|\n+$/g, "")}`,
	);

/** What goes well with the entries `selected`: first the ones that one of `texts`, their chosen texts, names, then the others of their sets. */
export function goesWellWith(
	selected: readonly string[],
	texts: readonly Copyable[],
	{ entries, sets }: Library,
): readonly Entry[] {
	const have = new Set(selected);
	const named = texts.flatMap(({ needs }) => needs.prompts);
	const beside = sets.filter(({ names }) => names.some((name) => have.has(name))).flatMap(({ names }) => names);
	return [...new Set([...named, ...beside])]
		.filter((name) => !have.has(name))
		.flatMap((name) => entries.find((entry) => entry.name === name) ?? [])
		.slice(0, OFFERED);
}
