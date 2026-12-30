// What is wrong with a draft before Jira sees it, what of it goes to Jira, and what a field is for the card. The page and
// the server use the same functions, so a draft that the page calls ready is refused only when Jira changed since.

import type { PartKind, Ticket } from "./contract.ts";
import type { FieldEntry, FieldValue, FormField, JiraField, TicketForm } from "./jira-board.ts";
import type { Aim, Draft, DraftField, Link } from "./own.ts";

/** One thing that Jira would refuse. `field` is the one of the draft, or the id of the missing one. */
export type Problem = {
	readonly field: string;
	readonly name: string;
	readonly why:
		| "needed"
		| "no-field"
		| "cannot"
		| "not-allowed"
		| "one-value"
		| "not-number"
		| "not-date"
		| "not-time"
		| "not-key"
		| "no-space"
		| "too-long"
		| "no-summary"
		| "no-project"
		| "not-ticked"
		| "no-type";
	readonly detail: string;
};

/** The most characters of a summary, a limit of Jira. */
const SUMMARY_MAX = 255;

/** The most characters of a field with one line, and of one with many, limits of Jira. */
const LINE_MAX = 255;
const TEXT_MAX = 32_767;

/** The most values of one field, a limit of the Jira board. */
const VALUES_MAX = 50;

/** Everything that Jira would refuse. Without `aim` only what is true for each Jira. */
export function problemsOf(fields: readonly DraftField[], aim: Aim | undefined): readonly Problem[] {
	const problems: Problem[] = [];
	const add = (field: string, name: string, why: Problem["why"], detail = "") =>
		problems.push({ field, name, why, detail });
	const summary = fields.find(isSummary);
	const words = summary?.values.join(" ").trim() ?? "";
	if (words === "") add("summary", "", "no-summary");
	else if (words.length > SUMMARY_MAX || /[\r\n]/.test(words)) add("summary", "", "too-long", String(SUMMARY_MAX));
	if (aim === undefined) return problems;
	if (aim.kind === "none") return [...problems, { field: "type", name: "", why: aim.why, detail: aim.detail }];
	const { form } = aim;
	const its = fieldsOf(form);
	const asked = new Set<string>();
	for (const field of fields) {
		if (field === summary || (isDescription(field) && form.template === null)) continue;
		const known = fieldIn(its, field.field);
		// A field that the type does not have is no harm while it is empty.
		if (known === undefined) {
			if (field.values.length > 0) add(field.field, field.label, "no-field");
			continue;
		}
		asked.add(known.id);
		if (field.values.length === 0) {
			if (known.required) add(field.field, known.name, isWritable(known) ? "needed" : "cannot");
			continue;
		}
		const wrong = wrongOf(known, field);
		if (wrong !== undefined) add(field.field, known.name, wrong.why, wrong.detail);
	}
	for (const known of its)
		if (known.required && known.value === null && !asked.has(known.id))
			add(known.id, known.name, isWritable(known) ? "needed" : "cannot");
	return problems;
}

/** What is wrong with the values of a field that is not empty. */
export function wrongOf(
	known: Pick<JiraField, "kind" | "choices">,
	{ values, ids }: Pick<DraftField, "values" | "ids">,
): Pick<Problem, "why" | "detail"> | undefined {
	const [first = ""] = values;
	const many = known.kind === "choices" || known.kind === "words";
	if (!many && values.length > 1) return { why: "one-value", detail: "" };
	if (values.length > VALUES_MAX) return { why: "too-long", detail: String(VALUES_MAX) };
	switch (known.kind) {
		case "other":
			return { why: "cannot", detail: "" };
		case "choice":
		case "choices": {
			if (known.choices === null) return { why: "cannot", detail: "" };
			const strange = values.filter((_name, at) => chosenIn(known, { values, ids }, at) === undefined);
			return strange.length === 0 ? undefined : { why: "not-allowed", detail: strange.join(", ") };
		}
		case "number":
			return first.trim() !== "" && Number.isFinite(Number(first)) ? undefined : { why: "not-number", detail: "" };
		case "date":
			return isDay(first) ? undefined : { why: "not-date", detail: "" };
		case "time":
			return Number.isNaN(Date.parse(first)) ? { why: "not-time", detail: "" } : undefined;
		case "ticket":
			return /^[A-Z][A-Z0-9_]*-[0-9]+$/.test(first) ? undefined : { why: "not-key", detail: "" };
		case "words":
			if (values.some((value) => value.length > LINE_MAX)) return { why: "too-long", detail: String(LINE_MAX) };
			return values.some((value) => /\s/.test(value)) ? { why: "no-space", detail: "" } : undefined;
		case "line":
			return first.length > LINE_MAX ? { why: "too-long", detail: String(LINE_MAX) } : undefined;
		case "text":
			return first.length > TEXT_MAX ? { why: "too-long", detail: String(TEXT_MAX) } : undefined;
		case "person":
			return undefined;
		default:
			return known.kind satisfies never;
	}
}

