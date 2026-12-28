// What an owner's page reads: the hc agents by status, or why there is no current list.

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
	whileFollowed,
} from "@earendil-works/pi-roam/v1";
import { hcAgentsPlugin } from "./plugin.ts";

/** The groups of the page, in its order. `done` is work that ended and that nobody has looked at yet. */
export const GROUPS = ["needs-you", "done", "working", "idle"] as const;

/** One of the page's groups. */
export type Group = (typeof GROUPS)[number];

/** One agent. A text that hc does not give is `""`; `since` is when its status last changed, if known. */
export const Agent = obj({
	/** hc's address of the terminal, unique over all machines (`t7`, `laptop/t7`). */
	address: str(),
	group: oneOf(...GROUPS),
	pinned: bool(),
	title: str(),
	program: str(),
	space: str(),
	machine: str(),
	folder: str(),
	since: nullable(EpochMs),
	/** How many of its turns ended. */
	turn: int(),
	/** Another agent waits for it, not the person: it makes no sound and no notice. */
	quiet: bool(),
	/** It is Commandr, the coordinator session that directs all others (`commandr.ts`). There can be more than one. */
	commandr: bool(),
});

/** One agent. */
export type Agent = Static<typeof Agent>;

/** A machine that the local core knows. Only a `connected` one has agents in the list. */
export const Machine = obj({
	name: str(),
	state: oneOf("connected", "connecting", "needs-login", "unreachable"),
	/** hc's own words for the state, or `""`. */
	why: str(),
});

/** A machine that the local core knows. */
export type Machine = Static<typeof Machine>;

/** Why the link to the local core is down. */
export const LostWhy = oneOf("no-core", "ended", "silent", "protocol");

/** Why the link to the local core is down. */
export type LostWhy = Static<typeof LostWhy>;

/** The list. Only `live` has agents: without a link nothing old is kept that could look current. */
export const Overview = union([
	obj({ kind: lit("connecting") }),
	obj({ kind: lit("lost"), why: LostWhy, since: EpochMs }),
	obj({ kind: lit("live"), machines: arr(Machine), agents: arr(Agent) }),
]);

/** The list. */
export type Overview = Static<typeof Overview>;

/** An agent whose last turn, `turn`, ended and was not looked at. */
export const Unseen = obj({ address: str(), turn: int() });

/** An agent whose last turn ended and was not looked at. */
export type Unseen = Static<typeof Unseen>;

/** An agent that began to need the person, or ended its work, some seconds ago and is still so. */
export const Call = obj({
	address: str(),
	turn: int(),
	why: oneOf("needs-you", "done"),
	title: str(),
	space: str(),
});

/** An agent that began to need the person, or ended its work. */
export type Call = Static<typeof Call>;

/** The hc agents, for owners only. `needsYou` counts the first group for the title bar (`null`: not known). */
export const HcAgents = hcAgentsPlugin.remote("agents", {
	version: 3,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { overview: whileFollowed(Overview), needsYou: nullable(int()), unseen: arr(Unseen) },
	/** One for each agent and turn. A page that is not there misses it: old news makes no noise later. */
	events: { called: Call },
	methods: {
		/** The person looks at this turn: no window shows it as done any more. Nothing when it is not unseen now. */
		looked: method(Unseen, obj({})),
	},
});
