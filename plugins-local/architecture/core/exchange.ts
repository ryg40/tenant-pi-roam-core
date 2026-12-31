// The file `architecture-import/1`: reading and checking one, and taking its records into a table. An import never
// replaces a value that a person changed, and deletes nothing.

import { checkSize, colorAt, labelOf, putOptions } from "./edit.ts";
import { CoreError } from "./errors.ts";
import { FORMAT } from "./export-file.ts";
import { type Author, type Cell, Change, cellOf, sameValue } from "./log.ts";
import { markOf, recordsAfter, shapeOf } from "./read.ts";
import type { Store } from "./store.ts";
import { type Field, NAME_MAX, type RecordRow, type Table, type Value } from "./types.ts";
import { isDate, optionNamed, textOf } from "./values.ts";

/** A record of a file: its values by the names of their fields. */
type FileRecord = { readonly key: string; readonly values: Readonly<Record<string, unknown>> };

/** A file of the format. */
export type ImportFile = {
	readonly source: string;
	readonly table: string;
	readonly collected: string;
	readonly records: readonly FileRecord[];
};

/** What is wrong in a file: the record by its key and the field by its name, `""` for the file itself. */
export type Problem = {
	readonly record: string;
	readonly field: string;
	readonly what:
		| "json"
		| "format"
		| "source"
		| "table"
		| "collected"
		| "records"
		| "key"
		| "twice"
		| "values"
		| "field"
		| "value"
		| "too-large";
};

/** Thrown for a file that cannot be imported. Nothing of it is written. */
export class ImportError extends Error {
	readonly problems: readonly Problem[];

	constructor(problems: readonly Problem[]) {
		super(problems.map(({ record, field, what }) => [record, field, what].filter(Boolean).join(": ")).join("\n"));
		this.name = "ImportError";
		this.problems = problems;
	}
}

/** One line of a preview: a new record, or a value that changes, as texts. `""` is an empty value. */
export type Preview =
	| { readonly kind: "add"; readonly key: string; readonly name: string }
	| {
			readonly kind: "change";
			readonly key: string;
			readonly name: string;
			readonly field: number;
			readonly before: string;
			readonly after: string;
	  };

/** A line whose values get their texts at the end, when each option and each linked record of the file is there. */
type Line =
	| Extract<Preview, { kind: "add" }>
	| (Omit<Extract<Preview, { kind: "change" }>, "before" | "after"> & {
			readonly before: Cell | null;
			readonly after: Cell;
	  });

/** What an import did, or would do. */
export type ImportResult = {
	readonly source: string;
	readonly table: number;
	readonly collected: string;
	readonly records: number;
	/** New records. */
	readonly added: number;
	/** Records that were there and got a value. */
	readonly changed: number;
	/** Records that were there and stay as they are. */
	readonly same: number;
	/** Values of the file that differ from a value of a person, which stays. */
	readonly keptOwn: number;
	/** Values of the file that differ from a value of another source or of a newer file, which stays. */
	readonly keptOther: number;
	/** Records of the file that a person deleted here. They stay deleted. */
	readonly deleted: number;
	/** Links to keys that no record has yet. They count as soon as an import brings the record. */
	readonly waiting: number;
	/** Options that the file adds to select fields. */
	readonly options: readonly { readonly field: number; readonly name: string }[];
	/** The first lines of what it adds and changes. */
	readonly preview: readonly Preview[];
};

/** The most lines of a preview, and the most problems that are named. */
const PREVIEW_MAX = 200;
const PROBLEMS_MAX = 20;

/** Reads a file of the format. */
export function parseImport(text: string): ImportFile {
	const wrong = (what: Problem["what"], record = "", field = "") => new ImportError([{ record, field, what }]);
	let json: unknown;
	try {
		json = JSON.parse(text.replace(/^\uFEFF/, ""));
	} catch {
		throw wrong("json");
	}
	// Trust boundary: the file is written by another program.
	if (!isObject(json) || json.format !== FORMAT) throw wrong("format");
	const { source, table, collected, records } = json;
	if (typeof source !== "string" || source.trim() === "" || source.length > NAME_MAX) throw wrong("source");
	if (typeof table !== "string") throw wrong("table");
	if (typeof collected !== "string" || !isDate(collected)) throw wrong("collected");
	if (!Array.isArray(records)) throw wrong("records");
	const problems: Problem[] = [];
	const keys = new Set<string>();
	const read = records.flatMap((record: unknown, i): FileRecord[] => {
		const at = `#${i + 1}`;
		if (!isObject(record) || typeof record.key !== "string" || !/^\S(?:.{0,498}\S)?$/.test(record.key)) {
			problems.push({ record: at, field: "", what: "key" });
			return [];
		}
		const { key, values } = record;
		if (keys.has(key)) problems.push({ record: key, field: "", what: "twice" });
		keys.add(key);
		if (!isObject(values)) {
			problems.push({ record: key, field: "", what: "values" });
			return [];
		}
		return [{ key, values }];
	});
	if (problems.length > 0) throw new ImportError(problems.slice(0, PROBLEMS_MAX));
	return { source, table, collected, records: read };
}

