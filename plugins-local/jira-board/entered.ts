// What stands in a field of a new or an open ticket: what it starts with, what is wrong with it, and how it goes to Jira.

import type { Entered } from "./draft.ts";
import type { EditField, FieldEntry, FieldKind, FieldValue } from "./own.ts";

/** Why a field stops the press. `gone`: a chosen value that Jira does not offer now; `cannot`: nothing here fills it. */
export type FaultKind = "needed" | "number" | "date" | "key" | "gone" | "cannot";

/** Whether this page can fill in `field`: for a choice Jira has to name the values. */
export const canFill = ({ kind, choices }: Pick<EditField, "kind" | "choices">) =>
	kind !== "other" && !((kind === "choice" || kind === "choices") && choices === null);

/** What stands in `field`: what the person entered, else its value. */
export function shownIn(field: EditField, entered: Entered | undefined): Entered {
	const start = startOf(field);
	// Jira can have given the field another kind meanwhile.
	return entered?.kind === start.kind ? entered : start;
}

function startOf({ kind, value }: EditField): Entered {
	const isPicked = kind === "choice" || kind === "choices" || kind === "person";
	if (isPicked) return { kind: "picked", picked: value?.kind === "picked" ? [...value.picked] : [] };
	return { kind: "typed", text: inputText(kind, textOf(value)) };
}

/** A value that is typed as one text, exactly as Jira has it; `""`: none. */
export function textOf(value: FieldValue | null): string {
	if (value === null || value.kind === "picked") return "";
	return value.kind === "words" ? value.words.join(" ") : value.text;
}

/** The value of a field of this kind with this text: the way back from `textOf`. */
export function fieldValueOf(kind: FieldKind, text: string): FieldValue | null {
	if (text === "") return null;
	return kind === "words" ? { kind, words: [...new Set(text.split(/\s+/))] } : { kind: "text", text };
}

/** `text` of `textOf` as the input of its kind has it. */
export const inputText = (kind: FieldKind, text: string) => (kind === "time" ? localTime(text) : text);

/** Whether nothing stands in it. */
export const isEmpty = (entered: Entered) =>
	entered.kind === "typed" ? entered.text.trim() === "" : entered.picked.length === 0;

/** What stands in it, in words. */
export const wordsOf = (entered: Entered) =>
	entered.kind === "typed" ? entered.text : entered.picked.map(({ name }) => name).join(", ");

/** A date input has a value for a year of one digit already, while the person still types it. */
const WHOLE_DATE = /^[1-9]\d{3}-\d{2}-\d{2}(?:T|$)/;

const TICKET_KEY = /^[A-Z][A-Z0-9_]*-\d+$/;

/** Why `entered` can not go to Jira as `field`; `undefined`: it can. */
export function faultOf(field: EditField, entered: Entered): FaultKind | undefined {
	const { kind, required, choices } = field;
	if (!canFill(field)) return required ? "cannot" : undefined;
	if (isEmpty(entered)) return required ? "needed" : undefined;
	if (entered.kind === "picked") {
		const isGone = choices !== null && entered.picked.some(({ id }) => !choices.some((one) => one.id === id));
		return isGone ? "gone" : undefined;
	}
	const text = entered.text.trim();
	switch (kind) {
		case "number":
			return Number.isFinite(Number(text)) ? undefined : "number";
		case "date":
		case "time":
			return WHOLE_DATE.test(text) ? undefined : "date";
		case "ticket":
			return TICKET_KEY.test(text) ? undefined : "key";
		default:
			return undefined;
	}
}

/** `field` as it goes to Jira. An empty one goes too: else the settings would fill in what the person took out. */
export const entryOf = (field: EditField, entered: Entered): FieldEntry => ({
	id: field.id,
	value: isEmpty(entered) ? null : sentValue(field, entered),
});

function sentValue({ kind }: EditField, entered: Entered): FieldValue | null {
	if (entered.kind === "picked") return { kind: "picked", picked: entered.picked };
	const text = entered.text.trim();
	// With its zone: the server can stand in another one than the person.
	return fieldValueOf(kind, kind === "time" ? new Date(text).toISOString() : text);
}

/** The day of a time on this computer, as `2026-12-31`; `""` for a text that is none. */
export const localDay = (text: string): string => localTime(text).slice(0, "2026-12-31".length);

/** A time as an input of the browser takes it, in the zone of the person; `""` for a text that is none. */
export function localTime(text: string): string {
	const time = new Date(text);
	if (Number.isNaN(time.getTime())) return "";
	const two = (part: number) => String(part).padStart(2, "0");
	const day = `${time.getFullYear()}-${two(time.getMonth() + 1)}-${two(time.getDate())}`;
	return `${day}T${two(time.getHours())}:${two(time.getMinutes())}`;
}
