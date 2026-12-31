// The rules of the database whose failure loses data: what an import may write, that a failed one writes nothing, what an
// undo brings back, and which file is refused.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { csvOf } from "../core/csv.ts";
import { addField, addView, deleteRecords, redo, setValues, undo } from "../core/edit.ts";
import { CoreError } from "../core/errors.ts";
import { allRecords, ImportError, importFile, parseImport, previewImport } from "../core/exchange.ts";
import { exportFile } from "../core/export-file.ts";
import { linksOf, markOf, shapeOf, undoStateOf } from "../core/read.ts";
import type { Store } from "../core/store.ts";
import { openDatabase } from "../database.ts";
import { OpenFile } from "../open-file.ts";
import { carryOut, takeImport } from "../orders.ts";
import type { Order } from "../own.ts";

const CLI = fileURLToPath(new URL("../cli.ts", import.meta.url));

let folder: string;
let path: string;
let store: Store;

beforeEach(async () => {
	folder = await mkdtemp(join(tmpdir(), "tenant-architecture-"));
	path = join(folder, "data", "architecture.sqlite");
	store = openDatabase(path);
});

afterEach(async () => {
	store.close();
	await rm(folder, { recursive: true, force: true });
});

const AT = new Date("2026-01-05T10:00:00Z");
const ANNA = { who: "Anna", at: AT };

type Values = Readonly<Record<string, unknown>>;

/** A file of the source `net` with these records, collected on this day of January. */
const textOf = (records: Readonly<Record<string, Values>>, day = 1, source = "net") =>
	JSON.stringify({
		format: "architecture-import/1",
		source,
		table: "Assets",
		collected: `2026-01-0${day}T08:00:00Z`,
		records: Object.entries(records).map(([key, values]) => ({ key, values })),
	});

const fileOf = (...file: Parameters<typeof textOf>) => parseImport(textOf(...file));

const take = (...file: Parameters<typeof fileOf>) => importFile(store, ANNA, fileOf(...file), null);

const fieldId = (name: string) => shapeOf(store).fields.find((field) => field.name === name)!.id;
const recordAt = (key: string) => allRecords(store).find((record) => record.key === key);
const value = (key: string, field: string) => recordAt(key)?.values[fieldId(field)];
const id = (key: string) => recordAt(key)!.id;

/** All that a reader finds. */
const content = () => ({ shape: shapeOf(store), records: allRecords(store), mark: markOf(store) });

const refusal = (code: string) => (error: unknown) => error instanceof CoreError && error.code === code;