/** Answers what `importFile` would do, and writes nothing. */
export function previewImport(store: Store, author: Author, file: ImportFile): ImportResult {
	return store.rehearse(() => takeFile(store, author, file));
}

/** Takes all records of a file into its table, or none. `expected` is the change that a preview was made after. */
export function importFile(store: Store, author: Author, file: ImportFile, expected: number | null): ImportResult {
	return store.write(() => {
		if (expected !== null && markOf(store).change !== expected) throw new CoreError("moved");
		return takeFile(store, author, file);
	});
}

type Counts = { -readonly [K in "added" | "changed" | "same" | "keptOwn" | "keptOther" | "deleted"]: number };

/** Takes a file inside a transaction of the caller. */
export function takeFile(store: Store, author: Author, file: ImportFile): ImportResult {
	const now = new Change(store, author, "import", file.source);
	const table = shapeOf(store).tables.find(({ name }) => name.toLowerCase() === file.table.trim().toLowerCase());
	if (table === undefined) throw new ImportError([{ record: "", field: file.table, what: "table" }]);
	const columns = new Columns(now, table);
	const counts: Counts = { added: 0, changed: 0, same: 0, keptOwn: 0, keptOther: 0, deleted: 0 };
	const lines: Line[] = [];
	const problems: Problem[] = [];
	for (const record of file.records) {
		const values = columns.valuesOf(record, file.source, problems);
		if (problems.length > 0) continue;
		const known = store.one<{ id: number; deleted: number }>(
			"SELECT id, deleted FROM records WHERE table_id = ? AND key = ?",
			table.id,
			record.key,
		);
		if (known?.deleted === 1) {
			counts.deleted += 1;
			continue;
		}
		const id = known?.id ?? addNew(now, table, record.key, values, file);
		if (known === undefined) {
			counts.added += 1;
			if (lines.length < PREVIEW_MAX) lines.push({ kind: "add", key: record.key, name: labelOf(store, table, id) });
		} else {
			const changed = update(now, table, { id, key: record.key }, values, file, counts, lines);
			counts[changed ? "changed" : "same"] += 1;
		}
		try {
			checkSize(store, id);
		} catch (error) {
			if (!(error instanceof CoreError)) throw error;
			problems.push({ record: record.key, field: "", what: "too-large" });
		}
	}
	if (problems.length > 0) throw new ImportError(problems.slice(0, PROBLEMS_MAX));
	const waiting = store.one<{ n: number }>(
		`SELECT count(*) AS n FROM links l JOIN records r ON r.id = l.record_id
		WHERE l.to_key IS NOT NULL AND r.table_id = ? AND r.deleted = 0`,
		table.id,
	);
	now.finish();
	return {
		source: file.source,
		table: table.id,
		collected: file.collected,
		records: file.records.length,
		...counts,
		waiting: waiting?.n ?? 0,
		options: columns.added,
		preview: textsOf(store, lines),
	};
}

/** The lines with their values as texts, by the names that are there now. */
function textsOf(store: Store, lines: readonly Line[]): readonly Preview[] {
	const { tables, fields } = shapeOf(store);
	const text = (id: number, cell: Cell | null) => {
		const field = fields.find((one) => one.id === id);
		if (field === undefined || cell === null) return "";
		if (cell.value === null) return field.type === "checkbox" ? "No" : "";
		const target = tables.find((table) => table.id === field.target);
		return textOf(field, resolved(store, id, cell.value) ?? undefined, (to) =>
			typeof to === "string" || target === undefined ? String(to) : labelOf(store, target, to),
		);
	};
	return lines.map((line) =>
		line.kind === "add"
			? line
			: { ...line, before: text(line.field, line.before), after: text(line.field, line.after) },
	);
}

function addNew(
	now: Change,
	table: Table,
	key: string,
	values: ReadonlyMap<number, Value | null>,
	{ source, collected }: ImportFile,
): number {
	return now.addRecord(
		table.id,
		key,
		[...values].map(([field, value]): [number, Cell] => [field, { value, source, collected }]),
	);
}

/** Gives a record that is there the values that the import may write; answers whether one changed. */
function update(
	now: Change,
	table: Table,
	record: { readonly id: number; readonly key: string },
	values: ReadonlyMap<number, Value | null>,
	{ source, collected }: ImportFile,
	counts: Counts,
	lines: Line[],
): boolean {
	const { store } = now;
	const name = labelOf(store, table, record.id);
	let changed = false;
	for (const [field, wanted] of values) {
		const before = cellOf(store, record.id, field);
		const value = resolved(store, field, wanted);
		if (before !== null && sameValue(before.value, value)) {
			if (before.source !== source || before.collected === null || !isNewer(collected, before.collected)) continue;
			// The same value, seen again: a later run with an older file must not replace it. No change for a person.
			store.run("UPDATE cells SET collected = ? WHERE record_id = ? AND field_id = ?", collected, record.id, field);
			continue;
		}
		if (before !== null && before.source === null) {
			counts.keptOwn += 1;
			continue;
		}
		if (
			before !== null &&
			(before.source !== source || (before.collected !== null && isNewer(before.collected, collected)))
		) {
			counts.keptOther += 1;
			continue;
		}
		const after = { value, source, collected };
		now.setCell(record.id, field, after);
		changed = true;
		if (lines.length < PREVIEW_MAX) lines.push({ kind: "change", key: record.key, name, field, before, after });
	}
	return changed;
}

