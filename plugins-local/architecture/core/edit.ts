// What a person changes: values, records, fields, views and tables, one change in the log for each call, and the undo of
// the last one. Each call is one transaction.

import { randomUUID } from "node:crypto";
import { CoreError } from "./errors.ts";
import { type Author, type Cell, Change, cellOf, sameValue } from "./log.ts";
import { recordOf, shapeOf, undoStateOf } from "./read.ts";
import type { Store } from "./store.ts";
import {
	type Action,
	COLORS,
	type Color,
	DEFAULT_WIDTH,
	type Field,
	type FieldType,
	type Change as Logged,
	NAME_MAX,
	plainConfig,
	RECORD_TEXT_MAX,
	sameOptions,
	type Table,
	type Value,
	type View,
	type ViewConfig,
} from "./types.ts";
import { isDate, optionOf } from "./values.ts";

/** New values of a record by the id of their field; `null` empties one. */
export type NewValues = Readonly<Record<string, Value | null>>;

/** An option as a person wants it: `id` is `null` for a new one. */
export type NewOption = { readonly id: number | null; readonly name: string; readonly color: Color };

/** The options of a field: `from` is the list that the person saw, `to` the one that takes its place. */
export type NewOptions = { readonly from: readonly NewOption[]; readonly to: readonly NewOption[] };

/** A field as a person wants it. */
export type NewField = {
	readonly table: number;
	readonly name: string;
	readonly type: FieldType;
	readonly options: readonly NewOption[];
	/** The table that a link points to. */
	readonly target: number | null;
	readonly inverse: string;
};

/** Runs `act` as one change of the log. */
export function change<T>(
	store: Store,
	author: Author,
	action: Action,
	subject: string,
	act: (change: Change) => T,
): T {
	return store.write(() => {
		const now = new Change(store, author, action, subject);
		const result = act(now);
		now.finish();
		return result;
	});
}

/** Adds a record and answers its id. */
export function addRecord(store: Store, author: Author, table: number, values: NewValues): number {
	return change(store, author, "add-record", "", (now) => {
		const { fields, table: of } = tableOf(store, table);
		const cells = Object.entries(values).flatMap(([id, value]): [number, Cell][] => {
			const field = fieldIn(fields, Number(id));
			const checked = checkedValue(store, field, value, null);
			return checked === null ? [] : [[field.id, byPerson(checked)]];
		});
		const id = now.addRecord(table, newKey(), cells);
		checkSize(store, id);
		now.subject = labelOf(store, of, id);
		return id;
	});
}

/** Adds a copy of a record with its own values and links, and answers its id. */
export function duplicateRecord(store: Store, author: Author, record: number): number {
	return change(store, author, "duplicate-record", "", (now) => {
		const { row, table, fields } = liveRecord(store, record);
		const cells = fields.flatMap(({ id }): [number, Cell][] => {
			const value = row.values[id];
			if (value === undefined) return [];
			return [[id, byPerson(id === table.primary ? `${String(value)} copy` : value)]];
		});
		now.subject = labelOf(store, table, record);
		return now.addRecord(table.id, newKey(), cells);
	});
}

/** Deletes records. Their values and links stay in the file, so an undo brings them back. */
export function deleteRecords(store: Store, author: Author, records: readonly number[]): void {
	change(store, author, "delete-record", "", (now) => {
		const [first] = records;
		if (first === undefined) return;
		const { table } = liveRecord(store, first);
		now.subject = records.length === 1 ? labelOf(store, table, first) : `${records.length} records`;
		for (const record of records) now.markRecord(liveRecord(store, record).row.id, true);
	});
}

/**
 * Sets values of a record. A value that is the same already keeps its origin, so an import goes on to update it. With
 * `was`, the values that the caller saw, it writes nothing when one that it would replace is another one now.
 */
