// A field of Jira: what it takes, a value of a person in the form that Jira wants, and a value of Jira for the page.

import { blocksOf } from "./adf.ts";
import { canFill } from "./entered.ts";
import { exactOfAdf, exactOfWiki } from "./exact-text.ts";
import { Failure } from "./failure.ts";
import { epochOf, epochOrNull, intOrNull, personOf } from "./jira-core.ts";
import { adfOfMarkdown, wikiOfMarkdown } from "./markdown.ts";
import type { Choice, FieldChange, FieldEntry, FieldValue, JiraField, ShownValue } from "./own.ts";
import { at, listAt, textAt } from "./request.ts";
import { wikiBlocks } from "./wiki.ts";

/** A field as Jira describes it, for a new ticket, an open one or a transition. */
export function jiraFieldOf(id: string, row: unknown, required: boolean): JiraField {
	const choices = listAt(row, "allowedValues")
		?.map(choiceOf)
		.filter(({ id, name }) => id !== "" && name !== "");
	return {
		id,
		name: textAt(row, "name") || id,
		kind: kindOf(id, at(row, "schema")),
		required,
		choices: choices === undefined || choices.length === 0 ? null : choices,
	};
}

const choiceOf = (value: unknown): Choice => ({
	id: textAt(value, "id") || textAt(value, "accountId"),
	name: textAt(value, "name") || textAt(value, "value") || textAt(value, "displayName"),
});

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
					if (isDay(text)) return text;
					break;
				case "time":
					// The form that Jira documents, with a zone without a colon.
					if (Number.isFinite(Date.parse(text))) return new Date(text).toISOString().replace("Z", "+0000");
					break;
				case "ticket":
					return ticketValue(id, text);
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

/** The ticket `key` as Jira takes it for the field `id`: an epic link of Data Center is only the key. */
export const ticketValue = (id: string, key: string) => (id === "parent" ? { key } : key);

/** What Jira takes to give a field of an open ticket another value, with the keys of the tickets in it. */
type Changed =
	| { readonly kind: "body"; readonly body: object; readonly tickets: readonly string[] }
	/** Jira needs a value in it. */
	| { readonly kind: "needed" };

/** What Jira takes to give `field` of an open ticket the value `now`. Throws when the field can't take it. */
export function changeFor(field: JiraField, now: FieldValue | null, isCloud: boolean): Changed {
	const { id, kind } = field;
	const { values, tickets, needs } = filled([field], [{ id, value: now }], isCloud);
	if (needs.length > 0) return { kind: "needed" };
	if (values[id] !== undefined) return { kind: "body", body: { fields: values }, tickets };
	// The documented way to take the parent away.
	if (id === "parent" && isCloud)
		return { kind: "body", body: { update: { parent: [{ set: { none: true } }] } }, tickets };
	return { kind: "body", body: { fields: { [id]: kind === "words" || kind === "choices" ? [] : null } }, tickets };
}

/** Whether a field on the screen of Jira for changes takes a value: some stand there and don't. */
export const canSet = (row: unknown) => listAt(row, "operations")?.includes("set") !== false;

/**
 * Whether a person can change the field `id` of an open ticket here, with its value `raw` in Jira. `row`: the field on
 * the screen of Jira for changes; `undefined`: it is not there.
 */
export function fieldChange(id: string, row: unknown, raw: unknown, isCloud: boolean): FieldChange {
	if (row === undefined || !canSet(row)) return { kind: "none" };
	const field = jiraFieldOf(id, row, at(row, "required") === true);
	const value = canFill(field) ? valueIn(field, raw, isCloud) : undefined;
	if (value === undefined) return { kind: "none" };
	if (value === "in-jira") return { kind: value };
	const known = field.choices ?? [];
	// A value that Jira does not offer any more stays while the person chooses others beside it.
	const old = value?.kind === "picked" ? value.picked.filter((one) => !known.some(({ id }) => id === one.id)) : [];
	return { kind: "here", field: { ...field, choices: field.choices && [...known, ...old], value } };
}

/** The most words or choices of one value. */
const MANY = 50;

