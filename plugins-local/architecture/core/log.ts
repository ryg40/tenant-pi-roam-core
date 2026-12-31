// The log of changes. Each write of a table, a field, an option, a view, a record or a cell goes through a `Change` here,
// which keeps the row before and after it. So the last change can be undone, and done again.

import { CoreError } from "./errors.ts";
import { makeReadable } from "./readable.ts";
import type { Store } from "./store.ts";
import type { Action, Value } from "./types.ts";

/** Who changes something, and when. */
export type Author = { readonly who: string; readonly at: Date };

/** A value in a cell. `source` is the import that wrote it; `null`: a person did. A `null` value was emptied. */
export type Cell = {
	readonly value: Value | null;
	readonly source: string | null;
	/** The time of the file from which it came. */
	readonly collected: string | null;
};

/** The columns of the rows that hold the structure, by the kind of the row. */
const STRUCTURE = {
	table: { from: "tables", columns: ["name", "position", "primary_field", "deleted"] },
	field: {
		from: "fields",
		columns: ["table_id", "name", "type", "position", "target_table", "inverse_name", "deleted"],
	},
	option: { from: "options", columns: ["field_id", "name", "color", "position", "deleted"] },
	view: { from: "views", columns: ["table_id", "name", "position", "config", "deleted"] },
} as const;

/** The kind of a row that belongs to the structure. */
type Structure = keyof typeof STRUCTURE;

/** The columns of each kind of row, as SQLite holds them. */
type Rows = {
	table: { name: string; position: number; primary_field: number | null; deleted: number };
	field: {
		table_id: number;
		name: string;
		type: string;
		position: number;
		target_table: number | null;
		inverse_name: string;
		deleted: number;
	};
	option: { field_id: number; name: string; color: string; position: number; deleted: number };
	view: { table_id: number; name: string; position: number; config: string; deleted: number };
};

/** A record row; in the log the cells that it was made with, or had when it went, are beside it. */
type RecordState = {
	readonly table_id: number;
	readonly key: string;
	readonly created: string;
	readonly deleted: number;
	readonly cells?: readonly (readonly [field: number, cell: Cell])[];
};

type Item = {
	readonly id: number;
	readonly kind: Structure | "record" | "cell" | "linked";
	readonly row_id: number;
	readonly field_id: number | null;
	readonly before: string | null;
	readonly after: string | null;
};

/** One change under way, inside a transaction of its store. */
export class Change {
	readonly store: Store;
	readonly at: string;
	readonly #who: string;
	readonly #action: Action;
	/** What it changes, for the log. It can be set until the end of the change. */
	subject: string;
	#id: number | undefined;
	#structure = false;

	constructor(store: Store, author: Author, action: Action, subject: string) {
		this.store = store;
		this.at = author.at.toISOString();
		this.#who = author.who;
		this.#action = action;
		this.subject = subject;
	}

	/** Whether anything was changed so far. */
	get isEmpty(): boolean {
		return this.#id === undefined;
	}

	/** Adds a row of the structure and answers its id. */
	add<K extends Structure>(kind: K, row: Rows[K]): number {
		const { from, columns } = STRUCTURE[kind];
		const values = columns.map((column) => valueIn(row, column));
		const id = this.store.run(
			`INSERT INTO ${from} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`,
			...values,
		);
		this.#log(kind, id, null, null, JSON.stringify(row));
		this.#structure = true;
		return id;
	}

	/** Changes columns of a row of the structure. */
	set<K extends Structure>(kind: K, id: number, next: Partial<Rows[K]>): void {
		const before = this.#rowOf(kind, id);
		if (before === undefined) throw new CoreError("gone", kind);
		const after = { ...before, ...next };
		if (STRUCTURE[kind].columns.every((column) => valueIn(before, column) === valueIn(after, column))) return;
		this.#putRow(kind, id, after);
		this.#log(kind, id, null, JSON.stringify(before), JSON.stringify(after));
	}

	/** Adds a record with its first values. Links that wait for its key find it now. */
	addRecord(table: number, key: string, cells: readonly (readonly [field: number, cell: Cell])[]): number {
		const state: RecordState = { table_id: table, key, created: this.at, deleted: 0 };
		const id = this.store.run(
			"INSERT INTO records (table_id, key, created) VALUES (?, ?, ?)",
			state.table_id,
			state.key,
			state.created,
		);
		for (const [field, cell] of cells) this.#putCell(id, field, cell);
		this.#log("record", id, null, null, JSON.stringify({ ...state, cells }));
		this.#resolve(id, state);
		return id;
	}

	/** Marks a record as deleted, or takes the mark away. Its values and the links to it stay in the file. */
	markRecord(id: number, isDeleted: boolean): void {
		const before = this.#recordOf(id);
		if (before === undefined) throw new CoreError("gone", "record");
		const after = { ...before, deleted: isDeleted ? 1 : 0 };
		if (before.deleted === after.deleted) return;
		this.store.run("UPDATE records SET deleted = ? WHERE id = ?", after.deleted, id);
		this.#log("record", id, null, JSON.stringify(before), JSON.stringify(after));
	}

