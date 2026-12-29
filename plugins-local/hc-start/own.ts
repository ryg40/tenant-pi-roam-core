// What an owner's page reads and calls: the terminals of hc in their spaces, the programs that can start, and the
// calls that start, change and close a terminal.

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
	opt,
	Server,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { hcStartPlugin } from "./plugin.ts";

/** hc's address of a terminal (`t7`, `laptop/t7`): never a name, which hc can give to another terminal later. */
const Address = str({ pattern: "^([^/\\s]{1,64}/)?t[1-9a-z][0-9a-z]{0,13}$" });

/** The id of a space or a tab of Herdr, with its machine before it (`laptop/sp1`). */
const PlaceId = str({ pattern: "^[^\\s]{1,200}$" });

/** A name as Herdr keeps it: one line of at most 64 characters. Empty: none. */
const Name = str({ pattern: "^[^\\p{Cc}]{0,64}$" });

/** A tab of a space, with the name that Herdr shows. */
const Tab = obj({ id: str(), name: str() });

/** A tab of a space, with the name that Herdr shows. */
export type Tab = Static<typeof Tab>;

/** A space of Herdr. `machine: null`: this Pi's machine. */
export const Space = obj({
	id: str(),
	name: str(),
	machine: nullable(str()),
	folder: str(),
	tabs: arr(Tab),
});

/** A space of Herdr. */
export type Space = Static<typeof Space>;

/** A live terminal. A text that hc does not give is `""`. */
export const Terminal = obj({
	address: str(),
	/** When it was made: with the address, it names this one terminal for good. */
	created: int(),
	machine: nullable(str()),
	/** `""`: it has no place in Herdr (a helper of another terminal). */
	space: str(),
	tab: str(),
	title: str(),
	/** The name that `rename` changes: of its tab when it is alone there, else of its pane. */
	name: str(),
	/** Whether another pane is in its tab. */
	shares: bool(),
	program: str(),
	folder: str(),
	/** The program's own word (`working`, `blocked`, `idle`, ...). `""`: no report yet, or a shell. */
	state: str(),
	/** The terminal is back at a plain shell prompt, not just waiting for a program to start. */
	plainShell: bool(),
	/** Counts the turns that ended. */
	turn: int(),
	/** Work ended that nobody has looked at. */
	unseen: bool(),
	pinned: bool(),
	/** The addresses of the terminals that end with it, as its helpers do. */
	helpers: arr(str()),
});

/** A live terminal. */
export type Terminal = Static<typeof Terminal>;

/** Whether two lists of helpers have the same ones. */
export function sameNames(a: readonly string[], b: readonly string[]): boolean {
	return a.length === b.length && a.every((name) => b.includes(name));
}

/** A machine that the local core knows. */
export const Machine = obj({ name: str(), connected: bool() });

/** A machine that the local core knows. */
export type Machine = Static<typeof Machine>;

/** Why the local core gave no answer. */
export const LostWhy = oneOf("no-core", "ended", "silent", "protocol");

/** Why the local core gave no answer. */
export type LostWhy = Static<typeof LostWhy>;

/** The terminals and their places. Only `live` has any: after a failed read nothing old is kept. */
export const Board = union([
	obj({ kind: lit("reading") }),
	obj({ kind: lit("lost"), why: LostWhy, since: EpochMs }),
	obj({
		kind: lit("live"),
		/** The name of this Pi's machine. */
		here: str(),
		machines: arr(Machine),
		spaces: arr(Space),
		terminals: arr(Terminal),
	}),
]);

/** The terminals and their places. */
export type Board = Static<typeof Board>;

/** A program that can start, with the choices that it takes. */
export const Program = obj({
	id: str(),
	name: str(),
	models: arr(str()),
	/** Takes a first message and can resume a session. */
	thread: opt(bool()),
	/** The levels of thinking or effort that it takes. */
	levels: arr(str()),
});

/** A program that can start. */
export type Program = Static<typeof Program>;

/** The programs that are installed on a machine; `failed`: hc could not check them there. */
export const Programs = union([
	/** `left`: the names of the programs that are left out, because this edition does not know their `options`. */
	obj({ kind: lit("read"), programs: arr(Program), left: arr(str()) }),
	obj({ kind: lit("failed"), detail: str() }),
]);

/** The programs that are installed on a machine. */
export type Programs = Static<typeof Programs>;

/** Why a call did nothing. `unknown`: hc gave no answer, so it may have happened. */
export const Why = oneOf(
	"unknown",
	"no-core",
	"silent",
	"refused",
	"program",
	"session",
	"option",
	"folder",
	"machine",
	"place",
	"gone",
	"changed",
	"conflict",
	"alone",
	"no-place",
	"not-placed",
	"floating",
	"newer",
);

/** Why a call did nothing. */
export type Why = Static<typeof Why>;

const Refused = obj({ kind: lit("refused"), why: Why, detail: str() });

const STARTED = [obj({ kind: lit("started"), address: str() }), Refused] as const;

/** How a start ended. */
export const Started = union(STARTED);

/** How a start ended. */
export type Started = Static<typeof Started>;

/** How the first terminal opened. `had`: hc has or had one, so none was started. */
export const Opened = union([...STARTED, obj({ kind: lit("had") })]);

/** How the first terminal opened. */
export type Opened = Static<typeof Opened>;

/** How a change of a terminal ended. */
export const Changed = union([obj({ kind: lit("changed") }), Refused]);

/** How a change of a terminal ended. */
export type Changed = Static<typeof Changed>;

/** 32 hexadecimal digits. */
const StartId = str({ pattern: "^[0-9a-f]{32}$" });

