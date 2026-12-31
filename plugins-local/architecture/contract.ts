// What another plugin of the same Pi reads for an owner: the tables, fields, views and records, the links in both
// directions, and that something changed. It writes nothing.
//
// How to follow the records: read all parts with `records` and keep the `change` of the first one. When `mark` has a
// greater one, read all parts with `changed` since the one that you have. Another `base` or another `database` is another
// file: start again.

import {
	arr,
	bool,
	int,
	lit,
	map,
	method,
	nullable,
	num,
	obj,
	oneOf,
	Server,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { REFUSALS } from "./core/errors.ts";
import { COLORS, FIELD_TYPES, OPERATORS } from "./core/types.ts";
import { architecturePlugin } from "./plugin.ts";

/** The id of a table, a field, an option, a view, a record or a change. No id is used twice. */
export const Id = int({ min: 1 });

/** A value by the type of its field: see `Value` in `core/types.ts`. */
export const Value = union([str(), num(), bool(), arr(union([int(), str()]))]);

const Table = obj({ id: Id, name: str(), primary: Id });

const Option = obj({ id: Id, name: str(), color: oneOf(...COLORS) });

const Field = obj({
	id: Id,
	table: Id,
	name: str(),
	type: oneOf(...FIELD_TYPES),
	options: arr(Option),
	target: nullable(Id),
	inverse: str(),
});

const Rule = obj({ field: Id, op: oneOf(...OPERATORS), value: union([str({ max: 1_000 }), arr(Id, { max: 500 })]) });

/** How a view shows its table. */
export const ViewConfig = obj({
	layout: lit("grid"),
	columns: arr(obj({ field: Id, width: int({ min: 40, max: 2_000 }), hidden: bool() }), { max: 1_000 }),
	filter: obj({ join: oneOf("and", "or"), rules: arr(Rule, { max: 100 }) }),
	sorts: arr(obj({ field: Id, down: bool() }), { max: 20 }),
	group: nullable(Id),
});

const View = obj({ id: Id, table: Id, name: str(), config: ViewConfig });

/** The tables with their fields and views, each list in its order. */
export const Shape = obj({ tables: arr(Table), fields: arr(Field), views: arr(View) });

/**
 * A record. A link can name a record that is deleted: it is not among the records then. `off` names the fields whose
 * checkbox is known to be off: `values` has none for them, as for one that nobody set.
 */
export const RecordRow = obj({ id: Id, table: Id, key: str(), values: map(Value), off: arr(Id) });

/**
 * Where the file is: `change` grows with each change, whoever made it. `database` tells the open file from each other
 * one on the disk, also from a copy with the same `base`.
 */
export const Mark = union([
	obj({ kind: lit("opening") }),
	obj({ kind: lit("failed"), code: oneOf(...REFUSALS), detail: str() }),
	obj({ kind: lit("open"), base: str(), change: int(), database: str() }),
]);

/** Where the file is. */
export type Mark = Static<typeof Mark>;

/** One part of the records; `more`: the next one starts after the last record or the last id in `gone`. */
export const Records = obj({ base: str(), change: int(), records: arr(RecordRow), gone: arr(Id), more: bool() });

/** One part of the records. */
export type Records = Static<typeof Records>;

const Link = obj({ field: Id, from: Id, to: Id });

/** The links of a record: `from` it to others, and from others `to` it. */
export const Links = obj({ from: arr(Link), to: arr(Link) });

/** The reads of this contract. */
export const READS = {
	/** The records after the id `after`; 0 for the first part. */
	records: method(obj({ after: int({ min: 0 }) }), Records),
	/** The records that changed after the change `since`, after the id `after`; `gone` are the ids of deleted ones. */
	changed: method(obj({ since: int({ min: 0 }), after: int({ min: 0 }) }), Records),
	links: method(obj({ record: Id }), Links),
};

/** The tables of this Pi, for owners only. The file is open while somebody holds this. */
export const Architecture = architecturePlugin.remote("tables", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { mark: Mark, shape: Shape },
	methods: READS,
});
