// What a database of tables holds, as plain data: tables, fields, options, records with their values, saved views and the
// log of changes. No code of Node in here, so a page can load it too.

/** The types of a field, in the order in which a person is offered them. */
export const FIELD_TYPES = ["text", "long", "number", "checkbox", "date", "url", "select", "multi", "link"] as const;

/** The type of a field. */
export type FieldType = (typeof FIELD_TYPES)[number];

/** The colors of an option. A page decides how each one looks. */
export const COLORS = ["blue", "cyan", "teal", "green", "yellow", "orange", "red", "pink", "purple", "gray"] as const;

/** The color of an option. */
export type Color = (typeof COLORS)[number];

/** One choice of a select field. */
export type Option = { readonly id: number; readonly name: string; readonly color: Color };

/** Whether two lists have the same options in the same order. A new option has no id yet. */
export function sameOptions(
	a: readonly (Omit<Option, "id"> & { readonly id: number | null })[],
	b: readonly Option[],
): boolean {
	return (
		a.length === b.length &&
		a.every(({ id, name, color }, i) => id === b[i]!.id && name === b[i]!.name && color === b[i]!.color)
	);
}

/** A table. Its first field is `primary`: the text that names a record. */
export type Table = { readonly id: number; readonly name: string; readonly primary: number };

/** A field of a table. */
export type Field = {
	readonly id: number;
	readonly table: number;
	readonly name: string;
	readonly type: FieldType;
	/** The choices of a select field; empty for the other types. */
	readonly options: readonly Option[];
	/** The table that a link field points to. */
	readonly target: number | null;
	/** What the other side of a link is called there, such as "Runs here". `""`: it has no name. */
	readonly inverse: string;
};

/**
 * One value by the type of its field: a text (`text`, `long`, `url`, `date` as ISO 8601), a number, `true` (`checkbox`),
 * the id of an option (`select`), the ids of options (`multi`), or the targets of a link: the id of a record, or the key
 * of one that is not in the table yet. An empty value is not there.
 */
export type Value = string | number | boolean | readonly (number | string)[];

/** A record with its values by the id of their field. A value of a field that is not in the table is of a deleted one. */
export type RecordRow = {
	readonly id: number;
	readonly table: number;
	/** The stable name by which an import finds the record. */
	readonly key: string;
	readonly values: Readonly<Record<string, Value>>;
	/** The fields whose checkbox is known to be off. `values` has none for them, as for one that nobody set. */
	readonly off: readonly number[];
};

/** The conditions of a filter. */
export const OPERATORS = [
	"contains",
	"not-contains",
	"is",
	"is-not",
	"more",
	"less",
	"any-of",
	"none-of",
	"empty",
	"not-empty",
] as const;

/** A condition of a filter. */
export type Operator = (typeof OPERATORS)[number];

/** One condition: `value` is a text, a number or a date as text, or with `any-of` and `none-of` the ids of options. */
export type Rule = { readonly field: number; readonly op: Operator; readonly value: string | readonly number[] };

/** The records that a view shows. */
export type Filter = { readonly join: "and" | "or"; readonly rules: readonly Rule[] };

/** One order of a view. */
export type Sort = { readonly field: number; readonly down: boolean };

/** A field in a view: the list has the order, and `width` is in pixels. */
export type Column = { readonly field: number; readonly width: number; readonly hidden: boolean };

/** How a view shows its table. A field without a column is hidden. */
export type ViewConfig = {
	readonly layout: "grid";
	readonly columns: readonly Column[];
	readonly filter: Filter;
	readonly sorts: readonly Sort[];
	/** The field whose values make the groups. */
	readonly group: number | null;
};

/** A saved view of a table. */
export type View = { readonly id: number; readonly table: number; readonly name: string; readonly config: ViewConfig };

/** The tables with their fields and views, each list in its order. */
export type Shape = {
	readonly tables: readonly Table[];
	readonly fields: readonly Field[];
	readonly views: readonly View[];
};

/** What a change did. */
export const ACTIONS = [
	"add-record",
	"duplicate-record",
	"delete-record",
	"edit",
	"add-field",
	"duplicate-field",
	"change-field",
	"delete-field",
	"add-view",
	"duplicate-view",
	"change-view",
	"delete-view",
	"add-table",
	"rename-table",
	"delete-table",
	"import",
	"undo",
	"redo",
] as const;

/** What a change did. */
export type Action = (typeof ACTIONS)[number];

/** One change in the log. `subject` names what it changed: a record, a field, a view, a table or the source of an import. */
export type Change = {
	readonly id: number;
	/** ISO 8601, UTC. */
	readonly at: string;
	readonly who: string;
	readonly action: Action;
	readonly subject: string;
};

/** The newest changes of the log that can be undone and done again. */
export type UndoState = { readonly undo: Change | null; readonly redo: Change | null };

/** One line in the history of a record: a value before and after, or `field: null` for the record itself. */
export type HistoryLine = Change & {
	readonly field: number | null;
	readonly before: Value | null;
	readonly after: Value | null;
};

/** The width of a column that nobody set. */
export const DEFAULT_WIDTH = 180;

/** The smallest and the greatest width of a column. */
export const WIDTHS = { least: 60, most: 900 } as const;

/** The most characters that all texts of one record have together: a record goes to a page in one message. */
export const RECORD_TEXT_MAX = 120_000;

/** The most characters of a name of a table, a field, a view or an option. */
export const NAME_MAX = 100;

/** An empty view of `fields`, each one shown. */
export function plainConfig(fields: readonly number[]): ViewConfig {
	return {
		layout: "grid",
		columns: fields.map((field) => ({ field, width: DEFAULT_WIDTH, hidden: false })),
		filter: { join: "and", rules: [] },
		sorts: [],
		group: null,
	};
}
