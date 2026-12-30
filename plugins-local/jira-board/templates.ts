// The texts of a new ticket: the three first ones, those that a person changed, and the way back out of the hints. A
// line in brackets is a hint for the person who writes; no hint goes to Jira.

import {
	arr,
	type FacetHost,
	int,
	method,
	nullable,
	obj,
	type PiRoamPrincipal,
	query,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { codeIn, HEADING, textsOf } from "./markdown.ts";
import { Saved, Template, TemplateName, type TypeMark } from "./own.ts";
import { jiraBoardPlugin } from "./plugin.ts";

/** The name of a text. */
type Name = Static<typeof TemplateName>;

/** The first texts, in the order of the settings. */
const FIRST: readonly { readonly name: Name; readonly hint: string; readonly text: string }[] = [
	{
		name: "story",
		hint: 'Say what people can do after this. Start with a verb: "Change a booking without a call".',
		text: `## Who needs this, and why
[Who has the need? What do they want to do, and why does it matter?]

## What changes
[What can people do when this is done? Leave out how to build it.]

## How we know it is done
- [One result that you can check. Use one line for each result.]

## What is not included
[What might people expect here that they will not get?]`,
	},
	{
		name: "bug",
		hint: 'Say what goes wrong, and where: "The receipt shows the wrong date".',
		text: `## What goes wrong
[What did you see? Copy the exact words of an error.]

## What should happen
[What did you expect to see?]

## How to make it happen
1. [Where do you start?]
2. [What do you do next?]

## Where it happens
[Which version, device and account? Every time, or only sometimes?]`,
	},
	{
		name: "task",
		hint: 'Start with a verb: "Renew the certificate of the test server".',
		text: `## What to do
[Say the result that you want, in one or two sentences.]

## Why
[What gets better, or what goes wrong without it?]

## How we know it is done
- [One result that you can check. Use one line for each result.]`,
	},
];

/** Only the texts that a person changed, the same for all Jiras. */
const Templates = jiraBoardPlugin.table("templates", {
	version: 1,
	columns: { name: str(), text: str(), revision: int() },
	key: ["name"],
	indexes: {},
});

/** The texts, once per server. */
export const TemplateStore = jiraBoardPlugin.local("template-store", {
	version: 1,
	params: {},
	members: {
		/** All three, each as it is now. */
		templates: arr(Template),
		/** `null` brings the first text back. `revision`: the one that the page showed; with another one nothing changes. */
		write: method(obj({ name: TemplateName, text: nullable(str()), revision: int() }), Saved),
	},
});

/** Serves `TemplateStore` on `host`. */
export function serveTemplateStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(TemplateStore, (_params, self) => {
		const table = self.table(Templates);
		const changed = self.query(
			table,
			query(Templates).orderBy((row) => row.name),
			FIRST.length,
		);
		return {
			templates: self.derive([changed], ([rows]) =>
				FIRST.map((first) => {
					const row = rows.find(({ name }) => name === first.name);
					return {
						...first,
						text: row?.text ?? first.text,
						changed: row !== undefined,
						revision: row?.revision ?? 0,
					};
				}),
			),
			write: ({ name, text, revision }, ctx) =>
				self.tx(async (tx) => {
					const now = (await tx.get(table, { name }))?.revision ?? 0;
					if (now !== revision) return "changed";
					if (text === null) tx.delete(table, { name });
					// The time, not a count: a count would begin anew after the first text came back, and a page from before could
					// overwrite what it never showed.
					else tx.put(table, { name, text, revision: Math.max(Date.now(), now + 1) });
					return "saved";
				}, ctx),
		};
	});
}

/** The text for a type of ticket. */
export function templateFor(templates: readonly Template[], mark: TypeMark): Template | undefined {
	const name: Name = mark === "bug" ? "bug" : mark === "story" || mark === "feature" ? "story" : "task";
	return templates.find((one) => one.name === name);
}

/** The words of a line without the mark of a list, so that a hint counts also after its number changed. */
const wordsOf = (line: string) => line.trim().replace(/^(?:[-*+]|\d{1,9}[.)])(?:\s+|$)/, "");

/**
 * `text` without the lines that are exactly a hint of one of `templates`, and then without each heading of a template
 * that has no text below it. What a person wrote stays: a heading of their own, and each line in a block of code. All
 * templates count: a text can stay when its ticket gets another type.
 */
export function withoutHints(text: string, templates: readonly Pick<Template, "text">[]): string {
	const known = [...FIRST, ...templates].flatMap((one) => textsOf(one.text));
	// Not `[ ]` and `[x]`: these are the boxes of a list of tasks.
	const hints = new Set(known.map(wordsOf).filter((words) => /^\[.{2,}\]$/.test(words)));
	const headings = new Set(known.filter((line) => HEADING.test(line)).map((line) => line.trim()));
	const parts: { level: number; lines: string[]; hasText: boolean }[] = [{ level: 0, lines: [], hasText: true }];
	const code = codeIn(text);
	for (const [at, line] of textsOf(text).entries()) {
		const isCode = code.has(at);
		if (!isCode && hints.has(wordsOf(line))) continue;
		// In a block of code `# ` begins a comment, not a part.
		const heading = isCode ? undefined : HEADING.exec(line)?.[1];
		if (heading !== undefined)
			parts.push({ level: heading.length, lines: [line], hasText: !headings.has(line.trim()) });
		else {
			const part = parts.at(-1);
			part?.lines.push(line);
			if (part !== undefined && wordsOf(line) !== "") part.hasText = true;
		}
	}
	return parts
		.filter(({ level, hasText }, at) => {
			if (hasText) return true;
			// A part below this one can have the text.
			const below = parts.slice(at + 1);
			const end = below.findIndex((one) => one.level <= level);
			return below.slice(0, end < 0 ? undefined : end).some((one) => one.hasText);
		})
		.map(({ lines }) => lines.join("\n").trimEnd())
		.filter((part) => part !== "")
		.join("\n\n")
		.replace(/^(?:[^\S\n]*\n)+/, "");
}
