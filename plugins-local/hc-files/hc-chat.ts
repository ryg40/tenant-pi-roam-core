// What this plugin takes from the plugin `tenant.hc-chat`: the prompts of the session in a terminal, and the page of a
// chat. Pi Roam knows them by name and shape, so the timeline is the same here as in `own.ts` of that plugin. A change
// there needs the same change here. `scripts/plugin-contracts.test.mjs` compares the two.

import {
	arr,
	bool,
	EpochMs,
	int,
	nullable,
	obj,
	oneOf,
	plugin,
	Server,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { Apps, homePath, useRegistry } from "@earendil-works/pi-roam/v1/web";
import { Address } from "./own.ts";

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

/** Why the timeline cannot be read. `text` is a detail or `""`. */
export type Problem = Static<typeof Problem>;

/** One prompt of a session and what came of it. */
const Prompt = obj({
	turn: int(),
	at: nullable(EpochMs),
	/** The start of the prompt. */
	text: str(),
	/** The sender of a prompt that came by `hc send`, or `""`. */
	from: str(),
	/** The end of the turn; `null` while it goes on, or when the bridge gives no time. */
	end: nullable(EpochMs),
	state: oneOf("running", "done", "interrupted"),
	/** How many tools ran. */
	tools: int(),
	/** The start of the last message of the agent. */
	reply: str(),
});

export type Prompt = Static<typeof Prompt>;

/** The prompts of the session of a terminal. */
const Timeline = obj({
	/** `lost`: the rows are old, and the plugin reads again by itself. `ended`: the terminal ended. */
	link: oneOf("connecting", "live", "lost", "ended"),
	problem: nullable(Problem),
	/** Whether the bridge found no session yet. */
	none: bool(),
	/** Whether nothing proves that the session is the one of this terminal. */
	guessed: bool(),
	/** The turns of the session before the ones that the bridge gives. */
	earlier: int(),
	/** The newest first. */
	prompts: arr(Prompt),
});

export type Timeline = Static<typeof Timeline>;

/** The prompts of one terminal's session. For owners only: that plugin checks it. */
export const HcTimeline = hcChat.remote(
	"timeline",
	{
		version: 1,
		params: { address: Address },
		hostAddress: () => Server(),
		admission: obj({}),
		state: { timeline: Timeline },
	},
	{ linger: false },
);

/** The page of a chat in the plugin `tenant.hc-chat`, by the address of its terminal; `undefined` when this Pi does not have it. */
export function useChatPath(): ((address: string) => string) | undefined {
	const app = hcChat.app("chat");
	return useRegistry(Apps)?.byId.has(app) ? (address) => homePath(address.split("/"), app) : undefined;
}
