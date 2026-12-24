// What an owner's page reads and calls: the machines of hc, the last try to connect one, and the calls that connect,
// rename and forget.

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
import { hcMachinesPlugin } from "./plugin.ts";

/** What runs on a machine now: its live terminals, and those of them with an agent. */
const Counts = obj({ terminals: int(), agents: int() });

/** What runs on a machine now. */
export type Counts = Static<typeof Counts>;

/** A machine that hc on this computer has added. A text that hc does not give is `""`. */
export const Machine = obj({
	/** The permanent id of the core there. */
	id: str(),
	name: str(),
	/** The SSH host, or with `via` the command, that reaches it. */
	target: str(),
	via: bool(),
	/** The session of hc there; `""`: its default. */
	session: str(),
	state: oneOf("connected", "connecting", "needs-login", "unreachable"),
	/** Since when it is not connected. hc tells no time for a connected one. */
	since: nullable(EpochMs),
	/** What keeps it away, when hc's own words in `detail` name a cause that this plugin knows. */
	cause: oneOf("host-key", "hc-missing", "other"),
	detail: str(),
	/** Its version of hc when hc last saw it. */
	version: str(),
	/** `null`: not connected, so nobody knows. */
	counts: nullable(Counts),
});

/** A machine that hc on this computer has added. */
export type Machine = Static<typeof Machine>;

/** Why the core of this computer gave no answer. */
export const LostWhy = oneOf("no-core", "ended", "silent", "protocol");

/** Why the core of this computer gave no answer. */
export type LostWhy = Static<typeof LostWhy>;

/** The machines. Only `live` has any: after a failed read nothing old is kept. */
export const Overview = union([
	obj({ kind: lit("reading") }),
	obj({ kind: lit("lost"), why: LostWhy, since: EpochMs }),
	obj({
		kind: lit("live"),
		here: obj({ name: str(), version: str(), counts: Counts }),
		machines: arr(Machine),
	}),
]);

/** The machines. */
export type Overview = Static<typeof Overview>;

/** Why a call did nothing. `unknown`: hc gave no answer, so it may have happened. */
export const Why = oneOf(
	"unknown",
	"no-core",
	"refused",
	"host",
	"busy",
	"login",
	"host-key",
	"hc-missing",
	"incompatible",
	"unreachable",
	"already",
	"name",
	"taken",
	"gone",
	"changed",
);

/** Why a call did nothing. */
export type Why = Static<typeof Why>;

const Refused = obj({ kind: lit("refused"), why: Why, detail: str() });

/** A call that did nothing, with hc's own words in `detail`. */
export type Refused = Static<typeof Refused>;

/** How a try to connect a machine ended. */
export const Connected = union([obj({ kind: lit("connected"), name: str() }), Refused]);

/** How a try to connect a machine ended. */
export type Connected = Static<typeof Connected>;

/** How a change of a machine ended. */
export const Changed = union([obj({ kind: lit("changed") }), Refused]);

/** How a change of a machine ended. */
export type Changed = Static<typeof Changed>;

/** The last try to connect a machine, until it worked: going on since `at`, or failed at `at`. */
export const Attempt = union([
	obj({ kind: lit("connecting"), host: str(), at: EpochMs }),
	obj({ kind: lit("failed"), host: str(), at: EpochMs, refusal: Refused }),
]);

/** The last try to connect a machine. */
export type Attempt = Static<typeof Attempt>;

/** The hosts of the SSH configuration; `failed`: it is there and could not be read. */
export const Hosts = union([obj({ kind: lit("read"), hosts: arr(str()) }), obj({ kind: lit("failed") })]);

/** The hosts of the SSH configuration. */
export type Hosts = Static<typeof Hosts>;

/** The host that the owner chose or typed. `isHost` decides about its form, so that a refusal has words. */
export const HostOrder = obj({ host: str({ max: 1000 }) });

/** The machine of a change, as the page showed it: a change is refused when it is no longer this one. */
const Shown = { id: str({ max: 200 }), name: str({ max: 200 }), target: str({ max: 8192 }) };

export const ForgetOrder = obj(Shown);
export const RenameOrder = obj({ ...Shown, newName: str({ max: 200 }) });

/** The changes of a machine. */
export type ForgetOrder = Static<typeof ForgetOrder>;
export type RenameOrder = Static<typeof RenameOrder>;

/**
 * Whether `host` is a name, an address or `user@host:port`, and nothing else: no option (`-` at the start, also after
 * the `@`), no space and no sign that means something to a shell, so it can also stand in a command that the page shows.
 */
export function isHost(host: string): boolean {
	return (
		host.length <= 255 && /^(?:[A-Za-z0-9_][A-Za-z0-9_.+-]*@)?[A-Za-z0-9_][A-Za-z0-9_.-]*(?::[0-9]{1,5})?$/.test(host)
	);
}

/** The machines of hc, for owners only. They are read while a page holds this. */
export const HcMachines = hcMachinesPlugin.remote("machines", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { overview: Overview, attempt: nullable(Attempt) },
	methods: {
		/** The hosts of the SSH configuration of the Pi's account that the page may offer. */
		hosts: method(obj({}), Hosts),
		/** Adds a machine over SSH. One try at a time: `attempt` shows it to each page, also after a lost link. */
		connect: method(HostOrder, Connected),
		/** Takes a failed try off the page. */
		dismiss: method(),
		rename: method(RenameOrder, Changed),
		forget: method(ForgetOrder, Changed),
	},
});
