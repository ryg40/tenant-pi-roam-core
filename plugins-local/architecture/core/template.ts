// The first tables, fields and views of a new file, written down as data with names in place of ids.

import { columnOf, putField, putTable, putView } from "./edit.ts";
import { Change } from "./log.ts";
import { shapeOf } from "./read.ts";
import type { Store } from "./store.ts";
import type { Color, Field, FieldType, ViewConfig } from "./types.ts";

/** A field of a template. `target` is the name of a table of the same template. */
type TemplateField = {
	readonly name: string;
	readonly type: FieldType;
	readonly options?: readonly (readonly [name: string, color: Color])[];
	readonly target?: string;
	readonly inverse?: string;
};

/** A view of a template: the fields that it shows with their width, and the options of one field that it is about. */
type TemplateView = {
	readonly name: string;
	readonly only?: { readonly field: string; readonly options: readonly string[] };
	readonly group?: string;
	readonly sorts?: readonly string[];
	readonly columns: readonly (readonly [field: string, width: number])[];
};

/** The first content of a file. The first field of each table names its records, so it is a `text`. */
export type Template = {
	readonly tables: readonly {
		readonly name: string;
		readonly fields: readonly TemplateField[];
		readonly views: readonly TemplateView[];
	}[];
};

/** Writes a template into a new file. It is the start of the file, so the log is empty after it. */
export function fillFrom(template: Template): (store: Store) => void {
	return (store) => {
		const now = new Change(store, { who: "", at: new Date() }, "add-table", "");
		const tables = new Map(template.tables.map(({ name }) => [name, putTable(now, name)]));
		for (const { name, fields, views } of template.tables) {
			const table = tables.get(name)!;
			const [first] = fields.map((field) =>
				putField(now, {
					table,
					name: field.name,
					type: field.type,
					options: (field.options ?? []).map(([option, color]) => ({ id: null, name: option, color })),
					target: field.target === undefined ? null : (tables.get(field.target) ?? null),
					inverse: field.inverse ?? "",
				}),
			);
			now.set("table", table, { primary_field: first ?? null });
			const made = shapeOf(store).fields.filter((field) => field.table === table);
			for (const view of views) putView(now, table, view.name, configOf(view, made));
		}
		now.finish();
		store.exec("DELETE FROM change_items; DELETE FROM changes;");
	};
}

function configOf({ only, group, sorts, columns }: TemplateView, fields: readonly Field[]): ViewConfig {
	const named = (name: string) => {
		const field = fields.find((one) => one.name === name);
		if (field === undefined) throw new Error(`the template names a field that it does not have: ${name}`);
		return field;
	};
	const about = only === undefined ? undefined : { field: named(only.field), options: only.options };
	const shown = columns.map(([name, width]) => ({ ...columnOf(named(name).id), width }));
	const hidden = fields.filter(({ id }) => !shown.some(({ field }) => field === id));
	return {
		layout: "grid",
		columns: [...shown, ...hidden.map(({ id }) => ({ ...columnOf(id), hidden: true }))],
		filter: {
			join: "and",
			rules:
				about === undefined
					? []
					: [
							{
								field: about.field.id,
								op: "any-of",
								value: about.field.options
									.filter(({ name }) => about.options.includes(name))
									.map(({ id }) => id),
							},
						],
		},
		sorts: (sorts ?? []).map((name) => ({ field: named(name).id, down: false })),
		group: group === undefined ? null : named(group).id,
	};
}