export function setValues(store: Store, author: Author, record: number, values: NewValues, was?: NewValues): void {
	change(store, author, "edit", "", (now) => {
		const { table, fields } = liveRecord(store, record);
		now.subject = labelOf(store, table, record);
		for (const [id, wanted] of Object.entries(values)) {
			const field = fieldIn(fields, Number(id));
			const before = cellOf(store, record, field.id);
			const value = checkedValue(store, field, wanted, before?.value ?? null);
			if (sameValue(before?.value ?? null, value)) continue;
			if (was !== undefined && !sameValue(before?.value ?? null, was[id] ?? null))
				throw new CoreError("moved", field.name);
			now.setCell(record, field.id, byPerson(value));
		}
		checkSize(store, record);
	});
}

/** Adds a field to a table and answers its id. */
export function addField(store: Store, author: Author, wanted: NewField): number {
	return change(store, author, "add-field", wanted.name, (now) => {
		tableOf(store, wanted.table);
		return putField(now, wanted);
	});
}

/** Adds a field inside a change. A view does not show it until its columns have it. */
export function putField(now: Change, wanted: NewField): number {
	const { store } = now;
	const name = freeName(
		wanted.name,
		shapeOf(store).fields.filter(({ table }) => table === wanted.table),
	);
	if (wanted.type === "link" && wanted.target === null) throw new CoreError("value", "a link needs a table");
	if (wanted.type === "link" && wanted.target !== null) tableOf(store, wanted.target);
	const id = now.add("field", {
		table_id: wanted.table,
		name,
		type: wanted.type,
		position: nextPosition(store, "fields"),
		target_table: wanted.type === "link" ? wanted.target : null,
		inverse_name: wanted.type === "link" ? inverseName(wanted.inverse) : "",
		deleted: 0,
	});
	if (wanted.type === "select" || wanted.type === "multi") putOptions(now, { id, options: [] }, wanted.options);
	return id;
}

/**
 * Changes the name, the name of the other side, or the options of a field. An option that is left out is deleted, so a
 * list that started from another one than the field has now is refused.
 */
export function changeField(
	store: Store,
	author: Author,
	id: number,
	next: { readonly name?: string; readonly inverse?: string; readonly options?: NewOptions },
): void {
	change(store, author, "change-field", "", (now) => {
		const { field, siblings } = liveField(store, id);
		now.subject = field.name;
		if (next.name !== undefined && next.name !== field.name)
			now.set("field", id, {
				name: freeName(
					next.name,
					siblings.filter((other) => other.id !== id),
				),
			});
		if (next.inverse !== undefined && field.type === "link")
			now.set("field", id, { inverse_name: inverseName(next.inverse) });
		if (next.options !== undefined) {
			if (field.type !== "select" && field.type !== "multi") throw new CoreError("value", field.name);
			if (!sameOptions(next.options.from, field.options)) throw new CoreError("moved", field.name);
			putOptions(now, field, next.options.to);
		}
	});
}

/** Adds an option to a select field and answers its id. */
export function addOption(store: Store, author: Author, id: number, name: string): number {
	return change(store, author, "change-field", "", (now) => {
		const { field } = liveField(store, id);
		if (field.type !== "select" && field.type !== "multi") throw new CoreError("value", field.name);
		now.subject = field.name;
		const added = { id: null, name, color: colorAt(field.options.length) };
		return putOptions(now, field, [...field.options, added]).at(-1)!;
	});
}

/** Adds a copy of a field with its values, beside it in each view that shows it, and answers its id. */
export function duplicateField(store: Store, author: Author, id: number): number {
	return change(store, author, "duplicate-field", "", (now) => {
		const { field, siblings } = liveField(store, id);
		now.subject = field.name;
		const copy = putField(now, {
			...field,
			name: copyName(field.name, siblings),
			options: field.options.map((option) => ({ ...option, id: null })),
		});
		const options = shapeOf(store).fields.find((one) => one.id === copy)?.options ?? [];
		const ids = new Map(field.options.map((option, i) => [option.id, options[i]!.id]));
		for (const { record } of store.all<{ record: number }>(
			"SELECT record_id AS record FROM cells WHERE field_id = ?",
			id,
		)) {
			const value = cellOf(store, record, id)?.value ?? null;
			if (value !== null) now.setCell(record, copy, byPerson(withOptions(field, value, ids)));
		}
		for (const view of shapeOf(store).views) {
			const at = view.config.columns.findIndex((column) => column.field === id);
			if (view.table !== field.table || at < 0) continue;
			const columns = view.config.columns.toSpliced(at + 1, 0, { ...view.config.columns[at]!, field: copy });
			now.set("view", view.id, { config: JSON.stringify({ ...view.config, columns }) });
		}
		return copy;
	});
}

