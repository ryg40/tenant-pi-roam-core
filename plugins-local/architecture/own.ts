// What only the page of this plugin calls: the changes, the undo, the history of a record and the import.

import {
	arr,
	int,
	lit,
	map,
	method,
	nullable,
	obj,
	oneOf,
	opt,
	Server,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { Id, Value, ViewConfig } from "./contract.ts";
import { REFUSALS } from "./core/errors.ts";
import { ACTIONS, COLORS, FIELD_TYPES } from "./core/types.ts";
import { architecturePlugin } from "./plugin.ts";

/** A name as it is typed. The core decides about its form, so that a refusal has words. */
const Name = str({ max: 1_000 });

const NewValues = map(nullable(Value));

const NewOption = obj({ id: nullable(Id), name: Name, color: oneOf(...COLORS) });

const NewField = obj({
	table: Id,
	name: Name,
	type: oneOf(...FIELD_TYPES),
	options: arr(NewOption, { max: 500 }),
	target: nullable(Id),
	inverse: Name,
});

/** One change that a person makes. */
export const Order = union([
	obj({ kind: lit("add-record"), table: Id, values: NewValues }),
	obj({ kind: lit("duplicate-record"), record: Id }),
	obj({ kind: lit("delete-record"), records: arr(Id, { min: 1, max: 10_000 }) }),
	/** `was` has the value of each field that the person saw: another one since then refuses the change. */
	obj({ kind: lit("edit"), record: Id, values: NewValues, was: NewValues }),
	obj({ kind: lit("add-field"), field: NewField }),
	obj({
		kind: lit("change-field"),
		field: Id,
		name: opt(Name),
		inverse: opt(Name),
		options: opt(obj({ from: arr(NewOption, { max: 500 }), to: arr(NewOption, { max: 500 }) })),
	}),
	obj({ kind: lit("add-option"), field: Id, name: Name }),
	obj({ kind: lit("duplicate-field"), field: Id }),
	obj({ kind: lit("delete-field"), field: Id }),
	obj({ kind: lit("add-view"), table: Id, name: Name, config: nullable(ViewConfig) }),
	obj({ kind: lit("change-view"), view: Id, name: opt(Name), config: opt(ViewConfig) }),
	obj({ kind: lit("duplicate-view"), view: Id }),
	obj({ kind: lit("delete-view"), view: Id }),
	obj({ kind: lit("add-table"), name: Name }),
	obj({ kind: lit("rename-table"), table: Id, name: Name }),
	obj({ kind: lit("delete-table"), table: Id }),
	/** `change` is the one that the page named to the person: another one since then refuses it. */
	obj({ kind: lit("undo"), change: Id }),
	obj({ kind: lit("redo"), change: Id }),
]);

/** One change that a person makes. */
export type Order = Static<typeof Order>;

const Refused = obj({ kind: lit("refused"), code: oneOf(...REFUSALS), detail: str() });

/** Why nothing happened. */
export type Refused = Static<typeof Refused>;

/** How a change ended: `id` is that of the new thing, `change` its own one in the log, which an undo names. */
export const Done = union([obj({ kind: lit("done"), id: nullable(Id), change: int() }), Refused]);

/** How a change ended. */
export type Done = Static<typeof Done>;

const Change = obj({ id: Id, at: str(), who: str(), action: oneOf(...ACTIONS), subject: str() });

/** What an undo and a redo would do now. */
export const Undo = obj({ undo: nullable(Change), redo: nullable(Change) });

const HistoryLine = obj({
	id: Id,
	at: str(),
	who: str(),
	action: oneOf(...ACTIONS),
	subject: str(),
	field: nullable(Id),
	before: nullable(Value),
	after: nullable(Value),
});

/** The history of a record, newest first. */
export const History = arr(HistoryLine);

/** The most characters of one part of a file that is sent for an import: with each one escaped it fits a message. */
export const PART_MAX = 150_000;

/** The most parts of one file: 60 million characters. */
export const PARTS_MAX = 400;

/** One part of a file. The parts come one after the other; the first one drops what was there. */
export const FilePart = obj({
	file: str({ min: 1, max: 100 }),
	index: int({ min: 0, max: PARTS_MAX - 1 }),
	text: str({ max: PART_MAX }),
});

const Problem = obj({
	record: str(),
	field: str(),
	what: oneOf(
		"json",
		"format",
		"source",
		"table",
		"collected",
		"records",
		"key",
		"twice",
		"values",
		"field",
		"value",
		"too-large",
	),
});

const ImportResult = obj({
	source: str(),
	table: Id,
	collected: str(),
	records: int(),
	added: int(),
	changed: int(),
	same: int(),
	keptOwn: int(),
	keptOther: int(),
	deleted: int(),
	waiting: int(),
	options: arr(obj({ field: Id, name: str() })),
	preview: arr(
		union([
			obj({ kind: lit("add"), key: str(), name: str() }),
			obj({ kind: lit("change"), key: str(), name: str(), field: Id, before: str(), after: str() }),
		]),
	),
});

/** How a preview or an import ended. `change` is where the file was for a preview, and the import itself after one. */
export const Imported = union([
	obj({ kind: lit("done"), change: int(), result: ImportResult }),
	/** The import changed nothing: it is not in the log, so no undo can name it. */
	obj({ kind: lit("unchanged") }),
	obj({ kind: lit("problems"), problems: arr(Problem) }),
	/** The parts of the file are not there, for example after a restart of the Pi. */
	obj({ kind: lit("lost") }),
	Refused,
]);

/** How a preview or an import ended. */
export type Imported = Static<typeof Imported>;

/** The changes of a person, for owners only. */
export const Desk = architecturePlugin.remote("desk", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { undo: Undo, path: str() },
	methods: {
		/** Each write and preview names the `database` of the mark that the person saw: another one is refused. */
		change: method(obj({ database: str(), order: Order }), Done),
		history: method(obj({ record: Id }), History),
		send: method(FilePart),
		preview: method(obj({ database: str(), file: str() }), Imported),
		/** Takes the file, when the database still is where it was at the preview. */
		take: method(obj({ database: str(), file: str(), change: int() }), Imported),
	},
});