/** The value of Jira as a person changes it, `null`: none, `undefined`: a form that is not known here. */
function valueIn({ id, kind }: JiraField, raw: unknown, isCloud: boolean): FieldValue | null | "in-jira" | undefined {
	if (raw === undefined || raw === null || raw === "") return null;
	const list = listAt(raw);
	if (list?.length === 0) return null;
	switch (kind) {
		case "text": {
			if (isCloud ? typeof raw === "string" : typeof raw !== "string") return undefined;
			const text = typeof raw === "string" ? exactOfWiki(raw) : exactOfAdf(raw);
			return text === undefined ? "in-jira" : textIn(text);
		}
		case "line":
			// The input for it has one line.
			return typeof raw === "string" && !/[\r\n]/.test(raw) ? textIn(raw) : undefined;
		case "number":
			return typeof raw === "number" ? textIn(String(raw)) : undefined;
		case "date":
			return isDay(textAt(raw)) ? textIn(textAt(raw)) : undefined;
		case "time":
			return timeOf(textAt(raw)) === null ? undefined : textIn(textAt(raw));
		case "ticket": {
			const key = id === "parent" ? textAt(raw, "key") : textAt(raw);
			return key === "" ? undefined : textIn(key);
		}
		case "words": {
			const words = (list ?? []).filter((one) => typeof one === "string" && /^\S{1,255}$/.test(one)).map(String);
			return words.length === list?.length && words.length <= MANY ? { kind, words } : undefined;
		}
		case "choice":
		case "choices":
		case "person": {
			const rows = kind === "choices" ? (list ?? []) : [raw];
			const picked = rows.flatMap((one) => (kind === "person" ? (personOf(one, isCloud) ?? []) : choiceOf(one)));
			const isKnown = picked.length === rows.length && picked.every(({ id, name }) => id !== "" && name !== "");
			return isKnown && picked.length > 0 && picked.length <= MANY ? { kind: "picked", picked } : undefined;
		}
		case "other":
			return undefined;
	}
}

const textIn = (text: string): FieldValue | null => (text.trim() === "" ? null : { kind: "text", text });

const isDay = (text: string) => /^\d{4}-\d{2}-\d{2}$/.test(text) && isRealDay(text);

/** Whether two values of one field are the same. The order of choices and the names of them do not count. */
export function sameValue(a: FieldValue | null, b: FieldValue | null): boolean {
	if (a === null || b === null) return a === b;
	switch (a.kind) {
		case "text":
			return b.kind === a.kind && a.text === b.text;
		case "words":
			return b.kind === a.kind && a.words.length === b.words.length && a.words.every((one) => b.words.includes(one));
		case "picked":
			return (
				b.kind === a.kind &&
				a.picked.length === b.picked.length &&
				a.picked.every(({ id }) => b.picked.some((one) => one.id === id))
			);
	}
}

/** A long text in Markdown: a document for Cloud, wiki text for Data Center. */
export const longText = (markdown: string, isCloud: boolean) =>
	isCloud ? adfOfMarkdown(markdown) : wikiOfMarkdown(markdown);

/** In which form the page shows a value. `words`: names, numbers and short texts. */
type ShownForm = "words" | "long" | "day" | "time" | "sprints" | "request" | "limit";

/** The forms that are Jira's own: a ticket shows a field of them without a setting, in this order. */
const STANDARD: readonly (ShownForm | undefined)[] = ["sprints", "request", "limit"];

/** The form for a field, by the type that Jira gives it; `undefined`: a type that is not known here. */
export function shownForm(id: string, schema: unknown): ShownForm | undefined {
	const type = textAt(schema, "type");
	const custom = textAt(schema, "custom");
	if (custom.endsWith(":gh-sprint")) return "sprints";
	if (custom.endsWith(":vp-origin") || type === "sd-customerrequesttype") return "request";
	if (custom.endsWith(":sd-sla-field") || type === "sd-servicelevelagreement") return "limit";
	const kind = kindOf(id, schema);
	switch (kind) {
		case "text":
			return "long";
		case "date":
			return "day";
		case "time":
			return kind;
		case "other": {
			const isNamed = NAMED.has(type === "array" ? textAt(schema, "items") : type);
			return isNamed || /:(?:rm-teams-custom-field-team|sd-request-language)$/.test(custom) ? "words" : undefined;
		}
		default:
			return "words";
	}
}

/** The types that `kindOf` can't fill, whose values have a name. */
const NAMED = new Set(["user", "group", "team", "option-with-child", "sd-request-lang"]);

/** Whether a ticket shows the field without a setting. */
export const isStandard = (id: string, schema: unknown) => STANDARD.includes(shownForm(id, schema));

/** The ids of those of `fields` that a ticket shows without a setting, in their order there. */
export const standardOf = (fields: readonly unknown[]): readonly string[] =>
	STANDARD.flatMap((form) =>
		fields
			.filter((field) => shownForm(textAt(field, "id"), at(field, "schema")) === form)
			.map((field) => textAt(field, "id")),
	);

