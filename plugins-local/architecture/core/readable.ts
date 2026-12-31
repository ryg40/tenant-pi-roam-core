// One view of SQLite for each table, with the names of the fields as columns. It is for a person with the program
// `sqlite3`; nothing in this program reads it.

import type { Store } from "./store.ts";

/** Makes these views again from the tables and fields that are there now. */
export function makeReadable(store: Store): void {
	for (const { name } of store.all<{ name: string }>("SELECT name FROM sqlite_schema WHERE type = 'view'"))
		store.exec(`DROP VIEW ${quoted(name)}`);
	const taken = new Set(
		store.all<{ name: string }>("SELECT name FROM sqlite_schema").map(({ name }) => name.toLowerCase()),
	);
	const tables = store.all<{ id: number; name: string; primary_field: number }>(
		"SELECT id, name, primary_field FROM tables WHERE deleted = 0 ORDER BY position, id",
	);
	const primaries = new Map(tables.map(({ id, primary_field }) => [id, primary_field]));
	for (const { id, name } of tables) {
		const fields = store.all<{ id: number; name: string; type: string; target_table: number | null }>(
			"SELECT id, name, type, target_table FROM fields WHERE table_id = ? AND deleted = 0 ORDER BY position, id",
			id,
		);
		const columns = new Set(["record_id", "record_key"]);
		const selected = fields.map(
			(field) =>
				`${columnFor(field.id, field.type, primaries.get(field.target_table ?? 0) ?? 0)} AS ${quoted(free(field.name, columns))}`,
		);
		store.exec(
			`CREATE VIEW ${quoted(free(name.replace(/^sqlite_/i, "$& "), taken))} AS SELECT ${["r.id AS record_id", "r.key AS record_key", ...selected].join(", ")}
			FROM records r WHERE r.table_id = ${id} AND r.deleted = 0`,
		);
	}
}

/** The first name of `name`, `name 2`, … that is not in `taken`, and takes it. */
function free(name: string, taken: Set<string>): string {
	let next = name;
	for (let n = 2; taken.has(next.toLowerCase()); n++) next = `${name} ${n}`;
	taken.add(next.toLowerCase());
	return next;
}

function columnFor(field: number, type: string, primary: number): string {
	const cell = `cells c WHERE c.record_id = r.id AND c.field_id = ${field}`;
	switch (type) {
		case "select":
			return `(SELECT o.name FROM options o WHERE o.deleted = 0 AND o.id = (SELECT c.value FROM ${cell}))`;
		case "multi":
			return `(SELECT group_concat(o.name, ', ') FROM options o WHERE o.deleted = 0 AND o.id IN
				(SELECT j.value FROM json_each((SELECT c.value FROM ${cell})) j))`;
		case "link":
			return `(SELECT group_concat(coalesce(p.value, t.key), ', ') FROM links l
				JOIN records t ON t.id = l.to_record AND t.deleted = 0
				LEFT JOIN cells p ON p.record_id = t.id AND p.field_id = ${primary}
				WHERE l.record_id = r.id AND l.field_id = ${field})`;
		default:
			return `(SELECT c.value FROM ${cell})`;
	}
}

function quoted(name: string): string {
	return `"${name.replaceAll('"', '""')}"`;
}
