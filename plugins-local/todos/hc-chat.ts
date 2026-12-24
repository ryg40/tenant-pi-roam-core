// What this plugin takes from the plugin `tenant.hc-chat`: its list of agents, the address of a chat, and the way to open
// a chat with a text in its box (README there, "Addresses"). Pi Roam knows them by name and shape, so the list is the
// same here as in `own.ts` of that plugin. A change there needs the same change here: with another list, this plugin
// says that it cannot read it. `scripts/plugin-contracts.test.mjs` compares the two.

import {
	arr,
	EpochMs,
	lit,
	method,
	nullable,
	obj,
	oneOf,
	plugin,
	Server,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { homePath, plugin as webPlugin } from "@earendil-works/pi-roam/v1/web";

const hcChat = plugin("tenant.hc-chat");

const Problem = obj({
	code: oneOf(
		"no_terminal",
		"unsupported_agent",
		"other_machine",
		"busy",
		"no_hc",
		"no_core",
		"hc_failed",
		"hc_timeout",
		"unsupported",
		"old_node",
		"read_failed",
		"missing",
		"version",
		"config",
		"silent",
		"ended",
		"protocol",
		"other",
	),
	text: str(),
});

const Agent = obj({
	address: str(),
	name: str(),
	title: str(),
	role: str(),
	space: str(),
	machine: str(),
	program: str(),
	state: oneOf("blocked", "working", "idle", "done", "error", "unknown"),
	waitsFor: oneOf("question", "permission", "auth", ""),
});

/** One agent of hc. A text that is not known is `""`; `machine` is `""` for the Pi's machine. */
export type Agent = Static<typeof Agent>;

/** The agents, read each 10 seconds while a page shows them. For owners only: that plugin checks it. */
export const HcInbox = hcChat.remote(
	"inbox",
	{
		version: 1,
		params: {},
		hostAddress: () => Server(),
		admission: obj({}),
		state: {
			inbox: union([
				obj({ kind: lit("reading") }),
				obj({ kind: lit("failed"), problem: Problem }),
				obj({ kind: lit("list"), at: EpochMs, agents: arr(Agent), problem: nullable(Problem) }),
			]),
		},
		methods: { again: method() },
	},
	{ linger: false },
);

/** The texts that wait for the box of the chat of an address: that plugin puts them in, by the rules of its draft. */
export const OfferSlot = webPlugin("tenant.hc-chat").pageSlot<readonly string[]>("offer", { initial: [] });

/** The path of the chat of the terminal `address`. */
export const chatPath = (address: string) => homePath(address.split("/"), hcChat.app("chat"));
