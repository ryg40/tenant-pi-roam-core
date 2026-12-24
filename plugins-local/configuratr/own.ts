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

/** One skill for one harness. `on`: `null` when not known; `lock`: why it can't change; `hint`: what a change must mind. */
export const Cell = obj({ on: nullable(bool()), lock: nullable(str()), hint: nullable(str()) });

/** One skill for one harness. */
export type Cell = Static<typeof Cell>;

/** One skill of the kit; `path` is its folder there. */
export const Skill = obj({
	path: str(),
	name: str(),
	description: str(),
	cells: obj(eachHarness(() => Cell)),
});

/** One skill of the kit. */
export type Skill = Static<typeof Skill>;

/** A plugin, a package or an extension that a harness loads. `parts`: the files it is limited to; `null`: all. */
export const Extension = obj({ harness: Harness, name: str(), on: bool(), parts: nullable(arr(str())) });

/** A plugin, a package or an extension that a harness loads. */
export type Extension = Static<typeof Extension>;

/** How a setting can change: servr's own kinds. `levels`: one entry of a list of models and thinking levels. */
export const Control = union([
	obj({ kind: lit("read-only") }),
	obj({ kind: lit("hidden") }),
	obj({ kind: lit("text") }),
	obj({ kind: lit("list") }),
	obj({ kind: lit("levels") }),
	obj({ kind: lit("int"), low: num(), high: num() }),
	obj({ kind: lit("choice"), choices: arr(str()) }),
]);

/** How a setting can change. */
export type Control = Static<typeof Control>;

/** One key of a settings file: its value as lines, `null` when it isn't set. */
export const Setting = obj({ key: str(), lines: nullable(arr(str())), control: Control });

/** One key of a settings file. */
export type Setting = Static<typeof Setting>;

/** The state of a file that servr reads. */
export const FileState = oneOf("ok", "missing", "not valid");

/** The settings file of a harness. */
export const SettingsFile = obj({ harness: Harness, path: str(), state: FileState, settings: arr(Setting) });

/** The settings file of a harness. */
export type SettingsFile = Static<typeof SettingsFile>;

/** A model and its thinking level, as a table names them. */
const NAMED = { model: nullable(str()), thinking: nullable(str()) };

/** The table of the role models. */
export const Roles = obj({
	path: str(),
	state: FileState,
	/** The roles and slots that can change. */
	roles: arr(str()),
	slots: arr(str()),
	cells: arr(obj({ role: str(), harness: str(), ...NAMED })),
	filled: arr(obj({ slot: str(), harness: nullable(str()), ...NAMED })),
	/** What each harness starts with; not known for a harness whose settings are `Unread`. */
	defaults: arr(obj({ harness: Harness, ...NAMED })),
});

/** The table of the role models. */
export type Roles = Static<typeof Roles>;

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
	/** servr's remark on its own configuration, or `""`. */
	note: str(),
	skills: arr(Skill),
	/** What servr says of the skills that stay off after an install. */
	skillsOff: nullable(str()),
	extensions: arr(Extension),
	files: arr(SettingsFile),
	levels: arr(str()),
	roles: Roles,
	accounts: arr(Accounts),
	hooks: arr(Hook),
	/** The files behind what is not known in `skills` (Pi), `extensions`, `roles.defaults` and `hooks`. */
	unread: arr(Unread),
});

/** The setup of the agents at one moment. */
export type Setup = Static<typeof Setup>;

/** One module of the kit with its state now. */
export const Module = obj({
	name: str(),
	title: str(),
	state: str(),
	installed: nullable(str()),
	pinned: nullable(str()),
});

/** The modules of the kit by group; `error`: why their states aren't known. */
export const Modules = obj({
	groups: arr(obj({ title: str(), modules: arr(Module) })),
	error: nullable(str()),
});

/** The modules of the kit by group. */
export type Modules = Static<typeof Modules>;

const readOf = <const S extends typeof Setup | typeof Modules>(value: S) =>
	union([
		obj({ kind: lit("reading") }),
		obj({ kind: lit("failed"), failure: Failure }),
		// `failure`: the last read failed, and `value` is that of `at`.
		obj({ kind: lit("read"), value, at: EpochMs, failure: nullable(Failure) }),
	]);

/** The setup as its reads leave it. */
export const SetupRead = readOf(Setup);

/** The modules as their reads leave them. */
export const ModulesRead = readOf(Modules);

/** A model for a role; `null` as `thinking`: none is set. */
const Chosen = { model: str(), thinking: nullable(str()) };

/** One change. `value` of a setting is its text, one item on each line for a list; servr checks each. */
export const Change = union([
	obj({ kind: lit("skill"), path: str(), harness: Harness, on: bool() }),
	obj({ kind: lit("setting"), harness: Harness, key: str(), entry: nullable(str()), value: nullable(str()) }),
	obj({ kind: lit("role"), role: str(), harness: Harness, value: nullable(obj(Chosen)) }),
	obj({ kind: lit("slot"), slot: str(), value: nullable(obj({ harness: Harness, ...Chosen })) }),
	/** Puts back what `copy` of the file holds, where a save can change it. */
	obj({ kind: lit("back"), file: SavedFile, copy: str() }),
]);

/** One change. */
export type Change = Static<typeof Change>;

/** A change as servr would make it now. `ticket` saves exactly this one, once. */
export const Review = obj({
	ticket: str(),
	path: str(),
	/** `false`: this is what the file holds now. */
	changed: bool(),
	lines: arr(obj({ sign: oneOf("-", "+"), text: str() })),
	/** Whether a copy differs also where no save changes a file: that stays as it is now. */
	rest: bool(),
});

/** A change as servr would make it now. */
export type Review = Static<typeof Review>;

/** A saved change. `backup`: servr's copy of the file before it; `problem`: what servr could not do of it. */
export const Saved = obj({ path: str(), backup: nullable(str()), problem: nullable(str()) });

/** A saved change. */
export type Saved = Static<typeof Saved>;

/** The copy of a file from before a save. `changed`: what changed until the next copy; `null`: not known. */
export const Copy = obj({ copy: str(), at: EpochMs, readable: bool(), changed: nullable(arr(str())) });

/** The copy of a file from before a save. */
export type Copy = Static<typeof Copy>;

/** The setup of the agents of this machine, for owners only. It is read while a page holds this. */
export const AgentSetup = configuratrPlugin.remote("setup", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { read: SetupRead },
	methods: {
		/** Reads again; the answer comes when `read` has it. */
		refresh: method(),
		/** What a change would write. Nothing changes. */
		review: method(Change, Review),
		/** The last copies of a file, the newest first. */
		copies: method(obj({ file: SavedFile }), arr(Copy)),
		/** Makes the reviewed change; refused when its file changed since the review, or when the ticket was used. */
		save: method(obj({ ticket: str() }), Saved),
	},
});

/** The modules of the kit, for owners only. Their read takes some seconds, so it runs only while a page shows them. */
export const KitModules = configuratrPlugin.remote("modules", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { read: ModulesRead },
	methods: { refresh: method() },
});
