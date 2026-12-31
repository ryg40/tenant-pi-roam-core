// What a typed or pasted text means.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { RecordRow } from "../core/types.ts";
import { recordMeant, unclearRecords } from "../core/values.ts";

describe("a typed link", () => {
	it("names no record when two have the name, also when it is the key of one of them", () => {
		const web = { id: 1, table: 1, key: "web", values: { 1: "web" }, off: [] };
		const other = { ...web, id: 2, key: "web-2" };
		const meant = (text: string) => recordMeant([web, other], (one: RecordRow) => String(one.values[1]), text);
		assert.equal(meant("web"), "twice");
		assert.equal(meant("web-2"), 2);
	});

	it("shows the key of each record whose name or key can mean another one", () => {
		const row = (id: number, key: string, name: string) => ({ id, table: 1, key, values: { 1: name }, off: [] });
		const unclear = (...records: RecordRow[]) => [...unclearRecords(records, (one) => String(one.values[1]))];
		const clear = row(3, "db", "db");
		assert.deepEqual(unclear(row(1, "web", "Production"), row(2, "vm:2", "Web"), clear), [1, 2]);
		assert.deepEqual(unclear(row(1, "vm:1", "web"), row(2, "vm:2", "web"), clear), [1, 2]);
	});
});
