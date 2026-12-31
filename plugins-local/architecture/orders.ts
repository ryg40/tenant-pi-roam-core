// Carries out one change of a person on the database.

import {
	addField,
	addOption,
	addRecord,
	addTable,
	addView,
	changeField,
	changeView,
	deleteField,
	deleteRecords,
	deleteTable,
	deleteView,
	duplicateField,
	duplicateRecord,
	duplicateView,
	redo,
	renameTable,
	setValues,
	undo,
} from "./core/edit.ts";
import { importFile, parseImport } from "./core/exchange.ts";
import type { Author } from "./core/log.ts";
import { markOf } from "./core/read.ts";
import type { Store } from "./core/store.ts";
import type { Done, Imported, Order } from "./own.ts";
import { wire } from "./wire.ts";

/**
 * Carries out `order`; answers the id of what it added, and that of its own change in the log. An edit to the value that
 * is there already makes none: it answers the last one, up to which the page waits for its records.
 */
export function carryOut(store: Store, author: Author, order: Order): Done {
	const id = act(store, author, order);
	return { kind: "done", id: id ?? null, change: store.changed ?? markOf(store).change };
}

/** Takes the import file `text` when nothing changed since the change `expected`, that of its preview. */
export function takeImport(store: Store, author: Author, text: string, expected: number): Imported {
	const result = importFile(store, author, parseImport(text), expected);
	if (store.changed === undefined) return { kind: "unchanged" };
	return { kind: "done", change: store.changed, result: wire(result) };
}

function act(store: Store, author: Author, order: Order): number | undefined {
	switch (order.kind) {
		case "add-record":
			return addRecord(store, author, order.table, order.values);
		case "duplicate-record":
			return duplicateRecord(store, author, order.record);
		case "delete-record":
			deleteRecords(store, author, order.records);
			return;
		case "edit":
			setValues(store, author, order.record, order.values, order.was);
			return;
		case "add-field":
			return addField(store, author, order.field);
		case "change-field":
			changeField(store, author, order.field, order);
			return;
		case "add-option":
			return addOption(store, author, order.field, order.name);
		case "duplicate-field":
			return duplicateField(store, author, order.field);
		case "delete-field":
			deleteField(store, author, order.field);
			return;
		case "add-view":
			return addView(store, author, order.table, order.name, order.config);
		case "change-view":
			changeView(store, author, order.view, order);
			return;
		case "duplicate-view":
			return duplicateView(store, author, order.view);
		case "delete-view":
			deleteView(store, author, order.view);
			return;
		case "add-table":
			// The page opens the view of the new table.
			return addTable(store, author, order.name).view;
		case "rename-table":
			renameTable(store, author, order.table, order.name);
			return;
		case "delete-table":
			deleteTable(store, author, order.table);
			return;
		case "undo":
			undo(store, author, order.change);
			return;
		case "redo":
			redo(store, author, order.change);
			return;
	}
}
