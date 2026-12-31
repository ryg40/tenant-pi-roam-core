// The database of a component test, in the process of its server: made-up records, and what the file has.

import { renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { caseServer } from "@earendil-works/pi-roam/v1/testing";
import { allRecords, importFile, parseImport } from "../core/exchange.ts";
import { shapeOf } from "../core/read.ts";
import type { Store } from "../core/store.ts";
import { FILE, openDatabase } from "../database.ts";

const pathNow = () => join(caseServer().dataDir, "tenant.architecture", FILE);
const open = () => openDatabase(pathNow());

type Records = Readonly<Record<string, Readonly<Record<string, unknown>>>>;

/** Imports these records, by their keys, into the table Assets. */
export async function fill(records: Records): Promise<void> {
	fillInto(open(), records);
}

/** Puts another database with these records in the place of the one that is open. */
export async function replaceFile(records: Records): Promise<void> {
	const path = pathNow();
	fillInto(openDatabase(`${path}.other`), records);
	renameSync(`${path}.other`, path);
	for (const end of ["-wal", "-shm"]) rmSync(path + end, { force: true });
}

function fillInto(store: Store, records: Records): void {
	const file = {
		format: "architecture-import/1",
		source: "example",
		table: "Assets",
		collected: "2026-01-01T00:00:00Z",
		records: Object.entries(records).map(([key, values]) => ({ key, values })),
	};
	importFile(store, { who: "test", at: new Date() }, parseImport(JSON.stringify(file)), null);
	store.close();
}

/** The value that the file has now in a text field. */
export async function savedText(key: string, field: string): Promise<string> {
	const store = open();
	const id = shapeOf(store).fields.find(({ name }) => name === field)?.id ?? 0;
	const value = allRecords(store).find((record) => record.key === key)?.values[id];
	store.close();
	return String(value ?? "");
}
