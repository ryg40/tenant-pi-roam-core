// A view as CSV (RFC 4180): the shown fields as columns, in the order of the view. Without code of Node.

import { groupedBy, shownBy } from "./query.ts";
import type { Field, RecordRow, View } from "./types.ts";
import { type Names, textOf } from "./values.ts";

/** The shown fields of `view`, in its order. */
export function shownFields({ config }: View, fields: readonly Field[]): readonly Field[] {
	const byId = new Map(fields.map((field) => [field.id, field]));
	return config.columns.flatMap(({ field, hidden }) => (hidden ? [] : (byId.get(field) ?? [])));
}

/** The records that `view` shows, group after group. `fields` are those of its table. */
export function recordsOf(
	{ config }: View,
	fields: readonly Field[],
	records: readonly RecordRow[],
	names: Names,
	search: string,
): readonly RecordRow[] {
	const shown = shownBy(config, fields, records, names, search);
	const group = fields.find(({ id }) => id === config.group);
	return group === undefined ? shown : groupedBy(group, shown, names).flatMap(({ records: rows }) => rows);
}

/** `records` as CSV, with the names of `columns` in the first line. */
export function csvOf(columns: readonly Field[], records: readonly RecordRow[], names: Names): string {
	const lines = [
		columns.map(({ name }) => quoted(name)),
		...records.map(({ values }) =>
			columns.map((field) => {
				const text = textOf(field, values[field.id], names);
				return field.type === "number" ? text : quoted(text);
			}),
		),
	];
	return lines.map((line) => `${line.join(",")}\r\n`).join("");
}

/** A program for tables runs a text that starts with one of these signs as a formula: a `'` before it keeps it a text. */
function quoted(text: string): string {
	const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
	return /[",\r\n]/.test(safe) || safe !== text ? `"${safe.replaceAll('"', '""')}"` : safe;
}