describe("an import", () => {
	it("keeps each value that a person changed or emptied, updates its own, and deletes nothing", () => {
		take({
			"mac:1": { Name: "Gateway", Address: "192.0.2.1", Port: "1", Role: "Routes" },
			"mac:2": { Name: "Old switch" },
		});
		setValues(store, ANNA, id("mac:1"), { [fieldId("Address")]: "192.0.2.99", [fieldId("Role")]: null });

		const result = take({ "mac:1": { Name: "Gateway 2", Address: "192.0.2.2", Role: "Routes more" } }, 2);

		assert.equal(value("mac:1", "Name"), "Gateway 2");
		assert.equal(value("mac:1", "Address"), "192.0.2.99");
		assert.equal(value("mac:1", "Role"), undefined);
		assert.equal(value("mac:1", "Port"), "1");
		assert.equal(value("mac:2", "Name"), "Old switch");
		assert.deepEqual([result.changed, result.keptOwn], [1, 2]);
	});

	it("fills only empty fields from another source, and replaces no newer value by an older file", () => {
		take({ "mac:1": { Name: "Gateway", Vendor: "Newer" } }, 3);
		take({ "mac:1": { Name: "Other name", Model: "M1" } }, 4, "hosts");
		take({ "mac:1": { Vendor: "Older", Network: "Default" } }, 2);
		assert.deepEqual(
			["Name", "Model", "Vendor", "Network", "Source"].map((name) => value("mac:1", name)),
			["Gateway", "M1", "Newer", "Default", "net"],
		);
	});

	it("does not bring back a record that a person deleted", () => {
		take({ "mac:1": { Name: "Gateway" } });
		deleteRecords(store, ANNA, [id("mac:1")]);
		assert.equal(take({ "mac:1": { Name: "Gateway" } }, 2).deleted, 1);
		assert.equal(recordAt("mac:1"), undefined);
	});

	it("links to a record that a later file brings", () => {
		take({ "app:1/web": { Name: "Web", "Runs on": ["pve:7"] } });
		assert.deepEqual(value("app:1/web", "Runs on"), ["pve:7"]);
		take({ "pve:7": { Name: "Guest" } }, 1, "hosts");
		assert.deepEqual(value("app:1/web", "Runs on"), [id("pve:7")]);
	});

	it("leaves everything as it was when one value does not fit, and when it is only a preview", () => {
		take({ "mac:1": { Name: "Gateway" } });
		const before = content();
		assert.throws(
			() => take({ "mac:1": { Name: "New" }, "mac:3": { Name: "Three", Kind: "New kind", "Memory GB": "much" } }, 2),
			(error) =>
				error instanceof ImportError &&
				error.problems.length === 1 &&
				error.problems[0]?.record === "mac:3" &&
				error.problems[0].field === "Memory GB",
		);
		assert.deepEqual(content(), before);
		const preview = previewImport(store, ANNA, fileOf({ "mac:3": { Name: "Three", Kind: "New kind" } }));
		assert.deepEqual([preview.added, preview.options.length], [1, 1]);
		assert.deepEqual(content(), before);
		// The file on the disk too, as another program reads it.
		const other = openDatabase(path);
		assert.deepEqual(allRecords(other), before.records);
		other.close();
	});

	it("refuses to write when something changed since the preview", () => {
		const { change } = markOf(store);
		take({ "mac:1": { Name: "Gateway" } });
		assert.throws(() => importFile(store, ANNA, fileOf({ "mac:2": { Name: "B" } }), change), refusal("moved"));
		assert.equal(recordAt("mac:2"), undefined);
	});

	it("names no change to undo when another program imported a newer file of the source since the preview", () => {
		take({ a: { Name: "Printer" } });
		setValues(store, ANNA, id("a"), { [fieldId("Address")]: "192.0.2.5" });
		const { change } = markOf(store);
		const text = textOf({ a: { Name: "Printer 2" } }, 2);
		assert.equal(previewImport(store, ANNA, parseImport(text)).changed, 1);
		take({ a: { Name: "Printer" } }, 3);
		const taken = takeImport(store, ANNA, text, change);
		// As the page does it: it offers an undo of the change that the answer names.
		if (taken.kind === "done") undo(store, ANNA, taken.change);
		assert.equal(value("a", "Address"), "192.0.2.5");
		assert.equal(taken.kind, "unchanged");
	});
});

describe("an edit", () => {
	it("is refused when the value changed since the person saw it, and nothing is written", () => {
		take({ a: { Name: "A", Address: "192.0.2.1" } });
		setValues(store, ANNA, id("a"), { [fieldId("Address")]: "192.0.2.5" });
		const before = content();
		const [name, address] = [fieldId("Name"), fieldId("Address")];
		assert.throws(
			() =>
				setValues(
					store,
					ANNA,
					id("a"),
					{ [name]: "C", [address]: "192.0.2.9" },
					{ [name]: "A", [address]: "192.0.2.1" },
				),
			refusal("moved"),
		);
		assert.deepEqual(content(), before);
	});
});

