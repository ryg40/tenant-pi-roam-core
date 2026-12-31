// A table as a file of the format `architecture-import/1`. Without code of Node, so a page can make one too.

import type { Field, RecordRow, Shape, Table, Value } from "./types.ts";
import { optionOf } from "./values.ts";

/** The name of the format. */
export const FORMAT = "architecture-import/1";

/** All records of a table as a file of the format, which an import takes into another database. */
export function exportFile(
	table: Table,
	shape: Shape,
	records: readonly RecordRow[],
	source: string,
	collected: Date,
): string {
	const fields = shape.fields.filter((field) => field.table === table.id);
	const keys = new Map(records.map(({ id, key }) => [id, key]));
	return `${JSON.stringify(
		{
			format: FORMAT,
			source,
			table: table.name,
			collected: collected.toISOString(),
			records: records
				.filter((record) => record.table === table.id)
				.map(({ key, values, off }) => ({
					key,
					values: Object.fromEntries(
						fields.flatMap((field): [string, unknown][] => {
							const value = values[field.id] ?? (off.includes(field.id) ? false : undefined);
							const out = value === undefined ? undefined : written(field, value, keys);
							return out === undefined ? [] : [[field.name, out]];
						}),
					),
				})),
		},
		null,
		"\t",
	)}\n`;
}

function written(field: Field, value: Value, keys: ReadonlyMap<number, string>): unknown {
	if (field.type === "select") return optionOf(field, value)?.name;
	if (typeof value !== "object") return value;
	const list = value.flatMap((one) => {
		if (field.type === "multi") return optionOf(field, one)?.name ?? [];
		return typeof one === "string" ? one : (keys.get(one) ?? []);
	});
	return list.length === 0 ? undefined : list;
}
