// What an owner's page reads and calls: the spaces of the machines, their models and accounts, the role set of each space,
// the favorites, the preview of the helper, and the calls that start and that change an account.

import {
	arr,
	bool,
	EpochMs,
	int,
	lit,
	method,
	nullable,
	obj,
	oneOf,
	Server,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { LABEL_HARNESS } from "./harnesses.ts";
import { machineOf } from "./machines.ts";
import { OFF_TABLE } from "./off-table.ts";
import { hcRolesPlugin } from "./plugin.ts";

/** The name of a machine in hc; `""`: this one. */
export const Machine = str({ pattern: "^[^\\s\\p{Cc}/]{0,64}$" });

/** The id of a space of Herdr, with the machine's name before it when that is not this one (`machines.ts`). */
export const SpaceId = str({ pattern: "^(?:[^\\s\\p{Cc}/]{1,64}/)?[^\\s\\p{Cc}/]{1,200}$" });

/** A model as the helper names it: a row of the model table, or a model that is in no table. */
export const Label = str({
	pattern: `^(?:table/${LABEL_HARNESS}/|${OFF_TABLE.prefix})[A-Za-z0-9._-]{1,64}$`,
});

/** The thinking levels that the helper knows, from the lowest. */
export const LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh", "max"] as const;

/** A thinking level. */
export const Level = oneOf(...LEVELS);

/** A thinking level. */
export type Level = Static<typeof Level>;

/** What one role uses. `level: null`: the helper or the harness decides. */
export const Choice = obj({ model: Label, level: nullable(Level) });

/** What one role uses. */
export type Choice = Static<typeof Choice>;

/** The most reviewers that a set has (`REVIEWER_SLOTS` of the helper). */
export const MAX_REVIEWERS = 4;

/** The set of a space. `null`: "Any". The first reviewer is the main one. */
export const RoleSet = obj({
	coordinator: nullable(Choice),
	researcher: nullable(Choice),
	worker: nullable(Choice),
	reviewers: arr(Choice, { max: MAX_REVIEWERS }),
});

/** The set of a space. */
export type RoleSet = Static<typeof RoleSet>;

/** A kept set. `revision` counts its changes: a change or a start names the one that the page showed. */
export const KeptSet = obj({ space: SpaceId, revision: int(), roles: RoleSet });

/** A kept set. */
export type KeptSet = Static<typeof KeptSet>;

/** A kept set as this edition can use it. `lost`: the roles whose kept model is of a harness that it does not have. */
export const ShownSet = obj({ space: SpaceId, revision: int(), roles: RoleSet, lost: arr(str()) });

/** A kept set as this edition can use it. */
export type ShownSet = Static<typeof ShownSet>;

/** A set that an owner keeps for any space. */
export const Favorite = obj({ id: str(), at: EpochMs, roles: RoleSet });

/** A set that an owner keeps for any space. */
export type Favorite = Static<typeof Favorite>;

/** A space. A text that hc does not give is `""`. */
export const Space = obj({
	/** With the machine before it, as in `SpaceId`. */
	id: str(),
	name: str(),
	folder: str(),
	/** The terminal that has the coordinator label and runs an agent. */
	coordinator: nullable(obj({ address: str(), name: str() })),
});

/** A space. */
export type Space = Static<typeof Space>;

/** Why the local core gave no answer. */
export const LostWhy = oneOf("no-core", "ended", "silent", "protocol");

/** Why the local core gave no answer. */
export type LostWhy = Static<typeof LostWhy>;

/**
 * Another machine that hc knows. `away`: not connected, so its spaces are not known. `partial`: it did not give its
 * layout, so only its spaces with a terminal are known.
 */
export const Remote = obj({ name: str(), state: oneOf("connected", "partial", "away") });

/** Another machine that hc knows. */
export type Remote = Static<typeof Remote>;

/** The spaces of all machines. Only `live` has any: after a failed read nothing old is kept. */
export const Board = union([
	obj({ kind: lit("reading") }),
	obj({ kind: lit("lost"), why: LostWhy, since: EpochMs }),
	obj({ kind: lit("live"), spaces: arr(Space), machines: arr(Remote) }),
]);

/** The spaces. */
export type Board = Static<typeof Board>;

/** The tokens of the coordinators of a machine, as the helper counts them; one that it does not know is left out. */
export const Tokens = union([
	obj({ kind: lit("reading") }),
	obj({ kind: lit("failed"), detail: str() }),
	obj({ kind: lit("read"), at: EpochMs, counts: arr(obj({ space: str(), coordinator: str(), tokens: int() })) }),
]);

/** The tokens of the coordinators of a machine. */
export type Tokens = Static<typeof Tokens>;

/** A model that a role can use. */
export const Model = obj({
	label: Label,
	name: str(),
	harness: str(),
	family: str(),
	/** The active account of its family; `""`: it has no choice of accounts. */
	account: str(),
	levels: arr(Level),
	/** It does not start without a level. */
	needsLevel: bool(),
	/** The helper's words about its account, or `""`. */
	problem: str(),
});

/** A model that a role can use. */
export type Model = Static<typeof Model>;

/** The accounts of a family that has more than one. New agents of the family use the active one. */
export const Account = obj({ family: str(), active: str(), accounts: arr(str()) });

/** The accounts of a family. */
export type Account = Static<typeof Account>;

/** The models of a machine. `note`: what the helper could not list, or `""`. */
export const Models = union([
	obj({ kind: lit("reading") }),
	obj({ kind: lit("failed"), detail: str() }),
	obj({ kind: lit("read"), models: arr(Model), accounts: arr(Account), note: str() }),
]);

/** The models of a machine. */
export type Models = Static<typeof Models>;

/** What the helper of one machine says. */
export const Told = obj({ machine: str(), tokens: Tokens, models: Models });

/** What the helper of one machine says. */
export type Told = Static<typeof Told>;

/** An agent with what it uses, and the terminal that a start would write to. */
export const Launch = obj({
	role: str(),
	terminal: str(),
	folder: str(),
	harness: str(),
	model: str(),
	/** `""`: the helper names none. */
	level: str(),
	account: str(),
	/** It starts without permission questions. */
	unasked: bool(),
});

/** An agent with what it uses. */
export type Launch = Static<typeof Launch>;

/** The name of a preview. */
export const PreviewId = str({ pattern: "^[0-9a-f-]{36}$" });

/** The name of a question for another account. */
export const QuestionId = PreviewId;

/** What a start would do now. `id` is good for one start. */
export const Preview = obj({
	id: str(),
	space: str(),
	name: str(),
	folder: str(),
	revision: int(),
	at: EpochMs,
	/** The helper's own line. */
	text: str(),
	/** Why the helper would refuse a start, or `""`. */
	refusal: str(),
	/** The agents that it would start, each in an empty terminal of its role's tab. */
	launches: arr(Launch),
	/** The new coordinator that a staged handoff command names; its terminal is that of the old one. */
	handoff: nullable(Launch),
	/** The roles whose models a message to the live coordinator names; the terminal is that of the coordinator. */
	notice: arr(Launch),
	/** For the clipboard; `null`: the helper gave none that can be used. */
	handoffCommand: nullable(str()),
	roleModelsText: nullable(str()),
});

/** What a start would do now. */
export type Preview = Static<typeof Preview>;

/** The answer to a request for a preview. `changed`: the set is no longer the one that was named. */
export const Previewed = union([
	obj({ kind: lit("ready"), preview: Preview }),
	obj({ kind: lit("changed") }),
	obj({ kind: lit("failed"), detail: str() }),
]);

/** The answer to a request for a preview. */
export type Previewed = Static<typeof Previewed>;

/** What a start with the kept set would do, as far as it is known. */
export const Next = union([
	obj({ kind: lit("reading") }),
	obj({ kind: lit("ready"), preview: Preview }),
	obj({ kind: lit("failed"), detail: str() }),
]);

/** What a start with the kept set would do. */
export type Next = Static<typeof Next>;

const STARTED = { role: str(), terminal: str(), problem: str() };

const RUN = {
	space: str(),
	/** The preview that it came from. */
	preview: str(),
	at: EpochMs,
	/** `unknown`: the helper's answer is lost, so the start may have happened. */
	state: oneOf("running", "done", "failed", "unknown"),
	/** The helper's words about a failure, or `""`. */
	detail: str(),
	/** `problem`: why the agent did not get its first message, or `""`. */
	started: arr(obj(STARTED)),
	/** What the preview showed and a start that is `done` left out, or any start did in another terminal. */
	missed: arr(obj({ what: oneOf("launch", "handoff", "notice"), role: str(), terminal: str() })),
	/** The terminal with a handoff command in its input, or `""`. */
	staged: str(),
	/** The line with the role models to the coordinator, which the helper sends in the background. */
	notice: nullable(obj({ terminal: str(), state: oneOf("sending", "sent", "failed", "unknown"), detail: str() })),
};

/** The last start of a space, as the first version of the store kept it. */
export const RunV1 = obj(RUN);

/** The last start of a space. `unasked`: the helper said that the agent runs without permission questions. */
export const Run = obj({ ...RUN, started: arr(obj({ ...STARTED, unasked: bool() })) });

/** The last start of a space. */
export type Run = Static<typeof Run>;

/** How long a run of the helper may take. The helper ends one itself after 10 minutes. */
export const RUN_MS = 620_000;

/**
 * Until when the helper of a start with an unknown end can still run on `machine`: it has a process group of its own, or
 * runs on another machine. `undefined`: there is none. Until then no other start may begin there.
 */
export function openUntil(runs: readonly Run[], machine: string, now: number): EpochMs | undefined {
	const ends = runs
		.filter(({ space, state }) => state === "unknown" && machineOf(space) === machine)
		.map(({ at }) => at + RUN_MS);
	const last = Math.max(0, ...ends);
	return last > now ? (last as EpochMs) : undefined;
}

/** Why nothing was started. */
export const RefusedWhy = oneOf("used", "set", "space", "busy", "open", "refusal", "failed");

/** Why nothing was started. */
export type RefusedWhy = Static<typeof RefusedWhy>;

/** The answer to a start: it runs (`Run` says how it ends), or nothing happened. */
export const Started = union([
	obj({ kind: lit("running") }),
	obj({ kind: lit("refused"), why: RefusedWhy, detail: str() }),
]);

/** The answer to a start. */
export type Started = Static<typeof Started>;

/** Another active account for the family `family` of a machine. `from` is the one that the page showed. */
export const AccountChange = obj({
	machine: Machine,
	family: str({ pattern: "^[A-Za-z0-9._][A-Za-z0-9._-]{0,63}$" }),
	from: str({ pattern: "^[A-Za-z0-9._][A-Za-z0-9._-]{0,63}$" }),
	to: str({ pattern: "^[A-Za-z0-9._][A-Za-z0-9._-]{0,63}$" }),
});

/** Another active account. */
export type AccountChange = Static<typeof AccountChange>;

/** The answer to a change of an account. `unknown`: the helper's answer is lost, so the account may have changed. */
export const AccountChanged = union([
	obj({ kind: lit("done") }),
	obj({ kind: lit("unknown") }),
	obj({ kind: lit("refused"), why: oneOf("used", "account", "busy", "failed"), detail: str() }),
]);

/** The answer to a change of an account. */
export type AccountChanged = Static<typeof AccountChanged>;

/** Whether a set was kept. `changed`: somebody changed it after the page showed it. */
export const Saved = oneOf("saved", "changed");

/** The role models, for owners only. The spaces, tokens and models are read while a page holds this. */
export const HcRoles = hcRolesPlugin.remote("roles", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { board: Board, told: arr(Told), sets: arr(ShownSet), runs: arr(Run), favorites: arr(Favorite) },
	methods: {
		/** Keeps a set over the one with `revision`. */
		save: method(KeptSet, Saved),
		/** Starts what a preview showed, once. */
		start: method(obj({ preview: PreviewId }), Started),
		/** Keeps a set as a favorite, or takes it away. `full`: there are too many. */
		favorite: method(obj({ roles: RoleSet, on: bool() }), oneOf("done", "full")),
		/** The name of the question for another active account. */
		askAccount: method(AccountChange, QuestionId),
		/** Makes the change of a question, once. */
		changeAccount: method(obj({ question: QuestionId }), AccountChanged),
		/** Reads the spaces, the tokens and the models again. */
		refresh: method(),
	},
});

/** What a start in a space would do, for owners only: one preview for all pages, and none while no page shows it. */
export const HcNext = hcRolesPlugin.remote(
	"next",
	{
		version: 1,
		params: { space: SpaceId },
		hostAddress: () => Server(),
		admission: obj({}),
		state: { next: Next },
		methods: {
			/** Asks the helper now, with the set that is kept now. The answer is the new state for every page. */
			again: method(undefined, Next),
		},
	},
	{ linger: false },
);