/** Whether `text` is a day that the calendar has. */
function isDay(text: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
	const time = Date.parse(`${text}T00:00:00Z`);
	return !Number.isNaN(time) && new Date(time).toISOString().startsWith(text);
}

/** Whether a value for `field` can be sent: for a choice Jira has to name the values. */
export const isWritable = ({ kind, choices }: Pick<JiraField, "kind" | "choices">) =>
	kind !== "other" && !((kind === "choice" || kind === "choices") && choices === null);

/** All fields of `form` but the title: the text and the epic, which have a place of their own there, are the first two. */
export function fieldsOf({ template, epic, fields }: TicketForm): readonly FormField[] {
	const text = template === null ? [] : [{ ...DESCRIPTION, required: template.required }];
	return [...text, ...(epic === null ? [] : [epic]), ...fields];
}

const DESCRIPTION: FormField = {
	id: "description",
	name: "Description",
	kind: "text",
	required: false,
	choices: null,
	shown: true,
	value: null,
};

/** The field that `named` names by its id, or by its name as in a draft of before. */
export function fieldIn<F extends JiraField>(fields: readonly F[], named: string): F | undefined {
	return fields.find(({ id }) => id === named) ?? fields.find(({ name }) => isSame(name, named));
}

/** The choice that stands at `at` of the values: by its id, and in a draft of before by its name. */
function chosenIn(
	{ choices }: Pick<JiraField, "choices">,
	{ values, ids }: Pick<DraftField, "values" | "ids">,
	at: number,
): Choice | undefined {
	if (ids !== undefined) return choices?.find(({ id }) => id === ids[at]);
	return choices?.find(({ name }) => isSame(name, values[at] ?? ""));
}

type Choice = { readonly id: string; readonly name: string };

/** What of a draft goes to Jira. */
export type Sent = {
	readonly title: string;
	readonly description: string;
	readonly epic: string | null;
	readonly fields: FieldEntry[];
};

/**
 * What of `fields` goes to Jira, after `problemsOf` found nothing. A field without a row is left out: the settings fill
 * it in. `personOf` gives the person of a name, for a draft of before that has no id.
 */
export async function sentOf(
	fields: readonly DraftField[],
	form: TicketForm,
	personOf: (name: string) => Promise<Choice>,
): Promise<Sent> {
	const its = fieldsOf(form);
	const text = fields.find(isDescription);
	const epicRow = form.epic === null ? undefined : fields.find((one) => fieldIn(its, one.field) === form.epic);
	const shownEpic = form.epic?.shown && form.epic.value?.kind === "text" ? form.epic.value.text : null;
	const entries = fields.flatMap((one) => {
		const known =
			isSummary(one) || isDescription(one) || one === epicRow ? undefined : fieldIn(form.fields, one.field);
		return known === undefined ? [] : [{ known, one }];
	});
	return {
		title: fields.find(isSummary)?.values.join(" ").trim() ?? "",
		description: form.template === null ? "" : (text?.values[0] ?? ""),
		epic: epicRow === undefined ? shownEpic : (epicRow.values[0] ?? null),
		fields: await entriesOf(entries, personOf),
	};
}

/** Each field with its values as the Jira board takes them. An empty one goes as `null`, so that nothing fills it in. */
function entriesOf(
	fields: readonly { readonly known: JiraField; readonly one: Pick<DraftField, "values" | "ids"> }[],
	personOf: (name: string) => Promise<Choice>,
): Promise<FieldEntry[]> {
	return Promise.all(
		fields.map(async ({ known, one }) => {
			const [name] = one.values;
			if (known.kind !== "person" || name === undefined || one.ids !== undefined) return entryOf(known, one);
			return { id: known.id, value: { kind: "picked", picked: [await personOf(name)] } } as const;
		}),
	);
}

/** One field with its values as the Jira board takes them; a person with the id that was chosen. */
export function entryOf(known: JiraField, one: Pick<DraftField, "values" | "ids">): FieldEntry {
	return { id: known.id, value: valueFor(known, one) };
}

function valueFor(known: JiraField, one: Pick<DraftField, "values" | "ids">): FieldValue | null {
	const { values, ids } = one;
	const [first] = values;
	if (first === undefined) return null;
	switch (known.kind) {
		case "choice":
		case "choices":
			return { kind: "picked", picked: values.flatMap((_name, at) => chosenIn(known, one, at) ?? []) };
		case "person":
			return { kind: "picked", picked: [{ id: ids?.[0] ?? "", name: first }] };
		case "words":
			return { kind: "words", words: [...values] };
		case "time":
			return { kind: "text", text: new Date(first).toISOString() };
		default:
			return { kind: "text", text: first };
	}
}

/** `value` of the settings as the values of a field. */
export function valuesOf(value: FieldValue | null): Pick<DraftField, "values" | "ids"> {
	switch (value?.kind) {
		case undefined:
			return { values: [] };
		case "text":
			return { values: [value.text] };
		case "words":
			return { values: [...value.words] };
		case "picked":
			return { values: value.picked.map(({ name }) => name), ids: value.picked.map(({ id }) => id) };
	}
}

