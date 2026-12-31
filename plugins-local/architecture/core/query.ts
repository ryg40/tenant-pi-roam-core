// What a view shows of its table: filter, search, order and groups over records in memory. A page and the command use
// the same rules. Without code of Node.

import { sameValue } from "./log.ts";
import type { Field, Filter, RecordRow, Rule, Sort, Value, ViewConfig } from "./types.ts";
import { type Names, optionOf, partsOf, textOf } from "./values.ts";

/** The records of one value of the field that groups; `value` is `null` for the records without one. */
export type Group = {
	readonly key: string;
	readonly value: Value | null;
	/** What a new record of the group gets; `null` when its records share only the name of what they have. */
	readonly given: Value | null;
	readonly records: readonly RecordRow[];
};

/** Numbers inside a text count as numbers: `port 9` comes before `port 10`. */
const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** The records of `records` that `config` shows and that hold `search`, in its order. */
export function shownBy(
	config: ViewConfig,
	fields: readonly Field[],
	records: readonly RecordRow[],
	names: Names,
	search: string,
): readonly RecordRow[] {
	const byId = new Map(fields.map((field) => [field.id, field]));
	const kept = records.filter((record) => passes(config.filter, byId, record, names));
	const found = search.trim() === "" ? kept : kept.filter((record) => holds(fields, record, names, search));
	return sorted(config.sorts, byId, found, names);
}

/** Whether a field of `record` has each word of `search`. */
export function holds(fields: readonly Field[], record: RecordRow, names: Names, search: string): boolean {
	const texts = fields.map((field) => textOf(field, record.values[field.id], names).toLowerCase()).join("\n");
	return search
		.toLowerCase()
		.split(/\s+/)
		.every((word) => texts.includes(word));
}

/** Whether `record` fits to `filter`. A rule over a field that is gone, or without a value to compare, does not count. */
export function passes(filter: Filter, fields: ReadonlyMap<number, Field>, record: RecordRow, names: Names): boolean {
	const rules = filter.rules.flatMap((rule) => {
		const field = fields.get(rule.field);
		return field === undefined || !isComplete(rule) ? [] : [{ rule, field }];
	});
	if (rules.length === 0) return true;
	const fits = ({ rule, field }: (typeof rules)[number]) => matches(rule, field, record.values[field.id], names);
	return filter.join === "and" ? rules.every(fits) : rules.some(fits);
}

/** Whether a rule has all that it needs. */
export function isComplete({ op, value }: Rule): boolean {
	return op === "empty" || op === "not-empty" || value.length > 0;
}

function matches({ op, value: wanted }: Rule, field: Field, value: Value | undefined, names: Names): boolean {
	const text = () => textOf(field, value, names).toLowerCase();
	const word = String(wanted).trim().toLowerCase();
	switch (op) {
		case "empty":
			return text() === "";
		case "not-empty":
			return text() !== "";
		case "contains":
			return text().includes(word);
		case "not-contains":
			return !text().includes(word);
		case "is":
			return field.type === "number" ? value === Number(word) : dayOf(field, text()) === word;
		case "is-not":
			return field.type === "number" ? value !== Number(word) : dayOf(field, text()) !== word;
		case "more":
			return value !== undefined && compareWith(field, value, word) > 0;
		case "less":
			return value !== undefined && compareWith(field, value, word) < 0;
		case "any-of":
			return hasAny(wanted, value);
		case "none-of":
			return !hasAny(wanted, value);
	}
}

/** A date with a time counts as its day, as a person picks it. */
function dayOf(field: Field, text: string): string {
	return field.type === "date" ? text.slice(0, 10) : text;
}

function compareWith(field: Field, value: Value, word: string): number {
	return field.type === "number" ? Number(value) - Number(word) : collator.compare(dayOf(field, String(value)), word);
}

function hasAny(wanted: Rule["value"], value: Value | undefined): boolean {
	if (typeof wanted === "string" || value === undefined) return false;
	return wanted.some((id) => (typeof value === "object" ? value.includes(id) : value === id));
}

