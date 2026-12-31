// What is in the file: the structure, the records in parts that fit into one message, what changed since a change, the
// links in both directions, and the history of a record.

import { read } from "./log.ts";
import type { Store } from "./store.ts";
import type {
	Action,
	Change,
	Color,
	Field,
	FieldType,
	HistoryLine,
	Option,
	RecordRow,
	Shape,
	Table,
	UndoState,
	Value,
	View,
	ViewConfig,
} from "./types.ts";

/** Which file this is, and how far it is: `change` grows with each change, `shape` with each one of the structure. */
export type Mark = { readonly base: string; readonly change: number; readonly shape: number };

/** Which file this is, and how far it is. */
export function markOf(store: Store): Mark {
	const base = store.one<{ id: string; shape: number }>("SELECT id, shape FROM base");
	const change = store.one<{ id: number | null }>("SELECT max(id) AS id FROM changes")?.id ?? 0;
	return { base: base?.id ?? "", change, shape: base?.shape ?? 0 };
}

/** The tables, fields and views. */
export function shapeOf(store: Store): Shape {
	const options = new Map<number, Option[]>();
	for (const { field_id, ...option } of store.all<{ field_id: number; id: number; name: string; color: Color }>(
		"SELECT field_id, id, name, color FROM options WHERE deleted = 0 ORDER BY position, id",
	)) {
		const list = options.get(field_id);
		if (list === undefined) options.set(field_id, [option]);
		else list.push(option);
	}
	const tables = store.all<Table>(
		`SELECT id, name, primary_field AS "primary" FROM tables WHERE deleted = 0 ORDER BY position, id`,
	);
	const live = new Set(tables.map(({ id }) => id));
	return {
		tables,
		fields: store
			.all<{ id: number; table: number; name: string; type: FieldType; target: number | null; inverse: string }>(
				`SELECT id, table_id AS "table", name, type, target_table AS target, inverse_name AS inverse
				FROM fields WHERE deleted = 0 ORDER BY position, id`,
			)
			.filter(({ table }) => live.has(table))
			.map((field): Field => ({ ...field, options: options.get(field.id) ?? [] })),
		views: store
			.all<{ id: number; table: number; name: string; config: string }>(
				`SELECT id, table_id AS "table", name, config FROM views WHERE deleted = 0 ORDER BY position, id`,
			)
			.filter(({ table }) => live.has(table))
			// Written by this program only, from a checked `ViewConfig`.
			.map((view): View => ({ ...view, config: JSON.parse(view.config) as ViewConfig })),
	};
}

/** A part of the records, in the order of their ids; `more` says that another part follows after the last one. */
export type Part = { readonly records: readonly RecordRow[]; readonly more: boolean };

/** The size in characters at which a part ends. */
const PART_SIZE = 200_000;

/** The most records in one part. */
const PART_RECORDS = 1_000;

/** The records after the id `after`. */
export function recordsAfter(store: Store, after: number): Part {
	const ids = store.all<{ id: number }>(
		`SELECT r.id FROM records r JOIN tables t ON t.id = r.table_id
		WHERE r.id > ? AND r.deleted = 0 AND t.deleted = 0 ORDER BY r.id LIMIT ?`,
		after,
		PART_RECORDS + 1,
	);
	return partOf(
		store,
		ids.map(({ id }) => id),
	);
}

/**
 * The records that a change after `since` touched, and the ids of those that are gone. A table that was deleted or came
 * back touches all its records.
 */
export type Delta = Part & { readonly gone: readonly number[] };

/** What changed after the change `since`, for the records after the id `after`. */
export function changedSince(store: Store, since: number, after: number): Delta {
	const touched = store.all<{ id: number; here: number }>(
		`SELECT i.id, coalesce(r.deleted = 0 AND t.deleted = 0, 0) AS here FROM (
			SELECT row_id AS id FROM change_items
			WHERE change_id > ? AND kind IN ('record', 'cell', 'linked') AND row_id > ?
			UNION
			SELECT m.id FROM change_items c JOIN records m ON m.table_id = c.row_id
			WHERE c.change_id > ? AND c.kind = 'table' AND m.id > ?
				AND json_extract(c.before, '$.deleted') IS NOT json_extract(c.after, '$.deleted')
			ORDER BY id LIMIT ?
		) i LEFT JOIN records r ON r.id = i.id LEFT JOIN tables t ON t.id = r.table_id ORDER BY i.id`,
		since,
		after,
		since,
		after,
		PART_RECORDS + 1,
	);
	const part = partOf(
		store,
		touched.filter(({ here }) => here === 1).map(({ id }) => id),
	);
	const last = part.more ? part.records.at(-1)?.id : touched.length > PART_RECORDS ? touched.at(-1)?.id : undefined;
	return {
		records: part.records,
		more: last !== undefined,
		gone: touched.filter(({ id, here }) => here === 0 && (last === undefined || id <= last)).map(({ id }) => id),
	};
}

