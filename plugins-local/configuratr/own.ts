// What an owner's page reads of the setup of the agents, and the changes it can ask for. Every text went through
// `veil.ts`: no token, no mail address and no account ID has a place here.

import {
	arr,
	bool,
	EpochMs,
	lit,
	method,
	nullable,
	num,
	obj,
	oneOf,
	opt,
	Server,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { eachHarness, HARNESSES, SERVICES } from "./harnesses.ts";
import { configuratrPlugin } from "./plugin.ts";

/** Why a program gave no answer; each has its words in `messages.ts`. */
export const Why = oneOf(
	"no-servr",
	"no-program",
	"timeout",
	"failed",
	"unreadable",
	"too-large",
	"refused",
	"hidden",
	"unknown-end",
	"no-review",
	"busy",
);

/** Why a program gave no answer. */
export type Why = Static<typeof Why>;

/** A failed read or change: why, and servr's own words or `""`. */
export const Failure = obj({ why: Why, detail: str() });

/** A failed read or change. */
export type Failure = Static<typeof Failure>;

/** One harness. */
export const Harness = oneOf(...HARNESSES);

/** One harness. */
export type Harness = Static<typeof Harness>;

/** A file that a save changes: the settings of a harness, or the table of the role models. */
export const SavedFile = oneOf(...HARNESSES, "herdr");

/** A file that a save changes. */
export type SavedFile = Static<typeof SavedFile>;

/** The state of a file that servr reads. */
export const FileState = oneOf("ok", "missing", "not valid");

/** Facts of one harness column as servr reports them. */
export const HarnessFacts = obj({
	id: Harness,
	short: str(),
	levels: arr(str()),
	lowest: nullable(str()),
});

/** Facts of one harness column. */
export type HarnessFacts = Static<typeof HarnessFacts>;

/** How a setting can change: servr's own kinds. */
export const ControlKind = oneOf("text", "bool", "int", "choice", "list", "levels", "read-only");

/** How a setting can change. */
export type ControlKind = Static<typeof ControlKind>;

/** Control metadata for one settings key. */
export const SettingControl = obj({
	key: str(),
	explain: str(),
	kind: ControlKind,
	choices: opt(arr(str())),
	low: opt(num()),
	high: opt(num()),
});

/** Control metadata for one settings key. */
export type SettingControl = Static<typeof SettingControl>;

/** One key of a settings file with its veiled value encoded as JSON so it satisfies Chord's `JsonValue` contract. */
export const SettingsKey = obj({
	key: str(),
	valueJson: str(),
	explain: str(),
});

/** One key of a settings file. */
export type SettingsKey = Static<typeof SettingsKey>;

/** The settings file of a harness. */
export const SettingsFile = obj({
	harness: Harness,
	label: str(),
	path: str(),
	state: FileState,
	keys: arr(SettingsKey),
	compactModels: opt(num()),
	controls: arr(SettingControl),
});

/** The settings file of a harness. */
export type SettingsFile = Static<typeof SettingsFile>;

/** One skill of the kit; `path` is its folder there. `null` in `links` means unreadable (not known). */
export const Skill = obj({
	name: str(),
	description: str(),
	path: str(),
	explain: str(),
	links: obj(eachHarness(() => nullable(bool()))),
	locks: obj(eachHarness(() => nullable(str()))),
	hints: obj(eachHarness(() => nullable(str()))),
});

/** One skill of the kit. */
export type Skill = Static<typeof Skill>;

/** One row of servr's models table (defaults, role cells and reviewer slots). */
export const ModelRow = obj({
	source: str(),
	role: str(),
	harness: nullable(str()),
	model: nullable(str()),
	thinking: nullable(str()),
	explain: str(),
});

/** One row of servr's models table. */
export type ModelRow = Static<typeof ModelRow>;

/** One entry of the Herdr role models file. */
export const HerdrEntry = obj({
	entry: str(),
	harness: nullable(str()),
	model: nullable(str()),
	thinking: nullable(str()),
});

/** One entry of the Herdr role models file. */
export type HerdrEntry = Static<typeof HerdrEntry>;

/** The Herdr role models file. */
export const ModelsFile = obj({
	path: str(),
	state: FileState,
	current: arr(HerdrEntry),
});

/** The Herdr role models file. */
export type ModelsFile = Static<typeof ModelsFile>;

/** The allowed levels, roles, harnesses and reviewer slots. */
export const Choices = obj({
	levels: arr(str()),
	herdrRoles: arr(str()),
	herdrHarnesses: arr(Harness),
	herdrSlots: arr(str()),
});

/** The allowed levels, roles, harnesses and reviewer slots. */
export type Choices = Static<typeof Choices>;

/** The index entry of one explanation. */
export const ExplanationName = obj({ id: str(), name: str(), title: str() });

/** The index entry of one explanation. */
export type ExplanationName = Static<typeof ExplanationName>;

/** Full text of one explanation, loaded on demand. */
export const Explanation = obj({
	id: str(),
	name: str(),
	title: str(),
	description: str(),
	when_on: str(),
	when_off: str(),
	needs: str(),
	docs: str(),
	guide: str(),
});

/** Full text of one explanation. */
export type Explanation = Static<typeof Explanation>;

/** One account by its slot, never by its name or address. */
export const Account = obj({
	label: str(),
	/** Whether a new session takes it. */
	active: bool(),
	login: oneOf("valid", "expired", "none", "unknown"),
	plan: nullable(str()),
});

/** One account by its slot. */
export type Account = Static<typeof Account>;

/** The accounts of one service, or why its program gave none. */
export const Accounts = obj({
	service: oneOf(...SERVICES),
	accounts: arr(Account),
	failure: nullable(Failure),
});

/** The accounts of one service. */
export type Accounts = Static<typeof Accounts>;

/** One hook: when it runs and the name of its program file, never its command line. */
export const Hook = obj({
	harness: Harness,
	group: str(),
	event: str(),
	matcher: nullable(str()),
	program: nullable(str()),
	on: bool(),
});

/** One hook. */
export type Hook = Static<typeof Hook>;

/** A file that is there and can't be read, so what comes from it is not known: neither off nor empty. */
export const Unread = obj({ harness: Harness, part: oneOf("settings", "hooks"), path: str() });

/** A file that is there and can't be read. */
export type Unread = Static<typeof Unread>;

/** The setup of the agents at one moment. */
export const Setup = obj({
	host: str(),
	/** servr's remark on its own configuration, or `""`. */
	note: str(),
	catalog: FileState,
	harnesses: arr(HarnessFacts),
	settings: arr(SettingsFile),
	skills: arr(Skill),
	/** Whether the server obtained a skills version token (the token itself stays on the server). */
	skillsEditable: bool(),
	/** What servr says of the skills that stay off after an install. */
	skillsOff: nullable(str()),
	models: arr(ModelRow),
	modelsFile: ModelsFile,
	choices: Choices,
	explanations: arr(ExplanationName),
	hooks: arr(Hook),
	/** The files behind what is not known in `skills`, `settings` and `hooks`. */
	unread: arr(Unread),
});

/** The setup of the agents at one moment. */
export type Setup = Static<typeof Setup>;

/** One module of the kit with its state now. */
export const ModuleItem = obj({
	name: str(),
	title: str(),
	state: str(),
	kind: str(),
	installed: nullable(str()),
	pinned: nullable(str()),
	explain: str(),
});

/** One module group of the kit catalog. */
export const ModuleGroup = obj({
	id: nullable(str()),
	title: nullable(str()),
	items: arr(ModuleItem),
});

/** One module group of the kit catalog. */
export type ModuleGroup = Static<typeof ModuleGroup>;

/** The modules of the kit by group; `error`: why their states aren't known. */
export const Modules = obj({
	catalog: FileState,
	groups: arr(ModuleGroup),
	error: nullable(str()),
});

/** The modules of the kit by group. */
export type Modules = Static<typeof Modules>;

/** The names that the programs of one harness and the model table of the kit give now: the choices of its model fields. */
export const KnownList = obj({
	harness: Harness,
	/** The short names that the harness itself takes. */
	short: arr(str()),
	/** The names that a Herdr role takes for this harness. */
	herdr: arr(str()),
	/** `provider`: `""` for a harness that names none. */
	groups: arr(obj({ provider: str(), models: arr(str()) })),
});

/** The names that the programs of one harness and the model table of the kit give now. */
export type KnownList = Static<typeof KnownList>;

const AccountList = arr(Accounts);

const readOf = <const S extends typeof Setup | typeof Modules | typeof AccountList>(value: S) =>
	union([
		obj({ kind: lit("reading") }),
		obj({ kind: lit("failed"), failure: Failure }),
		// `failure`: the last read failed, and `value` is that of the last good `readAt`.
		obj({ kind: lit("read"), value, failure: nullable(Failure) }),
	]);

/** The setup as its reads leave it. */
export const SetupRead = readOf(Setup);

/** The accounts of each service as their reads leave them, decoupled from `SetupRead`. */
export const AccountsRead = readOf(AccountList);

/** The modules as their reads leave them. */
export const ModulesRead = readOf(Modules);

/** What `refresh` settled on: the time of the last good read and any failure of that read. */
export const RefreshResult = obj({ readAt: nullable(EpochMs), failure: nullable(Failure) });

/** What `refresh` settled on. */
export type RefreshResult = Static<typeof RefreshResult>;

/** A model for a role; `null` as `thinking`: none is set. */
const Chosen = { model: str(), thinking: nullable(str()) };

/** Value of a setting change, preserving JSON types so servr validates them directly. */
export const SettingValue = nullable(union([str(), bool(), num(), arr(str())]));

/** Value of a setting change. */
export type SettingValue = Static<typeof SettingValue>;

/** One change. */
export const Change = union([
	obj({ kind: lit("skill"), path: str(), harness: Harness, on: bool() }),
	obj({ kind: lit("setting"), harness: Harness, key: str(), entry: nullable(str()), value: SettingValue }),
	obj({ kind: lit("role"), role: str(), harness: Harness, value: nullable(obj(Chosen)) }),
	obj({ kind: lit("slot"), slot: str(), value: nullable(obj({ harness: Harness, ...Chosen })) }),
	/** Puts back what `copy` of the file holds, where a save can change it. */
	obj({ kind: lit("back"), file: SavedFile, copy: str() }),
]);

/** One change. */
export type Change = Static<typeof Change>;

/** One line of a review or save diff. */
export const DiffLine = obj({ sign: oneOf("-", "+"), text: str() });

/** One line of a review or save diff. */
export type DiffLine = Static<typeof DiffLine>;

/** A change as servr would make it now. `ticket` saves exactly this one, once. */
export const Review = obj({
	ticket: str(),
	path: str(),
	/** `false`: this is what the file holds now. */
	changed: bool(),
	lines: arr(DiffLine),
	/** Whether a copy differs also where no save changes a file: that stays as it is now. */
	rest: bool(),
});

/** A change as servr would make it now. */
export type Review = Static<typeof Review>;

/** A saved change. `backup`: servr's copy of the file before it; `error`/`notDone`/`failed`: what did not succeed. */
export const Saved = obj({
	path: str(),
	changed: bool(),
	diff: arr(DiffLine),
	backup: nullable(str()),
	notDone: arr(str()),
	failed: arr(str()),
	error: nullable(str()),
	/** The post-save read's settled good-read time and failure. */
	read: RefreshResult,
});

/** A saved change. */
export type Saved = Static<typeof Saved>;

/** The copy of a file from before a save. `changed`: what changed until the next copy; `null`: not known. */
export const Copy = obj({ copy: str(), at: EpochMs, readable: bool(), changed: nullable(arr(str())) });

/** The copy of a file from before a save. */
export type Copy = Static<typeof Copy>;

/** The setup of the agents of this machine, for owners only. It is read while a page holds this. */
export const AgentSetup = configuratrPlugin.remote("setup", {
	version: 2,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { read: SetupRead, readAt: nullable(EpochMs), accounts: AccountsRead },
	methods: {
		/** Reads again; returns the settled good-read time and any read failure. */
		refresh: method(undefined, RefreshResult),
		/** Full explanation of one module, setting, skill or tool; `null` when unknown. */
		explanation: method(obj({ id: str() }), nullable(Explanation)),
		/** What a change would write. Nothing changes. */
		review: method(Change, Review),
		/** The last copies of a file, the newest first. */
		copies: method(obj({ file: SavedFile }), arr(Copy)),
		/** Makes the reviewed change; refused when its file changed since the review, or when the ticket was used. */
		save: method(obj({ ticket: str() }), Saved),
	},
});

/**
 * The modules of the kit and the known values of the model fields, for owners only. Both reads run programs, so they run
 * only while a page shows them. `known` leaves out a harness whose list can't be read,
 * and is `null` until the lists were read once.
 */
export const KitModules = configuratrPlugin.remote("modules", {
	version: 3,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { read: ModulesRead, readAt: nullable(EpochMs), known: nullable(arr(KnownList)) },
	methods: { refresh: method() },
});

/** The public address of servr's own server, for owners only; `null`: servr has none. */
export const ServrAddress = configuratrPlugin.remote("servr-address", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { origin: nullable(str()) },
});

/** Whether the plugin has something to show here, for owners only: without it, its page has no entry. */
export const PageEntry = configuratrPlugin.remote("page-entry", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { shows: bool() },
});