	/** Writes one value; `null` takes the cell away, as if nobody ever wrote it. */
	setCell(record: number, field: number, cell: Cell | null): void {
		const before = cellOf(this.store, record, field);
		if (before === null ? cell === null : cell !== null && sameCell(before, cell)) return;
		this.#putCell(record, field, cell);
		this.#log("cell", record, field, before && JSON.stringify(before), cell && JSON.stringify(cell));
	}

	/** Takes back all that the change `id` did. */
	takeBack(id: number): void {
		const items = this.#itemsOf(id);
		for (const item of items.reverse()) this.#apply(item, item.after, item.before);
	}

	/** Does all that the change `id` did again. */
	repeat(id: number): void {
		for (const item of this.#itemsOf(id)) this.#apply(item, item.before, item.after);
	}

	/** Ends the change: the readable views of SQLite follow a change of the structure. */
	finish(): void {
		this.store.changed = this.#id;
		if (this.#id === undefined) return;
		this.store.run("UPDATE changes SET subject = ? WHERE id = ?", this.subject, this.#id);
		// What was undone before a new change stays in the log, but nobody can do it again.
		if (this.#action !== "undo" && this.#action !== "redo")
			this.store.run("UPDATE changes SET undone = 2 WHERE undone = 1");
		if (!this.#structure) return;
		this.store.run("UPDATE base SET shape = shape + 1");
		makeReadable(this.store);
	}

	#itemsOf(change: number): Item[] {
		return this.store.all<Item>(
			"SELECT id, kind, row_id, field_id, before, after FROM change_items WHERE change_id = ? ORDER BY id",
			change,
		);
	}

	#apply({ kind, row_id: id, field_id: field }: Item, from: string | null, to: string | null): void {
		switch (kind) {
			case "linked":
				// Follows from the record that came or went: `#resolve` and `#removeRecord` write it again.
				return;
			case "cell": {
				// The log is written by this class only: its texts are the types above.
				if (field !== null) this.#putCell(id, field, to === null ? null : (JSON.parse(to) as Cell));
				break;
			}
			case "record": {
				const next = to === null ? undefined : (JSON.parse(to) as RecordState);
				if (next === undefined) this.#removeRecord(id);
				else if (from === null) {
					this.store.run(
						"INSERT INTO records (id, table_id, key, created, deleted) VALUES (?, ?, ?, ?, ?)",
						id,
						next.table_id,
						next.key,
						next.created,
						next.deleted,
					);
					for (const [cellField, cell] of next.cells ?? []) this.#putCell(id, cellField, cell);
					this.#resolve(id, next);
				} else this.store.run("UPDATE records SET deleted = ? WHERE id = ?", next.deleted, id);
				break;
			}
			default:
				if (to === null) {
					this.store.run(`DELETE FROM ${STRUCTURE[kind].from} WHERE id = ?`, id);
					this.#structure = true;
				} else this.#putRow(kind, id, JSON.parse(to) as Rows[typeof kind]);
		}
		this.#log(kind, id, field, from, to);
	}

	/** Removes a record that never was, by an undo of the change that added it. A link to its key waits for it again. */
	#removeRecord(id: number): void {
		const state = this.#recordOf(id);
		if (state === undefined) return;
		for (const { record_id } of this.store.all<{ record_id: number }>(
			"SELECT DISTINCT record_id FROM links WHERE to_record = ? AND record_id <> ?",
			id,
			id,
		))
			this.#log("linked", record_id, null, null, null);
		this.store.run("UPDATE links SET to_key = ?, to_record = NULL WHERE to_record = ?", state.key, id);
		this.store.run("DELETE FROM links WHERE record_id = ?", id);
		this.store.run("DELETE FROM cells WHERE record_id = ?", id);
		this.store.run("DELETE FROM records WHERE id = ?", id);
	}

	/** Points the links that wait for the key of a new record to it. */
	#resolve(id: number, { table_id: table, key }: RecordState): void {
		const waiting = this.store.all<{ record_id: number; field_id: number; position: number }>(
			`SELECT l.record_id, l.field_id, l.position FROM links l JOIN fields f ON f.id = l.field_id
			WHERE l.to_key = ? AND f.target_table = ?`,
			key,
			table,
		);
		for (const { record_id, field_id, position } of waiting)
			this.store.run(
				"UPDATE links SET to_record = ?, to_key = NULL WHERE record_id = ? AND field_id = ? AND position = ?",
				id,
				record_id,
				field_id,
				position,
			);
		for (const record of new Set(waiting.map(({ record_id }) => record_id)))
			if (record !== id) this.#log("linked", record, null, null, null);
	}

	#rowOf<K extends Structure>(kind: K, id: number): Rows[K] | undefined {
		const { from, columns } = STRUCTURE[kind];
		return this.store.one<Rows[K]>(`SELECT ${columns.join(", ")} FROM ${from} WHERE id = ?`, id);
	}