describe("an undo", () => {
	it("brings back a deleted record with its values and its links in both directions", () => {
		take({
			host: { Name: "Host" },
			guest: { Name: "Guest", "Runs on": ["host"], "Memory GB": 8 },
			app: { Name: "App", "Runs on": ["guest"] },
		});
		const before = allRecords(store);
		const guest = id("guest");
		const links = linksOf(store, guest);
		assert.deepEqual([links.from.length, links.to.length], [1, 1]);

		deleteRecords(store, ANNA, [guest]);
		assert.equal(recordAt("guest"), undefined);
		assert.deepEqual(linksOf(store, id("app")).from, []);

		undo(store, ANNA, undoStateOf(store).undo!.id);
		assert.deepEqual(allRecords(store), before);
		assert.deepEqual(linksOf(store, guest), links);
	});

	it("takes back a whole import, and gives an undone value back to its import", () => {
		take({ a: { Name: "A", Address: "192.0.2.1" } });
		setValues(store, ANNA, id("a"), { [fieldId("Address")]: "192.0.2.5" });
		undo(store, ANNA, undoStateOf(store).undo!.id);
		take({ a: { Name: "A", Address: "192.0.2.2" }, b: { Name: "B", Status: "Asleep" } }, 2);
		assert.equal(value("a", "Address"), "192.0.2.2");

		undo(store, ANNA, undoStateOf(store).undo!.id);
		assert.equal(value("a", "Address"), "192.0.2.1");
		assert.equal(recordAt("b"), undefined);
		// It is as if it never was, so the next import adds it.
		assert.equal(take({ b: { Name: "B" } }, 3).added, 1);
	});

	it("refuses when another change came after the one that the person saw", () => {
		take({ a: { Name: "A" }, b: { Name: "B" } });
		const [a, b] = [id("a"), id("b")];
		// Another program writes right after the deletion, before its answer is made.
		const write = store.write.bind(store);
		store.write = (act) => {
			const result = write(act);
			const other = openDatabase(path);
			setValues(other, ANNA, b, { [fieldId("Name")]: "B2" });
			other.close();
			return result;
		};
		const deleted = carryOut(store, ANNA, { kind: "delete-record", records: [a] });
		store.write = write;
		const before = content();
		assert.ok(deleted.kind === "done");
		assert.throws(() => undo(store, ANNA, deleted.change), refusal("moved"));
		assert.deepEqual(content(), before);
		assert.equal(value("b", "Name"), "B2");
	});

	it("is not offered for a redo after a new change", () => {
		take({ a: { Name: "A" } });
		const set = (text: string) => setValues(store, ANNA, id("a"), { [fieldId("Role")]: text });
		const back = () => undo(store, ANNA, undoStateOf(store).undo!.id);
		set("First");
		back();
		set("Second");
		back();
		redo(store, ANNA, undoStateOf(store).redo!.id);
		assert.equal(value("a", "Role"), "Second");
		assert.equal(undoStateOf(store).redo, null);
	});

	it("of a new view gives the structure a new number, so that a page lets the view go", () => {
		const { tables, views } = shapeOf(store);
		addView(store, ANNA, tables[0]!.id, "Mine", null);
		const { shape } = markOf(store);
		undo(store, ANNA, undoStateOf(store).undo!.id);
		assert.deepEqual(shapeOf(store).views, views);
		assert.ok(markOf(store).shape > shape);
	});
});

