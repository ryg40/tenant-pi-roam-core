// The SQLite file: how it is made, opened, brought to the version of this code, and written in transactions. More than
// one program can have it open at the same time.

import { chmodSync, closeSync, mkdirSync, openSync, readSync, type Stats, statSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync, type SQLInputValue, type StatementSync } from "node:sqlite";
import { CoreError } from "./errors.ts";

/** The version of the schema that this code writes. */
export const VERSION = 1;

/** Marks a file as one of this program (`PRAGMA application_id`): "ARCH". */
const APPLICATION = 0x41524348;

/** How long a write waits for another program. */
const BUSY_MS = 3_000;

/** The steps from each version to the next one. A step that ran somewhere is never changed: a new one goes to the end. */
const MIGRATIONS: readonly string[] = [
	`
CREATE TABLE base (id TEXT NOT NULL, shape INTEGER NOT NULL);
CREATE TABLE tables (
	id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, position REAL NOT NULL,
	primary_field INTEGER, deleted INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE fields (
	id INTEGER PRIMARY KEY AUTOINCREMENT, table_id INTEGER NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL,
	position REAL NOT NULL, target_table INTEGER, inverse_name TEXT NOT NULL DEFAULT '',
	deleted INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE options (
	id INTEGER PRIMARY KEY AUTOINCREMENT, field_id INTEGER NOT NULL, name TEXT NOT NULL, color TEXT NOT NULL,
	position REAL NOT NULL, deleted INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE records (
	id INTEGER PRIMARY KEY AUTOINCREMENT, table_id INTEGER NOT NULL, key TEXT NOT NULL, created TEXT NOT NULL,
	deleted INTEGER NOT NULL DEFAULT 0, UNIQUE (table_id, key)
);
CREATE TABLE cells (
	record_id INTEGER NOT NULL, field_id INTEGER NOT NULL, value, source TEXT, collected TEXT,
	PRIMARY KEY (record_id, field_id)
) WITHOUT ROWID;
CREATE TABLE links (
	record_id INTEGER NOT NULL, field_id INTEGER NOT NULL, position INTEGER NOT NULL, to_record INTEGER, to_key TEXT,
	PRIMARY KEY (record_id, field_id, position)
) WITHOUT ROWID;
CREATE INDEX links_to_record ON links (to_record) WHERE to_record IS NOT NULL;
CREATE INDEX links_to_key ON links (to_key) WHERE to_key IS NOT NULL;
CREATE TABLE views (
	id INTEGER PRIMARY KEY AUTOINCREMENT, table_id INTEGER NOT NULL, name TEXT NOT NULL, position REAL NOT NULL,
	config TEXT NOT NULL, deleted INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE changes (
	id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, who TEXT NOT NULL, action TEXT NOT NULL,
	subject TEXT NOT NULL, undone INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE change_items (
	id INTEGER PRIMARY KEY AUTOINCREMENT, change_id INTEGER NOT NULL, kind TEXT NOT NULL, row_id INTEGER NOT NULL,
	field_id INTEGER, before TEXT, after TEXT
);
CREATE INDEX change_items_change ON change_items (change_id);
CREATE INDEX change_items_record ON change_items (row_id, change_id) WHERE kind IN ('record', 'cell');
INSERT INTO base VALUES (lower(hex(randomblob(8))), 1);
`,
];

/** One open file. */
export class Store {
	readonly path: string;
	/** The id of the change that the last write made; `undefined` when it changed nothing. */
	changed: number | undefined;
	readonly #db: DatabaseSync;
	readonly #statements = new Map<string, StatementSync>();

	private constructor(path: string, db: DatabaseSync) {
		this.path = path;
		this.#db = db;
	}

	/**
	 * Opens the file, or makes it with mode 0600 and lets `fill` write its first tables. A file of a newer version, or of
	 * another program, is refused before anything is written.
	 */
	static open(path: string, fill: (store: Store) => void): Store {
		makeFile(path);
		let db: DatabaseSync | undefined;
		try {
			db = new DatabaseSync(path, { timeout: BUSY_MS });
			const store = new Store(path, db);
			// Again from the open database: the newest version can still be in the write-ahead log.
			store.#check();
			// Only now a file without marks is known to be no one else's.
			forOwnerOnly(path);
			db.exec("PRAGMA journal_mode = WAL");
			if (store.#version() < VERSION) store.#migrate(fill);
			return store;
		} catch (error) {
			db?.close();
			throw coreErrorOf(error, path);
		}
	}

	close(): void {
		this.#statements.clear();
		this.#db.close();
	}

	/** Each row of `sql`. */
	all<Row>(sql: string, ...values: SQLInputValue[]): Row[] {
		// The columns of our own statements: `Row` names them at the call.
		return this.#told(() => this.#prepared(sql).all(...values) as Row[]);
	}

	/** The first row of `sql`. */
	one<Row>(sql: string, ...values: SQLInputValue[]): Row | undefined {
		return this.#told(() => this.#prepared(sql).get(...values) as Row | undefined);
	}

	/** Runs `sql`; answers the id of the row that it added. */
	run(sql: string, ...values: SQLInputValue[]): number {
		return this.#told(() => Number(this.#prepared(sql).run(...values).lastInsertRowid));
	}

	/** Runs statements without values. */
	exec(sql: string): void {
		this.#db.exec(sql);
	}

	/** A number that differs after another program or connection wrote the file. */
	outside(): number {
		return this.one<{ data_version: number }>("PRAGMA data_version")?.data_version ?? 0;
	}

	/** Runs `act` as one transaction: all of it is written, or nothing when it throws. */
	write<T>(act: () => T): T {
		return this.#transaction(act, "COMMIT");
	}

	/** Runs `act` and takes back all that it wrote: what it answers is what a `write` of it would do. */
	rehearse<T>(act: () => T): T {
		return this.#transaction(act, "ROLLBACK");
	}

	#transaction<T>(act: () => T, end: "COMMIT" | "ROLLBACK"): T {
		try {
			this.#db.exec("BEGIN IMMEDIATE");
			const result = act();
			this.#db.exec(end);
			return result;
		} catch (error) {
			if (this.#db.isTransaction) this.#db.exec("ROLLBACK");
			throw coreErrorOf(error, this.path);
		}
	}

	/** Runs `act`, and gives an error of SQLite the words of the core. */
	#told<T>(act: () => T): T {
		try {
			return act();
		} catch (error) {
			throw coreErrorOf(error, this.path);
		}
	}