/** `fields` and then each one that the form shows and that has no row yet, with the value of the settings. */
export function shownFields(fields: readonly DraftField[], aim: Aim | undefined): readonly DraftField[] {
	if (aim?.kind !== "form") return fields;
	const its = fieldsOf(aim.form);
	const asked = new Set(fields.map(({ field }) => fieldIn(its, field)?.id));
	const others = its.filter(({ id, shown }) => shown && !asked.has(id));
	return [
		...fields,
		...others.map(({ id, name, value }) => ({ field: id, label: name, write: "", ...valuesOf(value) })),
	];
}

/**
 * The epic that a new ticket gets, `""` for none: `chosen` is what the person chose, `""` for none and `null` for nothing.
 * The Jira board fills in the epic of its settings where its form hides the field, also when the person chose none.
 */
export function epicFor(field: FormField, chosen: string | null): string {
	const ofSettings = field.value?.kind === "text" ? field.value.text : "";
	return chosen === null || (chosen === "" && !field.shown) ? ofSettings : chosen;
}

/** The fields that go to Jira with a value of the settings and that the form does not show. */
export function unseenFields(fields: readonly DraftField[], aim: Aim | undefined): readonly FormField[] {
	if (aim?.kind !== "form") return [];
	const its = fieldsOf(aim.form);
	const { epic } = aim.form;
	// An empty row keeps the value of the settings out, but not that of an epic (`epicFor`).
	const kept = fields.filter(({ field, values }) => values.length > 0 || fieldIn(its, field) !== epic);
	const asked = new Set(kept.map(({ field }) => fieldIn(its, field)?.id));
	return its.filter(({ id, shown, value }) => !shown && value !== null && !asked.has(id));
}

/** Whether the type takes no text, so that the one of the draft stays here. */
export const losesText = (fields: readonly DraftField[], aim: Aim | undefined) =>
	aim?.kind === "form" && aim.form.template === null && (fields.find(isDescription)?.values.length ?? 0) > 0;

/** Whether two names are the same for a person who types them. */
export function isSame(a: string, b: string): boolean {
	return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** Whether a field is the summary, which each ticket has. */
export function isSummary({ field }: Pick<DraftField, "field">): boolean {
	return isSame(field, "summary");
}

/** Whether a field is the text of the ticket. */
export function isDescription({ field }: Pick<DraftField, "field">): boolean {
	return isSame(field, "description");
}

/** What the card draws for a field: by its name, since a site gives its own fields their own ids. */
function partKindOf(field: DraftField, known: JiraField | undefined): PartKind {
	const names = [field.field, field.label, known?.name ?? ""].map((name) => name.trim().toLowerCase());
	const has = (...any: readonly string[]) => names.some((name) => any.includes(name));
	if (has("priority")) return "priority";
	if (has("labels")) return "labels";
	if (has("parent", "epic link", "epic")) return "parent";
	if (has("story points", "story point estimate", "points")) return "points";
	if (known?.kind === "person" || has("assignee", "reporter")) return "person";
	if (known?.kind === "date" || known?.kind === "time" || has("duedate", "due date", "start date")) return "date";
	if (known?.kind === "text" || has("description", "environment")) return "text";
	return "other";
}

/** A draft as the card shows it. */
export function ticketOf(draft: Pick<Draft, "state" | "fields" | "type">, aim: Aim | undefined): Ticket {
	const { state, type } = draft;
	const its = aim?.kind === "form" ? fieldsOf(aim.form) : [];
	const summary = draft.fields.find(isSummary);
	return {
		key: state.kind === "done" ? state.key : null,
		url: state.kind === "done" ? state.url : null,
		type,
		summary: summary?.values.join(" ") ?? "",
		status: "",
		parts: shownFields(draft.fields, state.kind === "done" ? undefined : aim)
			.filter((field) => field !== summary)
			.map((field) => ({
				id: field.field,
				kind: partKindOf(field, fieldIn(its, field.field)),
				label: field.label,
				values: field.values,
			})),
	};
}

/** A draft as text, for a person who takes it to Jira by hand. */
export function textOf({ project, type, fields }: Pick<Draft, "project" | "type" | "fields">): string {
	const lines = [...(project === "" ? [] : [`Project: ${project}`]), ...(type === "" ? [] : [`Type: ${type}`])];
	const long: string[] = [];
	for (const { label, values } of fields) {
		if (values.length === 0) continue;
		const value = values.join(", ");
		if (value.includes("\n")) long.push(`${label}:\n\n${value}`);
		else lines.push(`${label}: ${value}`);
	}
	return `${[lines.join("\n"), ...long].join("\n\n")}\n`;
}

/** The comment that says in the tracker which ticket an issue has. */
export function ticketLine({ ticket, url }: Pick<Link, "ticket" | "url">): string {
	return url === "" ? `Jira: ${ticket}` : `Jira: [${ticket}](${url})`;
}