/** The targets of a link by their ids where the records are there: as they come back from the file. */
function resolved(store: Store, field: number, value: Value | null): Value | null {
	if (typeof value !== "object" || value === null) return value;
	return value.map((to) =>
		typeof to === "number"
			? to
			: (store.one<{ id: number }>(
					"SELECT r.id FROM records r JOIN fields f ON f.target_table = r.table_id WHERE f.id = ? AND r.key = ?",
					field,
					to,
				)?.id ?? to),
	);
}

function isNewer(a: string, b: string): boolean {
	return Date.parse(a) > Date.parse(b);
}

/** The fields of a table as an import sees them: by name, with the options that the file adds. */
class Columns {
	readonly #now: Change;
	readonly #fields = new Map<string, Field>();
	readonly added: { field: number; name: string }[] = [];

	constructor(now: Change, table: Table) {
		this.#now = now;
		for (const field of shapeOf(now.store).fields)
			if (field.table === table.id) this.#fields.set(field.name.toLowerCase(), field);
	}

	/** The values of a record by the ids of their fields. A value that does not fit goes to `problems`. */
	valuesOf(record: FileRecord, source: string, problems: Problem[]): ReadonlyMap<number, Value | null> {
		const values = new Map<number, Value | null>();
		for (const [name, value] of Object.entries(record.values)) {
			const field = this.#fields.get(name.trim().toLowerCase());
			if (field === undefined) {
				problems.push({ record: record.key, field: name, what: "field" });
				continue;
			}
			// An unknown value is as good as none: an import empties nothing.
			if (value === null || value === "" || (Array.isArray(value) && value.length === 0)) continue;
			const read = this.#read(field, value);
			if (read === undefined) problems.push({ record: record.key, field: name, what: "value" });
			// A checkbox that the source has off is stored as empty with the source: so it is no value of a person.
			else values.set(field.id, read === false ? null : read);
		}
		// The table can name the source of a record in a text field of this name.
		const origin = this.#fields.get("source");
		if (origin?.type === "text" && !values.has(origin.id)) values.set(origin.id, source);
		return values;
	}

	#read(field: Field, value: unknown): Value | undefined {
		switch (field.type) {
			case "text":
			case "long":
			case "url":
				return typeof value === "string" || typeof value === "number" ? String(value) : undefined;
			case "number": {
				if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
				return typeof value === "string" && /^-?\d+(?:\.\d+)?$/.test(value.trim()) ? Number(value) : undefined;
			}
			case "checkbox":
				return typeof value === "boolean" ? value : undefined;
			case "date":
				return typeof value === "string" && isDate(value) ? value : undefined;
			case "select":
				return typeof value === "string" ? this.#optionOf(field, value) : undefined;
			case "multi": {
				const ids = stringsOf(value)?.map((name) => this.#optionOf(field, name));
				return ids === undefined || ids.includes(undefined) ? undefined : [...new Set(ids as number[])];
			}
			case "link": {
				const keys = stringsOf(value);
				return keys === undefined ? undefined : [...new Set(keys)];
			}
		}
	}

	/** The option with this name; a new one when the field has none. */
	#optionOf(field: Field, name: string): number | undefined {
		const known = optionNamed(this.#fields.get(field.name.toLowerCase())?.options ?? [], name);
		if (known !== undefined) return known.id;
		const trimmed = name.trim();
		if (trimmed === "" || trimmed.length > NAME_MAX || /\p{Cc}/u.test(trimmed)) return undefined;
		const { options } = this.#fields.get(field.name.toLowerCase()) ?? field;
		const added = { id: null, name: trimmed, color: colorAt(options.length) };
		const id = putOptions(this.#now, { id: field.id, options }, [...options, added]).at(-1)!;
		this.#fields.set(field.name.toLowerCase(), { ...field, options: [...options, { ...added, id }] });
		this.added.push({ field: field.id, name: trimmed });
		return id;
	}
}

/** A list of texts, also from one text alone. */
function stringsOf(value: unknown): readonly string[] | undefined {
	if (typeof value === "string") return [value];
	return Array.isArray(value) && value.every((one) => typeof one === "string" && one !== "") ? value : undefined;
}

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** All records of the file. */
export function allRecords(store: Store): readonly RecordRow[] {
	const records: RecordRow[] = [];
	for (;;) {
		const part = recordsAfter(store, records.at(-1)?.id ?? 0);
		records.push(...part.records);
		if (!part.more) return records;
	}
}
