// Values as text and from text, by the type of their field: for a page, for CSV, for the clipboard and for a command.
// Without code of Node, so a page can load it.

import type { Field, Option, RecordRow, Value } from "./types.ts";

/** The names of records, for the values of links. A target that is not there has none. */
export type Names = (target: number | string) => string | undefined;

/** `value` as a person reads it in one line. Dates stay as they are written. */
export function textOf(field: Field, value: Value | undefined, names: Names): string {
	return partsOf(field, value, names).join(", ");
}

/** The parts of a value: one for each option or link, else at most one. */
export function partsOf(field: Field, value: Value | undefined, names: Names): readonly string[] {
	if (value === undefined) return [];
	if (typeof value === "object")
		return value.flatMap((one) => {
			const name = field.type === "link" ? names(one) : optionOf(field, one)?.name;
			return name === undefined ? [] : [name];
		});
	if (field.type === "select") return optionOf(field, value)?.name === undefined ? [] : [optionOf(field, value)!.name];
	return [typeof value === "boolean" ? "Yes" : String(value)];
}

/** The option with the id `id`. */
export function optionOf(field: Field, id: Value | number | string): Option | undefined {
	return field.options.find((option) => option.id === id);
}

/** The option with this name; without regard to case when none has it exactly. */
export function optionNamed(options: readonly Option[], name: string): Option | undefined {
	const lower = name.trim().toLowerCase();
	return (
		options.find((option) => option.name === name) ?? options.find((option) => option.name.toLowerCase() === lower)
	);
}

/** Whether `text` is a date of ISO 8601: a day, or a day with a time. */
export function isDate(text: string): boolean {
	const [, year, month, day] =
		/^(\d{4})-(\d\d)-(\d\d)(?:T\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:?\d\d)?)?$/.exec(text) ?? [];
	if (year === undefined) return false;
	const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
	return (
		date.getUTCMonth() === Number(month) - 1 && date.getUTCDate() === Number(day) && !Number.isNaN(Date.parse(text))
	);
}

/** The address of a link that a page may open; `undefined` for another kind of address. */
export function webAddress(text: string): string | undefined {
	return /^https?:\/\/[^\s]+$/i.test(text) ? text : undefined;
}

/** What a typed or pasted text means: a value, an emptied cell, or a text that does not fit. */
export type Typed =
	| { readonly kind: "value"; readonly value: Value | null }
	| { readonly kind: "wrong"; readonly part: string; readonly why: "unfit" | "twice" };

/** Answers the record that a name or a key means; `"twice"` when it can mean more than one. */
type Find = (name: string) => number | "twice" | undefined;

/** The one of `records` that has `text` as its name or its key. A key does not win over the name of another record. */
export function recordMeant(
	records: readonly RecordRow[],
	nameOf: (record: RecordRow) => string,
	text: string,
): ReturnType<Find> {
	const lower = text.toLowerCase();
	const meant = records.filter((one) => one.key === text || nameOf(one).toLowerCase() === lower);
	return meant.length > 1 ? "twice" : meant[0]?.id;
}

/** The ids of those `records` that a person tells apart only by the key: `recordMeant` finds two for a name or a key. */
export function unclearRecords(
	records: readonly RecordRow[],
	nameOf: (record: RecordRow) => string,
): ReadonlySet<number> {
	const named = new Map<string, number[]>();
	for (const one of records) {
		const lower = nameOf(one).toLowerCase();
		const ids = named.get(lower);
		if (ids === undefined) named.set(lower, [one.id]);
		else ids.push(one.id);
	}
	const unclear = new Set([...named.values()].filter((ids) => ids.length > 1).flat());
	for (const { id, key } of records)
		for (const other of named.get(key.toLowerCase()) ?? []) if (other !== id) unclear.add(id).add(other);
	return unclear;
}

/** The value of `text` in `field`. */
export function typedValue(field: Field, text: string, find: Find): Typed {
	const trimmed = text.trim();
	if (trimmed === "") return { kind: "value", value: null };
	switch (field.type) {
		case "text":
		case "url":
			return { kind: "value", value: trimmed.replace(/\s*[\r\n]+\s*/g, " ") };
		case "long":
			return { kind: "value", value: text };
		case "number": {
			const number = Number(trimmed.replace(/[\s,_](?=\d{3}(?:\D|$))/g, ""));
			return Number.isFinite(number)
				? { kind: "value", value: number }
				: { kind: "wrong", part: trimmed, why: "unfit" };
		}
		case "checkbox":
			if (/^(?:yes|true|1|x|checked)$/i.test(trimmed)) return { kind: "value", value: true };
			return /^(?:no|false|0)$/i.test(trimmed)
				? { kind: "value", value: null }
				: { kind: "wrong", part: trimmed, why: "unfit" };
		case "date":
			return isDate(trimmed) ? { kind: "value", value: trimmed } : { kind: "wrong", part: trimmed, why: "unfit" };
		case "select": {
			const option = optionNamed(field.options, trimmed);
			return option === undefined
				? { kind: "wrong", part: trimmed, why: "unfit" }
				: { kind: "value", value: option.id };
		}
		case "multi":
			return listOf(trimmed, (part) => optionNamed(field.options, part)?.id);
		case "link": {
			// A name can have a comma in it: first the whole text as one name.
			const whole = find(trimmed);
			if (whole === "twice") return { kind: "wrong", part: trimmed, why: "twice" };
			return whole === undefined ? listOf(trimmed, find) : { kind: "value", value: [whole] };
		}
	}
}

function listOf(text: string, find: Find): Typed {
	const found = new Set<number>();
	for (const part of text.split(/[,\n]/)) {
		if (part.trim() === "") continue;
		const one = find(part.trim());
		if (one === undefined) return { kind: "wrong", part: part.trim(), why: "unfit" };
		if (one === "twice") return { kind: "wrong", part: part.trim(), why: "twice" };
		found.add(one);
	}
	return { kind: "value", value: found.size === 0 ? null : [...found] };
}
