#!/usr/bin/env node
// The command for scripts and agents: reads and changes the database without the page. It can run while the Pi runs: an
// open page shows the change by itself. `node cli.ts help` lists what it does.

import { spawnSync } from "node:child_process";
import { closeSync, existsSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { csvOf, recordsOf, shownFields } from "./core/csv.ts";
import { addField, addRecord, changeView, columnOf, deleteRecords, redo, setValues, undo } from "./core/edit.ts";
import { CoreError } from "./core/errors.ts";
import { allRecords, ImportError, type ImportResult, importFile, parseImport, takeFile } from "./core/exchange.ts";
import { exportFile } from "./core/export-file.ts";
import type { Author } from "./core/log.ts";
import { linksOf, markOf, shapeOf, undoStateOf } from "./core/read.ts";
import { fileAt, type Store } from "./core/store.ts";
import {
	FIELD_TYPES,
	type Field,
	type RecordRow,
	type Shape,
	type Table,
	type Value,
	type View,
} from "./core/types.ts";
import { type Names, textOf, typedValue } from "./core/values.ts";
import { problemText, refusalText } from "./core/words.ts";
import { FILE, openDatabase } from "./database.ts";

const HELP = `Usage: node cli.ts <command> [options]

  init                                makes the database when it is not there
  info                                the file, its tables, fields and views
  list [view or table] [--search <words>] [--json]
                                      the records of a view (the first view without a name)
  show <key or name> [--table <name>] one record with its links in both directions
  add <field>=<value>... [--table <name>]
  set <key or name> <field>=<value>... [--table <name>]
                                      counts as a change of a person: no import replaces it
  delete <key or name> [--table <name>]
  add-field <name> --type <type> [--table <name>] [--target <table>] [--inverse <name>] [--view <name>]
                                      types: ${FIELD_TYPES.join(", ")}
  import <file>... [--dry-run]        architecture-import/1; each file is taken whole or not at all.
                                      One that cannot be read stops the run before the first file
  export [view] --csv [--out <new file>]
                                      the shown fields of a view
  export [table] [--out <new file>]   architecture-import/1, all fields of a table
  undo | redo                         the last change, also one of the page
  backup <new file>                   a copy of the database into a new file

A record is named by its key or its name, also as the value of a link. key:<key> takes only the key.

Options for each command:
  --db <file>     the database. Without it: the variable ARCHITECTURE_DB, else the one of the Pi
  --dir <folder>, --pi <name>
                  as for pi-roam: which Pi, when --db is not there
  --who <name>    who the log names (${userInfo().username})
`;

const OPTIONS = {
	csv: { type: "boolean" },
	db: { type: "string" },
	dir: { type: "string" },
	"dry-run": { type: "boolean" },
	help: { type: "boolean", short: "h" },
	inverse: { type: "string" },
	json: { type: "boolean" },
	out: { type: "string" },
	pi: { type: "string" },
	search: { type: "string" },
	table: { type: "string" },
	target: { type: "string" },
	type: { type: "string" },
	view: { type: "string" },
	who: { type: "string" },
} as const;

/** A wrong call: its words are for the person who typed it. */
class UsageError extends Error {}

type Flags = ReturnType<typeof parsed>["values"];

const parsed = () => parseArgs({ args: process.argv.slice(2), allowPositionals: true, options: OPTIONS });

function main(): void {
	const { values: flags, positionals } = parsed();
	const [command, ...args] = positionals;
	if (command === undefined || command === "help" || flags.help) {
		process.stdout.write(HELP);
		return;
	}
	const run = COMMANDS[command];
	if (run === undefined) throw new UsageError(`no command: ${command}. "help" lists them.`);
	const path = databasePath(flags);
	// A path with a typing error must not become a new, empty database.
	if (command !== "init" && fileAt(path) === undefined)
		throw new UsageError(`there is no database at ${path}. Open the page once, or make it with "init".`);
	const store = openDatabase(path);
	try {
		run(new Desk(store, flags), args, flags);
	} finally {
		store.close();
	}
}

/** What a command works with: the content of the database, and the names in it. */
class Desk {
	readonly store: Store;
	readonly author: Author;
	readonly shape: Shape;
	readonly table: Table;
	readonly fields: readonly Field[];
	#records: readonly RecordRow[] | undefined;

	constructor(store: Store, flags: Flags) {
		this.store = store;
		this.author = { who: flags.who ?? userInfo().username, at: new Date() };
		this.shape = shapeOf(store);
		this.table = flags.table === undefined ? this.shape.tables[0]! : named(this.shape.tables, flags.table, "table");
		this.fields = this.fieldsOf(this.table.id);
	}

	get records(): readonly RecordRow[] {
		this.#records ??= allRecords(this.store);
		return this.#records;
	}

	fieldsOf(table: number): readonly Field[] {
		return this.shape.fields.filter((field) => field.table === table);
	}

	readonly names: Names = (id) => {
		if (typeof id === "string") return id;
		this.#byId ??= new Map(this.records.map((record) => [record.id, record]));
		const record = this.#byId.get(id);
		return record && this.nameOf(record);
	};
	#byId: ReadonlyMap<number, RecordRow> | undefined;

	nameOf(record: RecordRow): string {
		const primary = this.shape.tables.find(({ id }) => id === record.table)?.primary ?? 0;
		return String(record.values[primary] ?? record.key);
	}

	/** The one record with this key or name. */
	find(table: number, text: string): RecordRow {
		const found = this.lookUp(table, text);
		if (found === undefined) throw new UsageError(`no record: ${text}`);
		return found;
	}

	/** The one record with this key or name, or `undefined`. A text that can mean more than one is refused. */
	lookUp(table: number, text: string): RecordRow | undefined {
		const all = this.records.filter((record) => record.table === table);
		if (text.startsWith("key:")) return all.find(({ key }) => key === text.slice("key:".length));
		const lower = text.toLowerCase();
		const found = all.filter((record) => record.key === text || this.nameOf(record).toLowerCase() === lower);
		if (found.length > 1)
			throw new UsageError(
				`${found.length} records have the name or the key ${text}. Write one of these: ${found.map(({ key }) => `key:${key}`).join(", ")}`,
			);
		return found[0];
	}

	/** Values from `<field>=<value>`. */
	values(pairs: readonly string[]): Record<string, Value | null> {
		if (pairs.length === 0) throw new UsageError("name at least one <field>=<value>");
		return Object.fromEntries(
			pairs.map((pair) => {
				const at = pair.indexOf("=");
				if (at < 1) throw new UsageError(`not <field>=<value>: ${pair}`);
				const field = named(this.fields, pair.slice(0, at), "field");
				const typed = typedValue(field, pair.slice(at + 1), (name) => this.lookUp(field.target ?? 0, name)?.id);
				if (typed.kind === "wrong")
					throw new UsageError(`${field.name} does not take ${JSON.stringify(typed.part)}`);
				return [String(field.id), typed.value];
			}),
		);
	}
}

const COMMANDS: Readonly<Record<string, (desk: Desk, args: readonly string[], flags: Flags) => void>> = {
	init: ({ store }) => print(store.path),
	info: ({ store, shape, records }) => {
		const { change } = markOf(store);
		print(`File: ${store.path}`, `Last change: ${change}`);
		for (const table of shape.tables) {
			print("", `Table ${table.name}: ${records.filter((record) => record.table === table.id).length} records`);
			for (const field of shape.fields)
				if (field.table === table.id) {
					const options =
						field.options.length === 0 ? "" : `: ${field.options.map(({ name }) => name).join(", ")}`;
					print(`  ${field.name} (${field.type})${options}`);
				}
			for (const view of shape.views) if (view.table === table.id) print(`  View ${view.name}`);
		}
	},
	list: (desk, [name], flags) => {
		const view = viewNamed(desk, name, flags);
		const fields = desk.fieldsOf(view.table);
		const rows = recordsOf(view, fields, desk.records, desk.names, flags.search ?? "").filter(
			({ table }) => table === view.table,
		);
		const columns = shownFields(view, fields);
		if (flags.json) {
			print(
				JSON.stringify(
					rows.map(({ key, values }) => ({
						key,
						values: Object.fromEntries(
							columns.map((field) => [field.name, textOf(field, values[field.id], desk.names)]),
						),
					})),
					null,
					"\t",
				),
			);
			return;
		}
		print(["Key", ...columns.map((field) => field.name)].join("\t"));
		for (const { key, values } of rows)
			print([key, ...columns.map((field) => oneLine(textOf(field, values[field.id], desk.names)))].join("\t"));
	},
	show: (desk, [text]) => {
		const record = desk.find(desk.table.id, needed(text, "a key or a name"));
		print(`Key: ${record.key}`);
		for (const field of desk.fields) {
			const value = textOf(field, record.values[field.id], desk.names);
			if (value !== "") print(`${field.name}: ${value}`);
		}
		for (const { field: id, from } of linksOf(desk.store, record.id).to) {
			const field = desk.shape.fields.find((one) => one.id === id);
			if (field !== undefined) print(`${field.inverse || `${field.name} of`}: ${desk.names(from) ?? from}`);
		}
	},
	add: (desk, pairs) => {
		const id = addRecord(desk.store, desk.author, desk.table.id, desk.values(pairs));
		print(allRecords(desk.store).find((record) => record.id === id)?.key ?? "");
	},
	set: (desk, [text, ...pairs]) => {
		setValues(
			desk.store,
			desk.author,
			desk.find(desk.table.id, needed(text, "a key or a name")).id,
			desk.values(pairs),
		);
	},
	delete: (desk, [text]) => {
		deleteRecords(desk.store, desk.author, [desk.find(desk.table.id, needed(text, "a key or a name")).id]);
	},
	"add-field": (desk, [name], flags) => {
		const type = FIELD_TYPES.find((one) => one === flags.type);
		if (type === undefined) throw new UsageError(`--type is one of ${FIELD_TYPES.join(", ")}`);
		const target = flags.target === undefined ? null : named(desk.shape.tables, flags.target, "table").id;
		const view = flags.view === undefined ? undefined : named(viewsOf(desk), flags.view, "view");
		const field = addField(desk.store, desk.author, {
			table: desk.table.id,
			name: needed(name, "a name"),
			type,
			options: [],
			target,
			inverse: flags.inverse ?? "",
		});
		if (view !== undefined)
			changeView(desk.store, desk.author, view.id, {
				config: { ...view.config, columns: [...view.config.columns, columnOf(field)] },
			});
	},
	import: (desk, files, flags) => {
		if (files.length === 0) throw new UsageError("name at least one file");
		// All files are read and checked before the first one is taken.
		const read = files.map((file) => ({
			file,
			content: ofFile(file, () => parseImport(readFileSync(file, "utf8"))),
		}));
		if (flags["dry-run"]) {
			// One after the other in one transaction, so each file finds what the ones before it bring.
			desk.store.rehearse(() => {
				for (const { file, content } of read) {
					const result = ofFile(file, () => takeFile(desk.store, desk.author, content));
					print(`${file} (nothing written)`, ...summaryOf(desk, result));
				}
			});
			return;
		}
		for (const [i, { file, content }] of read.entries()) {
			const others = [
				...(i === 0 ? [] : [`Imported before it: ${files.slice(0, i).join(", ")}`]),
				...(i + 1 === files.length ? [] : [`Not imported either: ${files.slice(i + 1).join(", ")}`]),
			];
			const result = ofFile(file, () => importFile(desk.store, desk.author, content, null), others);
			print(file, ...summaryOf(desk, result));
		}
	},
	export: (desk, [name], flags) => {
		if (flags.csv) {
			const view = viewNamed(desk, name, flags);
			const fields = desk.fieldsOf(view.table);
			const rows = desk.records.filter(({ table }) => table === view.table);
			put(flags.out, csvOf(shownFields(view, fields), recordsOf(view, fields, rows, desk.names, ""), desk.names));
			return;
		}
		const table = name === undefined ? desk.table : named(desk.shape.tables, name, "table");
		put(flags.out, exportFile(table, desk.shape, desk.records, "architecture", desk.author.at));
	},
	undo: (desk) => {
		const last = undoStateOf(desk.store).undo;
		if (last === null) throw new CoreError("nothing");
		undo(desk.store, desk.author, last.id);
		print(`Undone: ${last.action} ${last.subject} (${last.who}, ${last.at})`);
	},
	redo: (desk) => {
		const last = undoStateOf(desk.store).redo;
		if (last === null) throw new CoreError("nothing");
		redo(desk.store, desk.author, last.id);
		print(`Done again: ${last.action} ${last.subject}`);
	},
	backup: (desk, [file]) => {
		const path = resolve(needed(file, "a file"));
		// `VACUUM INTO` takes an empty file, so the copy has its mode from the start.
		closeSync(openSync(path, "wx", 0o600));
		desk.store.run("VACUUM INTO ?", path);
		print(path);
	},
};

/** Runs `act` for one file of an import. When it fails, the words name the file, and `others` say how the rest ended. */
function ofFile<T>(file: string, act: () => T, others: readonly string[] = []): T {
	try {
		return act();
	} catch (error) {
		throw new UsageError([`${file}: ${wordsOf(error)}`, ...others].join("\n"));
	}
}

function summaryOf(desk: Desk, result: ImportResult): string[] {
	const { source, records, added, changed, same, keptOwn, keptOther, deleted, waiting, options } = result;
	return [
		`  ${records} records of ${source}: ${added} new, ${changed} changed, ${same} the same`,
		...(keptOwn > 0 ? [`  ${keptOwn} values of a person stay`] : []),
		...(keptOther > 0 ? [`  ${keptOther} values of another source or a newer file stay`] : []),
		...(deleted > 0 ? [`  ${deleted} records were deleted here and stay deleted`] : []),
		...(waiting > 0 ? [`  ${waiting} links wait for records that no import has brought yet`] : []),
		...options.map(
			({ field, name }) => `  new option of ${desk.fields.find(({ id }) => id === field)?.name ?? field}: ${name}`,
		),
	];
}

const viewsOf = (desk: Desk) => desk.shape.views.filter(({ table }) => table === desk.table.id);

function viewNamed(desk: Desk, name: string | undefined, flags: Flags): View {
	if (name === undefined) return viewsOf(desk)[0]!;
	const isInOne = flags.table !== undefined;
	const views = (isInOne ? viewsOf(desk) : desk.shape.views).filter(
		(one) => one.name.toLowerCase() === name.toLowerCase(),
	);
	if (views.length > 1) {
		const tables = desk.shape.tables.filter(({ id }) => views.some((one) => one.table === id));
		throw new UsageError(
			`${views.length} views have the name ${name}. Give --table: ${tables.map((table) => table.name).join(", ")}`,
		);
	}
	if (views[0] !== undefined) return views[0];
	const table = named(isInOne ? [desk.table] : desk.shape.tables, name, "view or table");
	const columns = desk.fieldsOf(table.id).map(({ id }) => columnOf(id));
	const config = { layout: "grid", columns, filter: { join: "and", rules: [] }, sorts: [], group: null } as const;
	return { id: 0, table: table.id, name: table.name, config };
}

function named<T extends { readonly name: string }>(all: readonly T[], name: string, what: string): T {
	const found = all.find((one) => one.name.toLowerCase() === name.trim().toLowerCase());
	if (found === undefined)
		throw new UsageError(`no ${what}: ${name}. There are: ${all.map((one) => one.name).join(", ")}`);
	return found;
}

function needed(text: string | undefined, what: string): string {
	if (text === undefined) throw new UsageError(`name ${what}`);
	return text;
}

const oneLine = (text: string) => text.replace(/[\t\r\n]+/g, " ");

function print(...lines: string[]): void {
	process.stdout.write(`${lines.join("\n")}\n`);
}

function put(file: string | undefined, text: string): void {
	if (file === undefined) process.stdout.write(text);
	// `wx`: a file that is there stays, above all the database itself.
	else writeFileSync(file, text, { flag: "wx", mode: 0o600 });
}

/** The database that the options, the variable or the Pi name. */
function databasePath(flags: Flags): string {
	const given = flags.db ?? process.env.ARCHITECTURE_DB;
	if (given !== undefined && given !== "") return resolve(given);
	const which = flags.dir !== undefined ? ["--dir", flags.dir] : flags.pi !== undefined ? ["--pi", flags.pi] : [];
	const asked = spawnSync("pi-roam", ["paths", "--json", ...which], { encoding: "utf8" });
	if (asked.status !== 0)
		throw new UsageError(
			"the command pi-roam does not say where the Pi has its data. Name the database with --db <file>.",
		);
	// Trust boundary: the answer of another program.
	const paths: unknown = JSON.parse(asked.stdout);
	if (typeof paths !== "object" || paths === null || !("data" in paths) || !("config" in paths))
		throw new UsageError("pi-roam paths names no data folder. Name the database with --db <file>.");
	const config = join(String(paths.config), "tenant.architecture.json");
	const isNamed = existsSync(config);
	const path = isNamed ? configured(config) : join(String(paths.data), "tenant.architecture", FILE);
	// The server reads a file of an administrator first. Only its own reader can judge that one.
	process.stderr.write(
		`architecture: takes ${path}, from ${isNamed ? config : "the data folder of the Pi"}. If an administrator set another database, name it with --db <file>.\n`,
	);
	return path;
}

function configured(file: string): string {
	try {
		const { database } = JSON.parse(readFileSync(file, "utf8")) as { database?: unknown };
		if (typeof database === "string" && /^~?\//.test(database)) return database.replace(/^~/, homedir());
	} catch {
		// The words below say it.
	}
	throw new UsageError(`${file} names no database, or has comments. Name the database with --db <file>.`);
}

/** What went wrong, for the person who typed the command. An error of the program itself goes on. */
function wordsOf(error: unknown): string {
	if (error instanceof UsageError) return error.message;
	if (error instanceof CoreError) return refusalText(error.code, error.detail).trim();
	if (error instanceof ImportError)
		return [
			"nothing of this file was imported.",
			...error.problems.map((problem) => `  ${problemText(problem)}`),
		].join("\n");
	// Trust boundary: errors of Node have a code.
	if (error instanceof Error && "code" in error) return error.message;
	throw error;
}

// A reader that ends early, such as `head`, is no error.
process.stdout.on("error", (error: NodeJS.ErrnoException) => {
	if (error.code !== "EPIPE") throw error;
});
try {
	main();
} catch (error) {
	process.stderr.write(`architecture: ${wordsOf(error)}\n`);
	process.exitCode = 1;
}