/** Deletes a field. Its values stay in the file, so an undo brings them back. */
export function deleteField(store: Store, author: Author, id: number): void {
	change(store, author, "delete-field", "", (now) => {
		const { field, table } = liveField(store, id);
		if (table.primary === id) throw new CoreError("needed", field.name);
		now.subject = field.name;
		now.set("field", id, { deleted: 1 });
	});
}

/** Adds a view of a table and answers its id. Without a `config` it shows all fields. */
export function addView(store: Store, author: Author, table: number, name: string, config: ViewConfig | null): number {
	return change(store, author, "add-view", name, (now) => {
		const { fields } = tableOf(store, table);
		return putView(now, table, name, config ?? plainConfig(fields.map(({ id }) => id)));
	});
}

/** Adds a view inside a change. */
export function putView(now: Change, table: number, name: string, config: ViewConfig): number {
	return now.add("view", {
		table_id: table,
		name: freeName(
			name,
			shapeOf(now.store).views.filter((view) => view.table === table),
		),
		position: nextPosition(now.store, "views"),
		config: JSON.stringify(config),
		deleted: 0,
	});
}

/** Changes the name or the configuration of a view. */
export function changeView(
	store: Store,
	author: Author,
	id: number,
	next: { readonly name?: string; readonly config?: ViewConfig },
): void {
	change(store, author, "change-view", "", (now) => {
		const { view, siblings } = liveView(store, id);
		now.subject = view.name;
		if (next.name !== undefined && next.name !== view.name)
			now.set("view", id, {
				name: freeName(
					next.name,
					siblings.filter((other) => other.id !== id),
				),
			});
		if (next.config !== undefined) now.set("view", id, { config: JSON.stringify(next.config) });
	});
}

/** Adds a copy of a view and answers its id. */
export function duplicateView(store: Store, author: Author, id: number): number {
	return change(store, author, "duplicate-view", "", (now) => {
		const { view, siblings } = liveView(store, id);
		now.subject = view.name;
		return putView(now, view.table, copyName(view.name, siblings), view.config);
	});
}

/** Deletes a view. Its records stay. */
export function deleteView(store: Store, author: Author, id: number): void {
	change(store, author, "delete-view", "", (now) => {
		const { view, siblings } = liveView(store, id);
		if (siblings.length === 1) throw new CoreError("needed", view.name);
		now.subject = view.name;
		now.set("view", id, { deleted: 1 });
	});
}

/** Adds a table with the text field `Name` and the view `All`; answers the ids of the table and the view. */
export function addTable(
	store: Store,
	author: Author,
	name: string,
): { readonly table: number; readonly view: number } {
	return change(store, author, "add-table", name, (now) => {
		const table = putTable(now, name);
		const first = { table, name: "Name", type: "text", options: [], target: null, inverse: "" } as const;
		const field = putField(now, first);
		now.set("table", table, { primary_field: field });
		return { table, view: putView(now, table, "All", plainConfig([field])) };
	});
}

/** Adds a table without fields inside a change: its `primary_field` has to be set in the same one. */
export function putTable(now: Change, name: string): number {
	return now.add("table", {
		name: freeName(name, shapeOf(now.store).tables),
		position: nextPosition(now.store, "tables"),
		primary_field: null,
		deleted: 0,
	});
}

/** Gives a table another name. */
export function renameTable(store: Store, author: Author, id: number, name: string): void {
	change(store, author, "rename-table", "", (now) => {
		const { table } = tableOf(store, id);
		now.subject = table.name;
		now.set("table", id, {
			name: freeName(
				name,
				shapeOf(store).tables.filter((other) => other.id !== id),
			),
		});
	});
}