function sorted(
	sorts: readonly Sort[],
	fields: ReadonlyMap<number, Field>,
	records: readonly RecordRow[],
	names: Names,
): readonly RecordRow[] {
	const by = sorts.flatMap(({ field: id, down }) => {
		const field = fields.get(id);
		return field === undefined ? [] : [{ field, down }];
	});
	if (by.length === 0) return records;
	const rows = records.map((record) => ({
		record,
		keys: by.map(({ field }) => sortKey(field, record.values[field.id], names)),
	}));
	rows.sort((a, b) => {
		for (const [i, { down }] of by.entries()) {
			const [x, y] = [a.keys[i]!, b.keys[i]!];
			if (x === y) continue;
			// An empty value is last in both directions.
			if (x === "" || y === "") return x === "" ? 1 : -1;
			const order = typeof x === "number" && typeof y === "number" ? x - y : collator.compare(String(x), String(y));
			if (order !== 0) return down ? -order : order;
		}
		return 0;
	});
	return rows.map(({ record }) => record);
}

/** What a value is ordered by: a choice by its place in the list of its field. `""`: empty. */
function sortKey(field: Field, value: Value | undefined, names: Names): string | number {
	if (value === undefined) return "";
	if (field.type === "number") return Number(value);
	if (field.type === "checkbox") return 1;
	if (field.type === "date") return Date.parse(String(value));
	if (field.type === "select") {
		const place = field.options.findIndex(({ id }) => id === value);
		return place < 0 ? "" : place;
	}
	return textOf(field, value, names);
}

/** `records` in groups by the values of `field`, in the order of its options or by name. Records without one are last. */
export function groupedBy(field: Field, records: readonly RecordRow[], names: Names): readonly Group[] {
	const groups = new Map<string, { value: Value | null; given: Value | null; name: string; records: RecordRow[] }>();
	for (const record of records) {
		const value = record.values[field.id];
		const name = textOf(field, value, names);
		const key = name === "" || value === undefined ? "" : typeof value === "object" ? name : String(value);
		const group = groups.get(key);
		const shared = key === "" ? null : (value ?? null);
		// An option or a record that is gone has no name, and a new record cannot have it.
		const given =
			shared !== null && typeof shared === "object"
				? shared.filter((id) => partsOf(field, [id], names).length > 0)
				: shared;
		if (group === undefined) groups.set(key, { value: shared, given, name, records: [record] });
		else {
			group.records.push(record);
			if (!sameValue(group.given, given)) group.given = null;
		}
	}
	return [...groups]
		.sort(([a, x], [b, y]) => {
			if (a === "" || b === "") return a === "" ? 1 : -1;
			const [p, q] = [sortKey(field, x.value ?? undefined, names), sortKey(field, y.value ?? undefined, names)];
			return typeof p === "number" && typeof q === "number" ? p - q : collator.compare(x.name, y.name);
		})
		.map(([key, { value, given, records: rows }]) => ({ key, value, given, records: rows }));
}

/** The values with which a new record fits to the filter of a view, and to one of its groups. */
export function valuesFor(
	config: ViewConfig,
	fields: readonly Field[],
	group: Value | null,
): Readonly<Record<string, Value>> {
	const values: Record<string, Value> = {};
	const byId = new Map(fields.map((field) => [field.id, field]));
	const { join, rules } = config.filter;
	if (join === "and" || rules.length === 1)
		for (const { field: id, op, value } of rules) {
			const field = byId.get(id);
			if (field?.type === "select" && op === "any-of" && typeof value === "object" && value.length === 1) {
				if (optionOf(field, value[0]!) !== undefined) values[id] = value[0]!;
			} else if (field?.type === "text" && op === "is" && typeof value === "string" && value !== "")
				values[id] = value;
		}
	if (config.group !== null && group !== null && byId.has(config.group)) values[config.group] = group;
	return values;
}