describe("an export", () => {
	it("takes the check from a checkbox in a second inventory, and leaves out one that nobody set", () => {
		const second = openDatabase(join(folder, "second.sqlite"));
		try {
			for (const one of [store, second])
				addField(one, ANNA, {
					table: shapeOf(one).tables[0]!.id,
					name: "Enabled",
					type: "checkbox",
					options: [],
					target: null,
					inverse: "",
				});
			const transfer = (day: number) => {
				const shape = shapeOf(store);
				const at = new Date(`2026-02-0${day}T08:00:00Z`);
				const text = exportFile(shape.tables[0]!, shape, allRecords(store), "architecture", at);
				importFile(second, ANNA, parseImport(text), null);
				return parseImport(text).records.map(({ values }) => values.Enabled);
			};
			const there = () => allRecords(second).map(({ values }) => values[fieldId("Enabled")]);
			take({ a: { Name: "A", Enabled: true }, b: { Name: "B" } });
			assert.deepEqual(transfer(1), [true, undefined]);
			assert.deepEqual(there(), [true, undefined]);
			take({ a: { Enabled: false } }, 2);
			assert.deepEqual(transfer(2), [false, undefined]);
			assert.deepEqual(there(), [undefined, undefined]);
		} finally {
			second.close();
		}
	});

	it("writes a text that a spreadsheet would run as a text, also the name of a choice", () => {
		take({
			a: { Name: "=HYPERLINK(1)", Role: '"><img src=x onerror=alert(1)>', Kind: "Router, indoor", Status: "=1+1" },
		});
		const { fields } = shapeOf(store);
		const columns = ["Name", "Role", "Kind", "Status"].map((name) => fields.find((field) => field.name === name)!);
		const [, line] = csvOf(columns, allRecords(store), () => undefined).split("\r\n");
		assert.equal(line, `"'=HYPERLINK(1)","""><img src=x onerror=alert(1)>","Router, indoor","'=1+1"`);
	});

	it("leaves a file that exists as it was", async () => {
		const file = join(folder, "taken.json");
		await writeFile(file, "mine");
		const { status } = spawnSync(process.execPath, [CLI, "export", "--db", path, "--out", file]);
		assert.equal(status, 1);
		assert.equal(await readFile(file, "utf8"), "mine");
	});
});

describe("the command", () => {
	it("refuses a link that is the key of one record and the name of another, and takes key: for the key", () => {
		take({ web: { Name: "Production" }, "vm:2": { Name: "web" }, x: { Name: "X" } });
		const set = (target: string) =>
			spawnSync(process.execPath, [CLI, "set", "x", `Runs on=${target}`, "--db", path], { encoding: "utf8" });
		const refused = set("web");
		assert.equal(refused.status, 1);
		assert.match(refused.stderr, /key:web, key:vm:2/);
		assert.equal(value("x", "Runs on"), undefined);
		assert.equal(set("key:web").status, 0);
		assert.deepEqual(value("x", "Runs on"), [id("web")]);
	});
});

describe("the file", () => {
	it("takes no write of a person who saw another one with the same record", () => {
		const second = join(folder, "second.sqlite");
		let now = path;
		const file = new OpenFile(() => now, new Set());
		const add = (seen: string) =>
			carryOut(file.storeOf(seen), ANNA, {
				kind: "add-record",
				table: shapeOf(store).tables[0]!.id,
				values: { [fieldId("Name")]: "One" },
			});
		try {
			file.store();
			const seen = file.identity;
			const first = add(seen);
			now = second;
			file.store();
			assert.deepEqual(add(file.identity), first);
			const before = allRecords(file.store());
			assert.ok(first.kind === "done" && first.id !== null);
			const order: Order = { kind: "delete-record", records: [first.id] };
			assert.throws(() => carryOut(file.storeOf(seen), ANNA, order), refusal("other-file"));
			assert.deepEqual(allRecords(file.store()), before);
		} finally {
			file.end();
		}
	});

	it("is only for its owner", async () => {
		assert.equal((await stat(path)).mode & 0o777, 0o600);
	});

	it("is refused and not changed when a newer version wrote it, or another program", async () => {
		store.close();
		for (const [name, marks, code] of [
			["newer", "PRAGMA application_id = 0x41524348; PRAGMA user_version = 99", "newer"],
			["other", "PRAGMA user_version = 1", "foreign"],
		] as const) {
			const file = join(folder, `${name}.sqlite`);
			const db = new DatabaseSync(file);
			db.exec(`CREATE TABLE thing (id INTEGER); INSERT INTO thing VALUES (1); ${marks}`);
			db.close();
			const before = await readFile(file);
			assert.throws(() => openDatabase(file), refusal(code));
			assert.deepEqual(await readFile(file), before);
		}
		store = openDatabase(path);
	});
});
