// Reads the bridge's JSON field by field (a trust boundary): a field of another type counts as not given.

import type { EpochMs } from "@earendil-works/pi-roam/v1";
import type { Question } from "./own.ts";

/** A JSON object of the bridge. */
export type Fields = { readonly [name: string]: unknown };

const NONE: Fields = {};

/** `value` as an object; one without fields when it is none. */
export function fieldsOf(value: unknown): Fields {
	return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Fields) : NONE;
}

/** The objects of a list. */
export function listFrom(value: unknown): readonly Fields[] {
	return Array.isArray(value) ? value.map(fieldsOf) : [];
}

/** A text, or `""`. */
export function textOf(value: unknown): string {
	return typeof value === "string" ? value : "";
}

/** A whole number that is not negative, or `null`. */
export function countOf(value: unknown): number | null {
	return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

/** A time, or `null`. */
export function timeOf(value: unknown): EpochMs | null {
	// A whole number of milliseconds since 1970, as the contract gives it: what the brand means.
	return countOf(value) as EpochMs | null;
}

/** `value` when it is one of `known`, else `other`. */
export function wordOf<const T extends string>(value: unknown, known: readonly T[], other: T): T {
	return known.find((word) => word === value) ?? other;
}

/** The questions of a wire `questions` list. */
export function questionsOf(value: unknown): Question[] {
	return listFrom(value).map((question) => ({
		header: textOf(question.header),
		text: textOf(question.question),
		multi: question.multi_select === true,
		options: listFrom(question.options).map(({ label, description }) => ({
			label: textOf(label),
			description: textOf(description),
		})),
		answer: "",
	}));
}
