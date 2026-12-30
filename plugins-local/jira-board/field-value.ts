// A field of Jira: what it takes, a value of a person in the form that Jira wants, and a value of Jira as text.

import { blocksOf } from "./adf.ts";
import { Failure } from "./failure.ts";
import { adfOfMarkdown, wikiOfMarkdown } from "./markdown.ts";
import type { Block, FieldEntry, FieldValue, JiraField } from "./own.ts";
import { at, listAt, textAt } from "./request.ts";

/** A field as Jira describes it, for a new ticket, an open one or a transition. */
export function jiraFieldOf(id: string, row: unknown, required: boolean): JiraField {
	const choices = listAt(row, "allowedValues")
		?.map((value) => ({
			id: textAt(value, "id") || textAt(value, "accountId"),
			name: textAt(value, "name") || textAt(value, "value") || textAt(value, "displayName"),
		}))
		.filter(({ id, name }) => id !== "" && name !== "");
	return {
		id,
		name: textAt(row, "name") || id,
		kind: kindOf(id, at(row, "schema")),
		required,
		choices: choices === undefined || choices.length === 0 ? null : choices,
	};
}

/** What a field takes, by the type that Jira gives it: names and ids differ from site to site. */
function kindOf(id: string, schema: unknown): JiraField["kind"] {
	const custom = textAt(schema, "custom");
	switch (textAt(schema, "type")) {
		case "string":
			return id === "description" || id === "environment" || custom.endsWith(":textarea") ? "text" : "line";
		case "number":
			return "number";
		case "date":
			return "date";
		case "datetime":
			return "time";
		case "option":
		case "priority":
		case "resolution":
		case "securitylevel":
		case "version":
		case "component":
			return "choice";
		case "user":
			return "person";
		case "issuelink":
			return "ticket";
		case "any":
			return custom.endsWith(":gh-epic-link") ? "ticket" : "other";
		case "array":
			switch (textAt(schema, "items")) {
				case "string":
					return "words";
				case "option":
				case "component":
				case "version":
					return "choices";
				default:
					return "other";
			}
		default:
			return "other";
	}
}

/** The values for Jira, the keys of the tickets among them, and the required fields without a value. */
export type Filled = {
	readonly values: Readonly<Record<string, unknown>>;
	readonly tickets: readonly string[];
	readonly needs: readonly JiraField[];
};

/** `fields` with the values of `entries`. An entry for another field is left out. */
export function filled(fields: readonly JiraField[], entries: readonly FieldEntry[], isCloud: boolean): Filled {
	const given = new Map(entries.map(({ id, value }) => [id, value]));
	const values: Record<string, unknown> = {};
	const tickets: string[] = [];
	const needs: JiraField[] = [];
	for (const field of fields) {
		const value = given.get(field.id) ?? null;
		if (value === null || isBlank(value)) {
			if (field.required) needs.push(field);
			continue;
		}
		values[field.id] = jiraValueOf(field, value, isCloud);
		if (field.kind === "ticket" && value.kind === "text") tickets.push(value.text);
	}
	return { values, tickets, needs };
}

const isBlank = (value: FieldValue) => value.kind === "text" && value.text.trim() === "";

/** `value` as Jira takes it for `field`. Throws when the field can't take it: nothing may be sent without it in silence. */
function jiraValueOf(field: JiraField, value: FieldValue, isCloud: boolean): unknown {
	const { kind, id, name } = field;
	switch (value.kind) {
		case "text": {
			const { text } = value;
			switch (kind) {
				case "line":
					return text;
				case "text":
					return longText(text, isCloud);
				case "number":
					if (Number.isFinite(Number(text))) return Number(text);
					break;
				case "date":
					if (/^\d{4}-\d{2}-\d{2}$/.test(text) && Number.isFinite(Date.parse(text))) return text;
					break;
				case "time":
					// The form that Jira documents, with a zone without a colon.
					if (Number.isFinite(Date.parse(text))) return new Date(text).toISOString().replace("Z", "+0000");
					break;
				case "ticket":
					// An epic link of Data Center is only the key.
					return id === "parent" ? { key: text } : text;
			}
			break;
		}
		case "words":
			if (kind === "words") return [...value.words];
			break;
		case "picked": {
			const ids = value.picked.map((one) => one.id);
			if (kind === "choices") return ids.map((one) => ({ id: one }));
			if (ids.length !== 1) break;
			if (kind === "choice") return { id: ids[0] };
			if (kind === "person") return isCloud ? { accountId: ids[0] } : { name: ids[0] };
			break;
		}
	}
	throw new Failure("refused", name);
}

/** A long text in Markdown: a document for Cloud, wiki text for Data Center. */
export const longText = (markdown: string, isCloud: boolean) =>
	isCloud ? adfOfMarkdown(markdown) : wikiOfMarkdown(markdown);

/** A value of Jira as text for the page, `""` for none. It takes names and keys only, never an email. */
export function textOfValue(value: unknown): string {
	if (typeof value === "string") return value;
	if (typeof value === "number") return String(value);
	if (Array.isArray(value))
		return value
			.map(textOfValue)
			.filter((one) => one !== "")
			.join(", ");
	if (textAt(value, "type") === "doc") return textOfDocument(value);
	const own = textAt(value, "displayName") || textAt(value, "name") || textAt(value, "value") || textAt(value, "key");
	// A choice with a second one below it.
	const child = textAt(value, "child", "value");
	return child === "" ? own : `${own}: ${child}`;
}

const textOfDocument = (document: unknown) =>
	blocksOf(document)
		.map(textOfBlock)
		.filter((line) => line !== "")
		.join("\n");

function textOfBlock(block: Block): string {
	switch (block.kind) {
		case "text":
		case "heading":
		case "item":
		case "quote":
		case "panel":
			return block.spans.map(({ text }) => text).join("");
		case "code":
			return block.text;
		case "table":
			return block.rows
				.map((row) => row.map((cell) => cell.map(({ text }) => text).join("")).join(" | "))
				.join("\n");
		case "media":
			return block.name;
		case "rule":
			return "";
	}
}
