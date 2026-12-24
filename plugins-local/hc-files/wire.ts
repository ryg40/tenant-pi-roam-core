// Reads the JSON of hc field by field (a trust boundary): a field of another type counts as not given.

/** A JSON object of hc. */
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
