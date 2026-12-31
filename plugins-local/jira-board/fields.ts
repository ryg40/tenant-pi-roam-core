// What the choices of a project say of its fields: the rows of the settings, the form of a new ticket, and the values
// that a new ticket gets. No reads here: who calls gives what Jira and the table have.

import type { Static } from "@earendil-works/pi-roam/v1";
import { Failure } from "./failure.ts";
import type {
	CardPart,
	Choice,
	FieldEntry,
	FieldRow,
	FormField,
	JiraField,
	SetupChange,
	Status,
	Template,
	TicketForm,
	TicketType,
} from "./own.ts";
import type { Choices } from "./project-store.ts";
import type { OpenField, TypeFields } from "./source.ts";
import { templateFor } from "./templates.ts";

/** What names a field, and what it takes. */
type Field = Pick<JiraField, "id" | "name" | "kind">;

type Part = Static<typeof CardPart>;

/** The fields of Jira itself that a card shows. The epic and the points have other ids at each Jira. */
const PARTS: Readonly<Record<string, Part>> = {
	priority: "priority",
	assignee: "assignee",
	labels: "labels",
	duedate: "due",
};

/** What the ticket beside the board always shows, in a place of its own. */
const ALWAYS = new Set(["reporter", "resolution", "issuelinks", "timetracking", "comment"]);

/** The part of a card that shows `field`; `undefined`: a card can't. */
function partOf(types: readonly TypeFields[], { id }: Field): Part | undefined {
	if (types.some(({ epic }) => epic?.id === id)) return "epic";
	if (types.some(({ points }) => points === id)) return "points";
	return Object.hasOwn(PARTS, id) ? PARTS[id] : undefined;
}

const fieldsOf = ({ epic, fields }: TypeFields) => (epic === null ? fields : [epic, ...fields]);

/** Whether "New ticket" shows a field that Jira can do without. At first it shows the epic, and no other one. */
function isShown({ form }: Choices, type: TicketType, field: Field, isEpic: boolean): boolean {
	return form.find((one) => one.type === type.id && one.field === field.id)?.on ?? isEpic;
}

const chosenValue = ({ values }: Choices, field: Field) => values.find((one) => one.field === field.id)?.value ?? null;

/** One row for each field of the project: those of new tickets, then `open`, those that only an open ticket has. */
export function rowsOf(types: readonly TypeFields[], open: readonly OpenField[], choices: Choices): FieldRow[] {
	const seen = new Map<string, Field>();
	for (const field of [...types.flatMap(fieldsOf), ...open]) if (!seen.has(field.id)) seen.set(field.id, field);
	return [...seen.values()].map((field) => {
		const { id, name, kind } = field;
		const part = partOf(types, field);
		const its = types.map((one) => ({ one, field: fieldsOf(one).find((other) => other.id === id) }));
		return {
			...{ id, name, kind },
			choices: sharedChoices(its.flatMap((one) => (one.field === undefined ? [] : [one.field]))),
			card: part === undefined ? null : !choices.cardOff.includes(part),
			ticket: isAlways(types, field) ? null : isInTicket(choices, field, part),
			isReadOnly: open.some((one) => one.id === id && one.isReadOnly),
			form: its.map(({ one: { type, epic }, field }) => ({
				type: type.id,
				state: ((): FieldRow["form"][number]["state"] => {
					if (field === undefined) return "none";
					if (field.required) return "needed";
					return isShown(choices, type, field, epic?.id === id) ? "yes" : "no";
				})(),
			})),
			value: chosenValue(choices, field),
		};
	});
}

const isAlways = (types: readonly TypeFields[], { id }: Field) =>
	ALWAYS.has(id) || types.some(({ requestType }) => requestType === id);

const isInTicket = ({ ticketOff, ticketOn }: Choices, { id }: Field, part: Part | undefined) =>
	part === undefined ? ticketOn.includes(id) : !ticketOff.includes(part);