	#prepared(sql: string): StatementSync {
		let statement = this.#statements.get(sql);
		if (statement === undefined) {
			statement = this.#db.prepare(sql);
			this.#statements.set(sql, statement);
		}
		return statement;
	}

	#version(): number {
		return this.one<{ user_version: number }>("PRAGMA user_version")?.user_version ?? 0;
	}

	#check(): void {
		const application = this.one<{ application_id: number }>("PRAGMA application_id")?.application_id ?? 0;
		const objects = this.one<{ n: number }>("SELECT count(*) AS n FROM sqlite_schema")?.n ?? 0;
		checkMarks(this.path, application, this.#version(), objects === 0);
	}

	#migrate(fill: (store: Store) => void): void {
		this.write(() => {
			// Another program can have done it while this one waited.
			const from = this.#version();
			for (const step of MIGRATIONS.slice(from)) this.#db.exec(step);
			this.#db.exec(`PRAGMA application_id = ${APPLICATION}; PRAGMA user_version = ${VERSION}`);
			if (from === 0) fill(this);
		});
	}
}

/** What is at `path`, or `undefined`. A folder that may not be read is refused like a file that cannot be opened. */
export function fileAt(path: string): Stats | undefined {
	try {
		return statSync(path, { throwIfNoEntry: false });
	} catch (error) {
		throw coreErrorOf(error, path);
	}
}

/** Makes an empty file for the owner only, or checks one that is there and takes the rights of others from ours. */
function makeFile(path: string): void {
	try {
		mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
		try {
			closeSync(openSync(path, "wx", 0o600));
			return;
		} catch (error) {
			if (errno(error) !== "EEXIST") throw error;
		}
		if (hasOurMarks(path)) forOwnerOnly(path);
	} catch (error) {
		throw coreErrorOf(error, path);
	}
}

/** Takes the rights of others from a file of this program. */
function forOwnerOnly(path: string): void {
	if ((statSync(path).mode & 0o077) !== 0) chmodSync(path, 0o600);
}

/**
 * Checks the marks in the first page of the file, without SQLite: that opens no write-ahead log beside a file to refuse.
 * `false`: there are none yet.
 */
function hasOurMarks(path: string): boolean {
	const header = Buffer.alloc(100);
	const file = openSync(path, "r");
	try {
		const read = readSync(file, header, 0, 100, 0);
		if (read === 0) return false;
		if (read < 100 || header.toString("latin1", 0, 15) !== "SQLite format 3") throw new CoreError("foreign", path);
	} finally {
		closeSync(file);
	}
	const application = header.readInt32BE(68);
	const version = header.readInt32BE(60);
	// Without marks, a file of this program can have them in its write-ahead log: the open database tells.
	if (application === 0 && version === 0) return false;
	checkMarks(path, application, version, false);
	return true;
}

function checkMarks(path: string, application: number, version: number, isEmpty: boolean): void {
	if (isEmpty && application === 0 && version === 0) return;
	if (application !== APPLICATION) throw new CoreError("foreign", path);
	if (version > VERSION) throw new CoreError("newer", `${path} has version ${version}, this program knows ${VERSION}`);
}

/** The code of an error of Node. */
function errno(error: unknown): string | undefined {
	// Trust boundary: errors of Node are untyped.
	return error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : undefined;
}

/** An error of the file system or of SQLite as one of the core; another one stays as it is. */
function coreErrorOf(error: unknown, path: string): unknown {
	if (error instanceof CoreError) return error;
	const code = errno(error);
	if (code === undefined) return error;
	// Trust boundary: `node:sqlite` puts the result code of SQLite on its error.
	const sqlite =
		error instanceof Error && "errcode" in error && typeof error.errcode === "number" ? error.errcode & 0xff : 0;
	if (sqlite === 5 || sqlite === 6) return new CoreError("busy", path);
	if (sqlite === 11 || sqlite === 26) return new CoreError("foreign", path);
	if (code === "ERR_SQLITE_ERROR" && sqlite !== 8 && sqlite !== 10 && sqlite !== 13 && sqlite !== 14) return error;
	return new CoreError("unreadable", `${path}: ${error instanceof Error ? error.message : code}`);
}
