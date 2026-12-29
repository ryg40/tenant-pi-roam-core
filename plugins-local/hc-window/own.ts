// What an owner's page reads: the spaces of Herdr with their tabs and splits, and the state of each terminal, or why
// there is no current view of them.

import {
	arr,
	bool,
	EpochMs,
	int,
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
import { hcWindowPlugin } from "./plugin.ts";

/** The states of an agent, the most urgent first. `done` is work that ended and that nobody has looked at yet. */
export const GROUPS = ["needs-you", "done", "working", "idle"] as const;

/** One state of an agent. */
export type Group = (typeof GROUPS)[number];

/** One live terminal. A text that hc does not give is `""`; `since` is when its status last changed, if known. */
export const Terminal = obj({
	/** hc's address, unique over all machines (`t7`, `laptop/t7`). */
	address: str(),
	/** Its name in hc. */
	name: str(),
	/** The state of its agent; `null` for a plain shell. */
	group: nullable(oneOf(...GROUPS)),
	/** The window groups errors with requests for help. Coding shows a failure separately. */
	failed: bool(),
	pinned: bool(),
	title: str(),
	program: str(),
	/** What the agent is for (`coordinator`, `worker`, ...), as the herdr skill labels it. */
	role: str(),
	folder: str(),
	/** The address of the terminal that started it. */
	parent: str(),
	/** When it started, in milliseconds; 0 when hc does not say. */
	created: num(),
	since: nullable(EpochMs),
	/** Counts the turns that ended. */
	turn: int(),
	resume: opt(obj({ program: str(), session: str() })),
	before: opt(obj({ address: str(), terminal: str(), name: str() })),
});

/** One live terminal. */
export type Terminal = Static<typeof Terminal>;

/**
 * One node of a tab's arrangement. `within` is the place of its parent in the list, which is always before it (`null`:
 * the root, the first one). `share` is its part of the parent's size against its neighbours. `address` is a pane's
 * terminal, else `""`. A `stack` shows one of its children at a time.
 */
export const Node = obj({
	within: nullable(int({ min: 0 })),
	kind: oneOf("row", "column", "stack", "pane"),
	share: num(),
	address: str(),
	/** A pane whose view was closed: it keeps its place, and its terminal runs on. */
	closed: bool(),
	/** The child that its stack shows. */
	front: bool(),
});

/** One node of a tab's arrangement. */
export type Node = Static<typeof Node>;

/** A tab: at least one pane. */
export const Tab = obj({ id: str(), name: str(), nodes: arr(Node) });

/** A tab: at least one pane. */
export type Tab = Static<typeof Tab>;

/** A space: at least one tab. `loose` holds the terminals that are in no space, each in a tab of its own. */
export const Space = obj({ id: str(), kind: oneOf("space", "loose"), name: str(), machine: str(), tabs: arr(Tab) });

/** A space: at least one tab. */
export type Space = Static<typeof Space>;

/** A machine that the local core knows. Only a `connected` one has terminals here. */
export const Machine = obj({
	name: str(),
	state: oneOf("connected", "connecting", "needs-login", "unreachable"),
});

/** A machine that the local core knows. */
export type Machine = Static<typeof Machine>;

/** Why the link to the local core is down. */
export const LostWhy = oneOf("no-core", "ended", "silent", "protocol");

/** Why the link to the local core is down. */
export type LostWhy = Static<typeof LostWhy>;

/** A coordinator whose terminal ended and that hc still lists. A text that hc does not give is `""`. */
export const Ended = obj({
	address: str(),
	name: str(),
	/** The id of the space that it was in. The space can be gone too. */
	space: str(),
	program: str(),
	role: str(),
	parent: str(),
	created: num(),
	folder: str(),
	project: str(),
	resume: opt(obj({ program: str(), session: str() })),
});

/** A coordinator whose terminal ended. */
export type Ended = Static<typeof Ended>;

/** Every live terminal, each in exactly one tab of one space, and the last coordinators that ended. */
export const Live = obj({
	kind: lit("live"),
	machines: arr(Machine),
	spaces: arr(Space),
	terminals: arr(Terminal),
	ended: arr(Ended),
});

/** Every live terminal, each in exactly one tab of one space. */
export type Live = Static<typeof Live>;

/** The spaces and terminals. Only `live` has them: a page that keeps older ones says so. */
export const Overview = union([
	obj({ kind: lit("connecting") }),
	obj({ kind: lit("lost"), why: LostWhy, since: EpochMs }),
	Live,
]);

/** The spaces and terminals. */
export type Overview = Static<typeof Overview>;

/**
 * One change of the person in the arrangement of a tab, by the addresses of its terminals: it fits the newest layout of
 * hc, also when another screen changed something else since. A view behind another one of its stack stands for the whole
 * stack in `beside`, `onto`, `first` and `second`.
 */
export const Change = union([
	/** The view `view` goes to a side of the view `beside`. */
	obj({
		kind: lit("split"),
		view: str(),
		beside: str(),
		side: oneOf("left", "right", "top", "bottom"),
	}),
	/** The views `view` and `other` change their places; the sizes stay with the places. No other view of a stack moves. */
	obj({ kind: lit("swap"), view: str(), other: str() }),
	/** `view` goes into the stack of `onto`, in front of the view `before` (`null`: last). */
	obj({ kind: lit("stack"), view: str(), onto: str(), before: nullable(str()) }),
	/** The boundary between two neighbours: `share` is the part of `first` in the room of both, as the page shows it. */
	obj({
		kind: lit("resize"),
		direction: oneOf("row", "column"),
		first: str(),
		second: str(),
		share: num({ min: 0, max: 1 }),
	}),
	/** The views go from every screen; their terminals run on and keep their place. */
	obj({ kind: lit("close"), views: arr(str()) }),
	obj({ kind: lit("open"), views: arr(str()) }),
]);

/** One change of the person in the arrangement of a tab. */
export type Change = Static<typeof Change>;

/** A change of the shared layout: in the arrangement of a tab, or in the order of a machine's spaces. */
export const Order = union([
	/** A change in the arrangement of the tab `tab`. */
	obj({ kind: lit("tab"), tab: str(), change: Change }),
	/** The space `space` goes before `before` (`null`: at the end), on `machine` (`null`: this computer). */
	obj({ kind: lit("space"), machine: nullable(str()), space: str(), before: nullable(str()) }),
]);

/** A change of the shared layout. */
export type Order = Static<typeof Order>;

/**
 * Why a change was not made. `lost`: no link to hc. `unknown`: hc gave no answer, so it may have been made. `gone`: a
 * view is no longer in the tab. `conflict`: others wrote the layout each time. `refused`: hc said no, or the
 * plugin does not write this layout (a form that it does not know, a temporary machine).
 */
export const Why = oneOf("lost", "unknown", "gone", "conflict", "refused");

/** Why a change was not made. */
export type Why = Static<typeof Why>;

/** How a change ended. After it, the page has the layout as hc has it. */
export const Arranged = union([obj({ kind: lit("arranged") }), obj({ kind: lit("refused"), why: Why, detail: str() })]);

/** How a change ended. */
export type Arranged = Static<typeof Arranged>;

/** The spaces of Herdr and the terminals of hc, for owners only. */
export const HcWindow = hcWindowPlugin.remote("window", {
	version: 3,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { overview: Overview },
	methods: { arrange: method(Order, Arranged) },
});

/**
 * What a page can do while hc does not run on this Pi's machine. `unknown`: it runs, or nobody looked yet. `opens`: a
 * window that opens may start it, once in a run of the server. `command`: installs hc there, when there is one.
 */
export const CoreState = union([
	obj({ kind: lit("unknown") }),
	obj({ kind: lit("stopped"), opens: bool() }),
	obj({ kind: lit("starting") }),
	obj({ kind: lit("failed"), detail: str() }),
	obj({ kind: lit("missing"), command: nullable(str()) }),
]);

/** What a page can do while hc does not run. */
export type CoreState = Static<typeof CoreState>;

/** Who asks for a start of hc: a window that opened, or the person with a press. */
export const StartBy = oneOf("window", "person");

/** Who asks for a start of hc. */
export type StartBy = Static<typeof StartBy>;

/** The start of hc, for owners only. `start` answers at once, and `core` tells how it goes on. */
export const HcCore = hcWindowPlugin.remote("core", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { core: CoreState },
	methods: { start: method(obj({ by: StartBy })) },
});

/** The Git facts of a space, in the folder of its first terminal. */
export const SpaceGit = obj({
	space: str(),
	/** The name of the repository. */
	repo: str(),
	/** The branch, or `HEAD` without one. */
	branch: str(),
	/** The commits that the upstream does not have, and those that only it has; 0 also without an upstream. */
	ahead: int({ min: 0 }),
	behind: int({ min: 0 }),
});

/** The Git facts of a space. */
export type SpaceGit = Static<typeof SpaceGit>;

/**
 * The Git facts of the spaces whose folder is in a repository, for owners only. They are read while a page holds this: a
 * page lets it go with the rail (`linger`).
 */
export const HcWindowGit = hcWindowPlugin.remote(
	"git",
	{
		version: 1,
		params: {},
		hostAddress: () => Server(),
		admission: obj({}),
		state: { git: arr(SpaceGit) },
	},
	{ linger: false },
);