/** How the close of a plain shell ended. `asks`: more than a shell at its prompt may run there, so nothing ended. */
export const ShellClosed = union([obj({ kind: lit("changed") }), obj({ kind: lit("asks") }), Refused]);

/** How the close of a plain shell ended. */
export type ShellClosed = Static<typeof ShellClosed>;

/** One start. `id` is made once for each start of the owner: a second call with it starts nothing. */
export const StartOrder = obj({
	id: StartId,
	machine: nullable(str({ max: 64 })),
	/** `null`: a new space. */
	space: nullable(PlaceId),
	/** `null`: a new tab. */
	tab: nullable(PlaceId),
	/** Where the new pane goes in a tab that has panes. */
	split: oneOf("auto", "right", "down"),
	/** The terminal in that tab whose pane is split; `null`: the one that Herdr takes. */
	beside: nullable(Address),
	/** An absolute path, or one from `~`: the home folder on `machine`. */
	folder: str({ max: 4096 }),
	/** `shell`, or the id of a program of the list. */
	program: str({ max: 64 }),
	/** `null`: the program's own default. */
	model: nullable(str({ max: 200 })),
	level: nullable(str({ max: 32 })),
	/** The name of the new tab. */
	name: Name,
	/** A first message for the program. `coordinatorOf`: the project name, or `null` for a plain agent. */
	thread: opt(obj({ message: str(), session: nullable(str()), coordinatorOf: nullable(str()) })),
});

/** One start. */
export type StartOrder = Static<typeof StartOrder>;

/** As for the tab, a new space takes the order's id. The page can keep its choices from the first start. */
export function newSpaceId({ id }: Pick<StartOrder, "id">): string {
	return `sp${id}`;
}

/** The id of a new start. `crypto.randomUUID` is missing on a page without TLS, as a phone in the own network has it. */
export function freshOrderId(): string {
	return [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** What starts in a new space, and where. */
type InNewSpace = Pick<StartOrder, "machine" | "folder" | "program" | "model" | "level">;

/** A new start in a new space. */
export function newSpaceOrder(what: InNewSpace): StartOrder {
	return { id: freshOrderId(), space: null, tab: null, split: "auto", beside: null, name: "", ...what };
}

/**
 * A shell beside a terminal, or in a new `tab` after its own, in its folder. `id` as in `StartOrder`. `created`: the
 * start of that terminal as the page showed it, as in `Shown`.
 */
export const ShellOrder = obj({ id: StartId, beside: Address, created: int(), side: oneOf("right", "down", "tab") });

/** A shell beside a terminal, or in a new tab after its own. */
export type ShellOrder = Static<typeof ShellOrder>;

/** The terminal of a change, as the page showed it: a change is refused when it is no longer this one. */
const Shown = { address: Address, created: int() };

const ShellCloseOrder = obj(Shown);
const RenameOrder = obj({ ...Shown, tab: PlaceId, name: Name });
const RenameTabOrder = obj({ tab: PlaceId, name: Name });
const PinOrder = obj({ ...Shown, pinned: bool() });
const SeenOrder = obj({ ...Shown, turn: int() });
const MoveOrder = obj({ ...Shown, tab: str({ max: 200 }), toSpace: PlaceId, toTab: nullable(PlaceId) });
/**
 * What the question before a close named. `all`: also what runs in the terminal, and a program that was not in the
 * question never ends. `terminal`: only the terminal, whatever runs in it.
 */
const CloseOrder = union([
	obj({
		names: lit("all"),
		...Shown,
		program: str({ max: 4096 }),
		state: str({ max: 200 }),
		turn: int(),
		helpers: arr(Address),
	}),
	obj({ names: lit("terminal"), ...Shown }),
]);

/** The end of a tab: what its question named, one for each terminal in it. */
const CloseTabOrder = obj({ tab: PlaceId, terminals: arr(CloseOrder, { max: 200 }) });

/** The changes of a terminal and of a tab. */
export type ShellCloseOrder = Static<typeof ShellCloseOrder>;
export type RenameOrder = Static<typeof RenameOrder>;
export type PinOrder = Static<typeof PinOrder>;
export type SeenOrder = Static<typeof SeenOrder>;
export type MoveOrder = Static<typeof MoveOrder>;
export type CloseOrder = Static<typeof CloseOrder>;
export type RenameTabOrder = Static<typeof RenameTabOrder>;
export type CloseTabOrder = Static<typeof CloseTabOrder>;

/** What a page can ask for: the programs, the starts and the changes. */
export const CALLS = {
	/** The installed programs of a machine (`null`: this Pi's). */
	programs: method(obj({ machine: nullable(str({ max: 64 })) }), Programs),
	start: method(StartOrder, Started),
	startShell: method(ShellOrder, Started),
	rename: method(RenameOrder, Changed),
	pin: method(PinOrder, Changed),
	markSeen: method(SeenOrder, Changed),
	move: method(MoveOrder, Changed),
	close: method(CloseOrder, Changed),
	/** Ends a terminal without a question, when a plain shell is all that runs in it now. */
	closeShell: method(ShellCloseOrder, ShellClosed),
	renameTab: method(RenameTabOrder, Changed),
	closeTab: method(CloseTabOrder, Changed),
};

/** Calls that another page makes at once, without holding the polled list. */
export const HcStartActions = hcStartPlugin.remote("actions", {
	version: 2,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		programs: CALLS.programs,
		start: CALLS.start,
		startShell: CALLS.startShell,
		/** Opens a shell in the home folder when hc never had a terminal, once for all who ask at the same time. */
		openFirst: method(undefined, Opened),
		closeShell: CALLS.closeShell,
	},
});

/** The terminals of hc, for owners only. They are read while a page holds this. */
export const HcStart = hcStartPlugin.remote("start", {
	version: 2,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { board: Board },
	methods: CALLS,
});