/** Deletes a table with its views. Its records stay in the file, so an undo brings all of it back. */
export function deleteTable(store: Store, author: Author, id: number): void {
	change(store, author, "delete-table", "", (now) => {
		const { table } = tableOf(store, id);
		if (shapeOf(store).tables.length === 1) throw new CoreError("needed", table.name);
		now.subject = table.name;
		now.set("table", id, { deleted: 1 });
	});
}

/** Undoes the change `expected`, when it still is the newest one that counts. */
export function undo(store: Store, author: Author, expected: number): Logged {
	return change(store, author, "undo", "", (now) => {
		const last = expectedOf(undoStateOf(store).undo, expected);
		now.subject = last.subject;
		now.takeBack(last.id);
		store.run("UPDATE changes SET undone = 1 WHERE id = ?", last.id);
		return last;
	});
}

/** Does the change `expected` again, when it is the one that was undone last. */
export function redo(store: Store, author: Author, expected: number): Logged {
	return change(store, author, "redo", "", (now) => {
		const last = expectedOf(undoStateOf(store).redo, expected);
		now.subject = last.subject;
		now.repeat(last.id);
		store.run("UPDATE changes SET undone = 0 WHERE id = ?", last.id);
		return last;
	});
}

function expectedOf(last: Logged | null, expected: number): Logged {
	if (last === null) throw new CoreError("nothing");
	if (last.id !== expected) throw new CoreError("moved");
	return last;
}

/** The key of a record that a person adds. */
export function newKey(): string {
	return `own:${randomUUID()}`;
}

/** The text that names a record: its first field, else its key. */
export function labelOf(store: Store, table: Table, record: number): string {
	const name = cellOf(store, record, table.primary)?.value;
	if (typeof name === "string") return name;
	return recordOf(store, record)?.key ?? "";
}

/** `value` when it fits to `field`, with `null` for an empty one. `before` is the value that is there now. */
export function checkedValue(store: Store, field: Field, value: Value | null, before: Value | null): Value | null {
	const wrong = () => new CoreError("value", field.name);
	if (value === null || value === "" || value === false) return null;
	switch (field.type) {
		case "text":
		case "long":
		case "url":
			if (typeof value !== "string") throw wrong();
			return value;
		case "date":
			if (typeof value !== "string" || !isDate(value)) throw wrong();
			return value;
		case "number":
			if (typeof value !== "number" || !Number.isFinite(value)) throw wrong();
			return value;
		case "checkbox":
			if (value !== true) throw wrong();
			return value;
		case "select":
			if (typeof value !== "number" || optionOf(field, value) === undefined) throw wrong();
			return value;
		case "multi":
			if (typeof value !== "object" || value.some((id) => optionOf(field, id) === undefined)) throw wrong();
			return value.length === 0 ? null : [...new Set(value)];
		case "link": {
			if (typeof value !== "object") throw wrong();
			// What is there already stays valid: a link to a deleted record, or to a key that no import brought yet.
			const known = new Set(typeof before === "object" && before !== null ? before : []);
			for (const to of value) {
				if (known.has(to)) continue;
				const table =
					typeof to === "number"
						? store.one<{ id: number }>("SELECT table_id AS id FROM records WHERE id = ? AND deleted = 0", to)?.id
						: undefined;
				if (table !== field.target) throw wrong();
			}
			return value.length === 0 ? null : [...new Set(value)];
		}
	}
}

/** Refuses a record whose texts are too long for one message to a page. */
export function checkSize(store: Store, record: number): void {
	const size = store.one<{ n: number | null }>(
		"SELECT sum(length(value)) AS n FROM cells WHERE record_id = ? AND typeof(value) = 'text'",
		record,
	)?.n;
	const links = store.one<{ n: number }>("SELECT count(*) AS n FROM links WHERE record_id = ?", record)?.n;
	if ((size ?? 0) + (links ?? 0) * 20 > RECORD_TEXT_MAX) throw new CoreError("too-large", String(RECORD_TEXT_MAX));
}