/** The values that each of `fields` takes: one value counts for all types. `null`: Jira names none for any of them. */
function sharedChoices(fields: readonly JiraField[]): Static<typeof Choice>[] | null {
	const named = fields.flatMap(({ choices }) => (choices === null ? [] : [choices]));
	const [first, ...others] = named;
	if (first === undefined) return null;
	return first.filter(({ id }) => others.every((other) => other.some((one) => one.id === id)));
}

/** `choices` after one press; `undefined`: the project has no such field, or a card can't show it. */
export function changedBy(
	choices: Choices,
	change: SetupChange,
	types: readonly TypeFields[],
	open: readonly OpenField[],
): Choices | undefined {
	if (change.kind === "goal") return { ...choices, goal: change.status };
	const field = [...types.flatMap(fieldsOf), ...open].find(({ id }) => id === change.field);
	if (field === undefined) return undefined;
	const part = partOf(types, field);
	const { id } = field;
	switch (change.kind) {
		case "card":
			if (part === undefined) return undefined;
			return { ...choices, cardOff: withOne(choices.cardOff, part, !change.on) };
		case "ticket":
			if (part !== undefined) return { ...choices, ticketOff: withOne(choices.ticketOff, part, !change.on) };
			return { ...choices, ticketOn: withOne(choices.ticketOn, id, change.on) };
		case "form": {
			const { type, on } = change;
			const others = choices.form.filter((one) => one.type !== type || one.field !== id);
			return { ...choices, form: [...others, { type, field: id, on }] };
		}
		case "value": {
			const others = choices.values.filter((one) => one.field !== id);
			const { value } = change;
			return { ...choices, values: value === null ? others : [...others, { field: id, value }] };
		}
	}
}

/** `list` with `one` in it, or without it. */
function withOne<T>(list: readonly T[], one: T, isIn: boolean): T[] {
	const others = list.filter((other) => other !== one);
	return isIn ? [...others, one] : others;
}

/** The `id` of the status that finished work goes to; `null`: there are several, and nobody chose one of them. */
export function goalOf(goals: readonly Status[], { goal }: Choices): string | null {
	if (goals.some(({ id }) => id === goal)) return goal;
	return goals.length === 1 ? (goals[0]?.id ?? null) : null;
}

/** The form of a new ticket of the type `id`; `undefined`: the project does not have this type now. */
export function formOf(
	types: readonly TypeFields[],
	id: string,
	choices: Choices,
	templates: readonly Template[],
): TicketForm | undefined {
	const its = types.find(({ type }) => type.id === id);
	if (its === undefined) return undefined;
	const { type, description, epic, fields } = its;
	const template = templateFor(templates, type.mark);
	const withChoice = (field: JiraField): FormField => ({
		...field,
		choices: field.choices === null ? null : [...field.choices],
		shown: field.required || isShown(choices, type, field, field === epic),
		value: chosenValue(choices, field),
	});
	return {
		type,
		template:
			description === "none"
				? null
				: { required: description === "required", hint: template?.hint ?? "", text: template?.text ?? "" },
		epic: epic === null ? null : withChoice(epic),
		fields: fields.map(withChoice),
	};
}

/** What a person gives for a new ticket, on the board and through the contract. */
type Given = {
	readonly epic: string | null;
	readonly fields: readonly FieldEntry[];
};

/**
 * `given` with the values of the settings where the person set none. Throws for a field that the form does not have: a
 * project, a type or a parent in there would lead around the gate.
 */
export function completed<T extends Given>(given: T, form: TicketForm): T {
	const stranger = given.fields.find((entry) => !form.fields.some(({ id }) => id === entry.id));
	if (stranger !== undefined) throw new Failure("refused", stranger.id);
	const isSet = new Set(given.fields.map(({ id }) => id));
	const filled = form.fields.flatMap(({ id, value }) => (value === null || isSet.has(id) ? [] : [{ id, value }]));
	// An epic that the form showed was the person's to choose, also "none".
	const epic = form.epic?.shown === false && form.epic.value?.kind === "text" ? form.epic.value.text : null;
	return {
		...given,
		epic: given.epic ?? epic,
		fields: [...given.fields, ...filled],
	};
}