/** The records with `ids`, up to the size of one part. */
function partOf(store: Store, ids: readonly number[]): Part {
	const records: RecordRow[] = [];
	let size = 0;
	for (const id of ids) {
		if (records.length === PART_RECORDS || size > PART_SIZE) return { records, more: true };
		const record = recordOf(store, id);
		if (record === undefined) continue;
		records.push(record);
		size += 60;
		for (const value of Object.values(record.values)) size += typeof value === "string" ? value.length + 10 : 20;
	}
	return { records, more: false };
}

/** A record, also a deleted one. */
export function recordOf(store: Store, id: number): RecordRow | undefined {
	const row = store.one<{ table: number; key: string }>(
		`SELECT table_id AS "table", key FROM records WHERE id = ?`,
		id,
	);
	if (row === undefined) return undefined;
	const values: Record<string, Value> = {};
	const off: number[] = [];
	for (const { field, type, value } of store.all<{ field: number; type: string; value: string | number | null }>(
		`SELECT c.field_id AS field, f.type, c.value FROM cells c JOIN fields f ON f.id = c.field_id
		WHERE c.record_id = ? AND (c.value IS NOT NULL OR f.type = 'checkbox')`,
		id,
	)) {
		const known = read(type, value);
		if (known !== null) values[field] = known;
		else off.push(field);
	}
	const links: Record<string, (number | string)[]> = {};
	for (const { field, to } of store.all<{ field: number; to: number | string }>(
		`SELECT field_id AS field, coalesce(to_record, to_key) AS "to" FROM links WHERE record_id = ?
		ORDER BY field_id, position`,
		id,
	)) {
		links[field] ??= [];
		links[field].push(to);
	}
	return { id, ...row, values: { ...values, ...links }, off };
}

/** One link: the record `from` names the record `to` in `field`. */
export type Link = { readonly field: number; readonly from: number; readonly to: number };

/** The links of a record in both directions. A deleted record has none. */
export function linksOf(
	store: Store,
	record: number,
): { readonly from: readonly Link[]; readonly to: readonly Link[] } {
	const select = `SELECT l.field_id AS field, l.record_id AS "from", l.to_record AS "to" FROM links l
		JOIN fields f ON f.id = l.field_id AND f.deleted = 0
		JOIN records a ON a.id = l.record_id AND a.deleted = 0 JOIN records b ON b.id = l.to_record AND b.deleted = 0
		JOIN tables t ON t.id = a.table_id AND t.deleted = 0 JOIN tables u ON u.id = b.table_id AND u.deleted = 0`;
	return {
		from: store.all<Link>(`${select} WHERE l.record_id = ? ORDER BY l.field_id, l.position`, record),
		to: store.all<Link>(`${select} WHERE l.to_record = ? ORDER BY l.field_id, l.record_id`, record),
	};
}

/** The most lines of a history that are read. */
const HISTORY_MAX = 200;

/** The newest lines of the history of a record, newest first. */
export function historyOf(store: Store, record: number): readonly HistoryLine[] {
	return store
		.all<{
			id: number;
			at: string;
			who: string;
			action: Action;
			subject: string;
			field: number | null;
			before: string | null;
			after: string | null;
		}>(
			`SELECT c.id, c.at, c.who, c.action, c.subject, i.field_id AS field, i.before, i.after
			FROM change_items i JOIN changes c ON c.id = i.change_id
			WHERE i.row_id = ? AND i.kind IN ('record', 'cell') ORDER BY i.change_id DESC, i.id LIMIT ?`,
			record,
			HISTORY_MAX,
		)
		.map(({ before, after, ...line }) => ({
			...line,
			before: line.field === null ? null : valueIn(before),
			after: line.field === null ? null : valueIn(after),
		}));
}

/** The value of a cell as the log has it. */
function valueIn(cell: string | null): Value | null {
	return cell === null ? null : (JSON.parse(cell) as { value: Value | null }).value;
}

/** What an undo and a redo would do now. */
export function undoStateOf(store: Store): UndoState {
	const select = "SELECT id, at, who, action, subject FROM changes WHERE action NOT IN ('undo', 'redo')";
	const undo = store.one<Change>(`${select} AND undone = 0 ORDER BY id DESC LIMIT 1`) ?? null;
	// A new change sets what was undone before it to 2: that is over.
	const redo = store.one<Change>(`${select} AND undone = 1 ORDER BY id LIMIT 1`) ?? null;
	return { undo, redo };
}