/** Writes the options of a field: `wanted` in its order. One that is left out is marked as deleted. */
export function putOptions(
	now: Change,
	field: Pick<Field, "id" | "options">,
	wanted: readonly NewOption[],
): readonly number[] {
	const names = new Set<string>();
	const ids = wanted.map((option, position) => {
		const name = checkedName(option.name);
		if (names.has(name.toLowerCase())) throw new CoreError("taken", name);
		names.add(name.toLowerCase());
		const row = { field_id: field.id, name, color: option.color, position, deleted: 0 };
		if (option.id === null) return now.add("option", row);
		if (optionOf({ ...NO_FIELD, ...field }, option.id) === undefined) throw new CoreError("gone", option.name);
		now.set("option", option.id, row);
		return option.id;
	});
	for (const { id } of field.options) if (!ids.includes(id)) now.set("option", id, { deleted: 1 });
	return ids;
}

const NO_FIELD: Field = { id: 0, table: 0, name: "", type: "select", options: [], target: null, inverse: "" };

/** The color of the option number `n` of a field. */
export function colorAt(n: number): Color {
	return COLORS[n % COLORS.length]!;
}

function withOptions({ type }: Field, value: Value, ids: ReadonlyMap<number, number>): Value {
	if (type === "select") return ids.get(Number(value)) ?? value;
	return type === "multi" && typeof value === "object" ? value.flatMap((id) => ids.get(Number(id)) ?? []) : value;
}

function byPerson(value: Value | null): Cell {
	return { value, source: null, collected: null };
}

/** A table that is there, with its fields. */
export function tableOf(store: Store, id: number): { readonly table: Table; readonly fields: readonly Field[] } {
	const shape = shapeOf(store);
	const table = shape.tables.find((one) => one.id === id);
	if (table === undefined) throw new CoreError("gone", "table");
	return { table, fields: shape.fields.filter((field) => field.table === id) };
}

function liveRecord(store: Store, id: number) {
	const isHere = store.one("SELECT 1 FROM records WHERE id = ? AND deleted = 0", id) !== undefined;
	const row = isHere ? recordOf(store, id) : undefined;
	if (row === undefined) throw new CoreError("gone", "record");
	return { row, ...tableOf(store, row.table) };
}

function liveField(store: Store, id: number) {
	const field = shapeOf(store).fields.find((one) => one.id === id);
	if (field === undefined) throw new CoreError("gone", "field");
	const { table, fields } = tableOf(store, field.table);
	return { field, table, siblings: fields };
}

function liveView(store: Store, id: number) {
	const { views } = shapeOf(store);
	const view: View | undefined = views.find((one) => one.id === id);
	if (view === undefined) throw new CoreError("gone", "view");
	return { view, siblings: views.filter(({ table }) => table === view.table) };
}

function fieldIn(fields: readonly Field[], id: number): Field {
	const field = fields.find((one) => one.id === id);
	if (field === undefined) throw new CoreError("gone", "field");
	return field;
}

function inverseName(name: string): string {
	return name.trim() === "" ? "" : checkedName(name);
}

/** A name without spaces around it. */
export function checkedName(name: string): string {
	const trimmed = name.trim();
	if (trimmed === "" || trimmed.length > NAME_MAX || /\p{Cc}/u.test(trimmed)) throw new CoreError("name", trimmed);
	return trimmed;
}

function freeName(name: string, others: readonly { readonly name: string }[]): string {
	const checked = checkedName(name);
	if (others.some((other) => other.name.toLowerCase() === checked.toLowerCase()))
		throw new CoreError("taken", checked);
	return checked;
}

function copyName(name: string, others: readonly { readonly name: string }[]): string {
	const taken = new Set(others.map((other) => other.name.toLowerCase()));
	const base = name.slice(0, NAME_MAX - 10);
	let copy = `${base} copy`;
	for (let n = 2; taken.has(copy.toLowerCase()); n++) copy = `${base} copy ${n}`;
	return copy;
}

function nextPosition(store: Store, from: "tables" | "fields" | "views"): number {
	return (store.one<{ last: number | null }>(`SELECT max(position) AS last FROM ${from}`)?.last ?? 0) + 1;
}

/** The column of a field that a view starts to show. */
export function columnOf(field: number) {
	return { field, width: DEFAULT_WIDTH, hidden: false };
}
