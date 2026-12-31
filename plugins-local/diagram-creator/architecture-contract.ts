// What this plugin reads of the plugin `tenant.architecture`: the tables, fields, views and records, and that something
// changed. The declaration is that of `contract.ts` there, written down again: a plugin cannot import from another one, and
// this one also works without it. A change there needs the same change here; `scripts/plugin-contracts.test.mjs` compares
// the two.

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
	plugin,
	Server,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";

const REFUSALS = [
	"newer",
	"foreign",
	"unreadable",
	"busy",
	"gone",
	"name",
	"taken",
	"value",
	"too-large",
	"needed",
	"moved",
	"other-file",
	"nothing",
] as const;

const FIELD_TYPES = ["text", "long", "number", "checkbox", "date", "url", "select", "multi", "link"] as const;

const COLORS = ["blue", "cyan", "teal", "green", "yellow", "orange", "red", "pink", "purple", "gray"] as const;

const OPERATORS = [
	"contains",
	"not-contains",
	"is",
	"is-not",
	"more",
	"less",
	"any-of",
	"none-of",
	"empty",
	"not-empty",
] as const;

const Id = int({ min: 1 });

const Value = union([str(), num(), bool(), arr(union([int(), str()]))]);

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

const ViewConfig = obj({
	layout: lit("grid"),
	columns: arr(obj({ field: Id, width: int({ min: 40, max: 2_000 }), hidden: bool() }), { max: 1_000 }),
	filter: obj({ join: oneOf("and", "or"), rules: arr(Rule, { max: 100 }) }),
	sorts: arr(obj({ field: Id, down: bool() }), { max: 20 }),
	group: nullable(Id),
});

const View = obj({ id: Id, table: Id, name: str(), config: ViewConfig });

const Shape = obj({ tables: arr(Table), fields: arr(Field), views: arr(View) });

const RecordRow = obj({ id: Id, table: Id, key: str(), values: map(Value), off: arr(Id) });

const Mark = union([
	obj({ kind: lit("opening") }),
	obj({ kind: lit("failed"), code: oneOf(...REFUSALS), detail: str() }),
	obj({ kind: lit("open"), base: str(), change: int(), database: str() }),
]);

const Records = obj({ base: str(), change: int(), records: arr(RecordRow), gone: arr(Id), more: bool() });

const Link = obj({ field: Id, from: Id, to: Id });

const Links = obj({ from: arr(Link), to: arr(Link) });

/** One value of a record. */
export type Value = Static<typeof Value>;
/** A field of a table. */
export type Field = Static<typeof Field>;
/** One condition of a view. */
export type Rule = Static<typeof Rule>;
/** The tables with their fields and views. */
export type Shape = Static<typeof Shape>;
/** A record of a table. */
export type RecordRow = Static<typeof RecordRow>;

/** The tables of this Pi, for owners only. */
export const Architecture = plugin("tenant.architecture").remote("tables", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { mark: Mark, shape: Shape },
	methods: {
		records: method(obj({ after: int({ min: 0 }) }), Records),
		changed: method(obj({ since: int({ min: 0 }), after: int({ min: 0 }) }), Records),
		links: method(obj({ record: Id }), Links),
	},
});