	#putRow<K extends Structure>(kind: K, id: number, row: Rows[K]): void {
		const { from, columns } = STRUCTURE[kind];
		this.store.run(
			`INSERT INTO ${from} (id, ${columns.join(", ")}) VALUES (?, ${columns.map(() => "?").join(", ")})
			ON CONFLICT (id) DO UPDATE SET ${columns.map((column) => `${column} = excluded.${column}`).join(", ")}`,
			id,
			...columns.map((column) => valueIn(row, column)),
		);
		this.#structure = true;
	}

	#recordOf(id: number): RecordState | undefined {
		return this.store.one<RecordState>("SELECT table_id, key, created, deleted FROM records WHERE id = ?", id);
	}

	#putCell(record: number, field: number, cell: Cell | null): void {
		this.store.run("DELETE FROM links WHERE record_id = ? AND field_id = ?", record, field);
		if (cell === null) {
			this.store.run("DELETE FROM cells WHERE record_id = ? AND field_id = ?", record, field);
			return;
		}
		const isLink = this.store.one<{ type: string }>("SELECT type FROM fields WHERE id = ?", field)?.type === "link";
		this.store.run(
			"INSERT OR REPLACE INTO cells (record_id, field_id, value, source, collected) VALUES (?, ?, ?, ?, ?)",
			record,
			field,
			isLink ? null : stored(cell.value),
			cell.source,
			cell.collected,
		);
		if (!isLink || typeof cell.value !== "object" || cell.value === null) return;
		for (const [position, to] of cell.value.entries()) {
			const target = typeof to === "number" ? to : this.#waitingFor(field, to);
			this.store.run(
				"INSERT INTO links (record_id, field_id, position, to_record, to_key) VALUES (?, ?, ?, ?, ?)",
				record,
				field,
				position,
				typeof target === "number" ? target : null,
				typeof target === "number" ? null : target,
			);
		}
	}

	/** The record with `key` when it is there now, else the key. */
	#waitingFor(field: number, key: string): number | string {
		return (
			this.store.one<{ id: number }>(
				"SELECT r.id FROM records r JOIN fields f ON f.target_table = r.table_id WHERE f.id = ? AND r.key = ?",
				field,
				key,
			)?.id ?? key
		);
	}

	#log(kind: Item["kind"], row: number, field: number | null, before: string | null, after: string | null): void {
		this.#id ??= this.store.run(
			"INSERT INTO changes (at, who, action, subject) VALUES (?, ?, ?, ?)",
			this.at,
			this.#who,
			this.#action,
			this.subject,
		);
		this.store.run(
			"INSERT INTO change_items (change_id, kind, row_id, field_id, before, after) VALUES (?, ?, ?, ?, ?, ?)",
			this.#id,
			kind,
			row,
			field,
			before,
			after,
		);
	}
}

/** One value as it is in the file, or `null` without a cell. */
export function cellOf(store: Store, record: number, field: number): Cell | null {
	const row = store.one<{
		value: string | number | null;
		source: string | null;
		collected: string | null;
		type: string;
	}>(
		`SELECT c.value, c.source, c.collected, f.type FROM cells c JOIN fields f ON f.id = c.field_id
		WHERE c.record_id = ? AND c.field_id = ?`,
		record,
		field,
	);
	if (row === undefined) return null;
	const value = row.type === "link" ? linksOf(store, record, field) : read(row.type, row.value);
	return { value, source: row.source, collected: row.collected };
}

/** A value of the column `cells.value`, by the type of its field. */
export function read(type: string, value: string | number | null): Value | null {
	if (value === null) return null;
	if (type === "checkbox") return value === 1;
	// `stored` wrote the list.
	return type === "multi" ? (JSON.parse(String(value)) as number[]) : value;
}

/** Whether two values are the same one. */
export function sameValue(a: Value | null, b: Value | null): boolean {
	if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return a === b;
	return a.length === b.length && a.every((one, i) => one === b[i]);
}

function sameCell(a: Cell, b: Cell): boolean {
	return a.source === b.source && a.collected === b.collected && sameValue(a.value, b.value);
}

function linksOf(store: Store, record: number, field: number): Value | null {
	const links = store.all<{ to: number | string }>(
		`SELECT coalesce(to_record, to_key) AS "to" FROM links WHERE record_id = ? AND field_id = ? ORDER BY position`,
		record,
		field,
	);
	return links.length === 0 ? null : links.map(({ to }) => to);
}

function stored(value: Value | null): string | number | null {
	if (value === null || typeof value === "string" || typeof value === "number") return value;
	return typeof value === "boolean" ? (value ? 1 : 0) : JSON.stringify(value);
}

/** The value of a column that `STRUCTURE` names for the kind of `row`. */
function valueIn(row: object, column: string): string | number | null {
	// `Rows` and `STRUCTURE` name the same columns; TypeScript cannot follow a kind that is a parameter.
	return (row as Record<string, string | number | null>)[column] ?? null;
}