/**
 * A value of Jira for the page; `null`: there is none, or it has a form that is not known here. Of a person
 * it takes the name, never the property `emailAddress`. A text shows as it is, also with an email in it.
 */
export function shownValue(id: string, schema: unknown, value: unknown, isCloud: boolean): ShownValue | null {
	switch (shownForm(id, schema)) {
		case "long": {
			// Cloud has a document. Its plain text is no wiki text.
			if (isCloud && typeof value === "string") return textValue(value);
			const blocks = isCloud ? blocksOf(value) : wikiBlocks(typeof value === "string" ? value : "");
			return blocks.length === 0 ? null : { kind: "long", blocks };
		}
		case "day": {
			const day = textAt(value);
			return isDay(day) ? { kind: "day", day } : null;
		}
		case "time": {
			const time = timeOf(textAt(value));
			return time === null ? null : { kind: "time", at: time };
		}
		case "sprints":
			return sprintsOf(value);
		case "request":
			return textValue(textAt(value, "requestType", "name"));
		case "limit":
			return limitOf(value);
		default:
			return textValue(wordsOf(value));
	}
}

/** The time that `text` says; `null`: none. */
const timeOf = (text: string) =>
	/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text) && isRealDay(text) ? epochOrNull(text) : null;

/** Whether the day that `text` begins with exists: `Date.parse` makes 2 March of 30 February. */
function isRealDay(text: string): boolean {
	const day = text.slice(0, 10);
	const parsed = Date.parse(day);
	return Number.isFinite(parsed) && new Date(parsed).toISOString().startsWith(day);
}

const textValue = (text: string): ShownValue | null => (text.trim() === "" ? null : { kind: "text", text });

function wordsOf(value: unknown): string {
	if (typeof value === "string") return value;
	if (typeof value === "number") return String(value);
	if (Array.isArray(value))
		return value
			.map(wordsOf)
			.filter((one) => one !== "")
			.join(", ");
	const own = textAt(value, "displayName") || textAt(value, "name") || textAt(value, "value") || textAt(value, "key");
	// A choice with a second one below it.
	const child = textAt(value, "child", "value");
	return child === "" ? own : `${own}: ${child}`;
}

function sprintsOf(value: unknown): ShownValue | null {
	const sprints = (listAt(value) ?? [])
		.map((one) => (typeof one === "string" ? sprintIn(one) : one))
		.flatMap((one) => {
			const name = textAt(one, "name");
			const state = textAt(one, "state").toLowerCase();
			if (name === "" || (state !== "active" && state !== "future" && state !== "closed")) return [];
			return [{ name, state, start: epochOrNull(textAt(one, "startDate")), id: Number(textAt(one, "id")) } as const];
		})
		// One without a start is still to come.
		.sort((a, b) => (b.start ?? Infinity) - (a.start ?? Infinity) || b.id - a.id)
		.map(({ name, state }) => ({ name, state }));
	return sprints.length === 0 ? null : { kind: "sprints", sprints };
}

/** A sprint of an old Data Center: `com.atlassian.…Sprint@a29f07[id=107,state=CLOSED,name=Dock, part 2,goal=]`. */
const sprintIn = (text: string): unknown =>
	Object.fromEntries(
		text
			.slice(text.indexOf("[") + 1, text.lastIndexOf("]"))
			// A name can have a comma, but hardly one before a word with a "=".
			.split(/,(?=[A-Za-z]+=)/)
			.map((part) => [part.slice(0, part.indexOf("=")), part.slice(part.indexOf("=") + 1)]),
	);

function limitOf(value: unknown): ShownValue | null {
	const current = at(value, "ongoingCycle");
	if (current !== undefined && current !== null) {
		const left = intOrNull(at(current, "remainingTime", "millis"));
		// What an older time came to says nothing of the one that runs.
		if (left === null) return null;
		return {
			kind: "limit",
			isOver: at(current, "breached") === true || left < 0,
			isPaused: at(current, "paused") === true,
			seconds: Math.round(Math.abs(left) / 1000),
			end: epochOrNull(textAt(current, "breachTime", "iso8601")),
		};
	}
	// A ticket that was opened again has one for each time: the last one counts.
	const stop = (cycle: unknown) => epochOf(textAt(cycle, "stopTime", "iso8601"));
	const last = [...(listAt(value, "completedCycles") ?? [])].sort((a, b) => stop(a) - stop(b)).at(-1);
	const isMissed = at(last, "breached");
	return typeof isMissed === "boolean" ? { kind: "limit-done", isKept: !isMissed } : null;
}
