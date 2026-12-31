// From the tables of Architecture to the things of a diagram: a view chooses the records, and the names of the fields
// say what each value is. Pure.

import type { Field, RecordRow, Rule, Shape, Value } from "./architecture-contract.ts";
import { isAcceleratorNamed, logoNamed, type Thing, type Things } from "./things.ts";

type Names = (target: number | string) => string | undefined;

/**
 * What a person can choose: for each table with the field Group first all of its records, then its views. `all` is the
 * name of the first, with that of the table when there are more tables.
 */
export function viewsOf({ tables, fields, views }: Shape, all: string) {
	const fits = tables.filter(({ id }) => fieldNamed(fields, id, "group") !== undefined);
	return fits.flatMap((table) => [
		{ id: allOf(table.id), name: fits.length === 1 ? all : `${oneLine(table.name)}: ${all}` },
		...views
			.filter((view) => view.table === table.id)
			.map(({ id, name }) => ({ id: String(id), name: oneLine(name) })),
	]);
}

/** The choice of all records of a table, in the place of the id of a view. */
const allOf = (table: number) => `all-${table}`;

const fieldNamed = (fields: readonly Field[], table: number, name: string) =>
	fields.find((field) => field.table === table && field.name.trim().toLowerCase() === name);

/** The things of the choice `id`; `undefined` when there is no such view. `title`: the title for all records. */
export function thingsOf(shape: Shape, records: readonly RecordRow[], id: string, title: string): Things | undefined {
	const view = shape.views.find((one) => String(one.id) === id);
	const table = shape.tables.find((one) => allOf(one.id) === id || one.id === view?.table);
	if (table === undefined) return undefined;
	const primaries = new Map(shape.tables.map((one) => [one.id, one.primary]));
	const names = new Map<number | string, string>();
	const idOf = new Map<number | string, string>();
	for (const record of records) {
		const name = String(record.values[primaries.get(record.table) ?? 0] ?? "");
		for (const key of [record.id, record.key]) {
			names.set(key, name);
			if (record.table === table.id) idOf.set(key, String(record.id));
		}
	}
	const nameOf: Names = (target) => names.get(target);
	const rows = records.filter((record) => record.table === table.id);
	const fields = new Map(shape.fields.map((field) => [field.id, field]));
	const thingOf = (record: RecordRow): Thing => {
		const text = (name: string) => {
			const field = fieldNamed(shape.fields, table.id, name);
			return field === undefined ? "" : oneLine(textOf(field, record.values[field.id], nameOf));
		};
		const links = (name: string) => {
			const value = record.values[fieldNamed(shape.fields, table.id, name)?.id ?? 0];
			return typeof value === "object" ? value.flatMap((target) => idOf.get(target) ?? []) : [];
		};
		const name = oneLine(nameOf(record.id) ?? "") || "–";
		const [vendor, model, memory] = [text("vendor"), text("model"), text("memory gb")];
		const kind = text("kind") || "Other";
		return {
			id: String(record.id),
			name,
			kind,
			group: text("group") || "Other",
			runsOn: links("runs on"),
			connectedTo: links("connected to"),
			address: text("address"),
			network: text("network"),
			port: text("port"),
			model: model || vendor,
			system: text("system"),
			cpu: text("cpu"),
			memory: memory === "" ? "" : `${memory} GB`,
			storage: text("storage"),
			role: text("role"),
			logo: logoNamed(text("logo")) ?? logoNamed(name) ?? logoNamed(model) ?? logoNamed(vendor),
			isAccelerator: isAcceleratorNamed(kind, `${name} ${model}`),
		};
	};
	const all = rows.map(thingOf);
	const { join, rules } = view?.config.filter ?? { join: "and", rules: [] };
	const counted = rules.filter(({ field, op, value }) => fields.has(field) && (/empty$/.test(op) || value.length > 0));
	const fits = (record: RecordRow) => {
		const passes = (rule: Rule) => matches(rule, fields.get(rule.field)!, record.values[rule.field], nameOf);
		return counted.length === 0 || (join === "and" ? counted.every(passes) : counted.some(passes));
	};
	return {
		title: view === undefined ? title : oneLine(view.name),
		shown: all.filter((_, at) => fits(rows[at]!)),
		all,
	};
}

/** `text` in one line, without the characters that XML 1.0 does not allow: one of them breaks a saved file. */
const oneLine = (text: string) =>
	text
		.replace(/[^\t\n\r -\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")
		.replace(/\s+/g, " ")
		.trim();

/** `value` as a text, as Architecture shows it. */
function textOf(field: Field, value: Value | undefined, names: Names): string {
	if (value === undefined) return "";
	const option = (id: number | string) => field.options.find((one) => one.id === id)?.name;
	if (typeof value === "object")
		return value.flatMap((one) => (field.type === "link" ? names(one) : option(one)) ?? []).join(", ");
	if (field.type === "select") return option(Number(value)) ?? "";
	return typeof value === "boolean" ? "Yes" : String(value);
}

/** Whether a value passes a condition, by the rules of Architecture (`core/query.ts` there). */
function matches({ op, value: wanted }: Rule, field: Field, value: Value | undefined, names: Names): boolean {
	const text = textOf(field, value, names).toLowerCase();
	const whole = field.type === "date" ? text.slice(0, 10) : text;
	const word = String(wanted).trim().toLowerCase();
	const isNumber = field.type === "number";
	const isIt = isNumber ? value === Number(word) : whole === word;
	const order = () =>
		isNumber ? Number(value) - Number(word) : whole.localeCompare(word, "en", { numeric: true, sensitivity: "base" });
	const hasAny = () =>
		typeof wanted === "object" &&
		value !== undefined &&
		wanted.some((id) => (typeof value === "object" ? value.includes(id) : value === id));
	switch (op) {
		case "empty":
			return text === "";
		case "not-empty":
			return text !== "";
		case "contains":
			return text.includes(word);
		case "not-contains":
			return !text.includes(word);
		case "is":
			return isIt;
		case "is-not":
			return !isIt;
		case "more":
			return value !== undefined && order() > 0;
		case "less":
			return value !== undefined && order() < 0;
		case "any-of":
			return hasAny();
		case "none-of":
			return !hasAny();
	}
}
