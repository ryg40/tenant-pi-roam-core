// What an owner's page reads and does: the inbox of agents, and the chat of one agent with the owner's commands to it.

import {
	arr,
	bool,
	bytes,
	EpochMs,
	int,
	listOf,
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
import { IMAGE_PATH } from "./image-lines.ts";
import { hcChatPlugin } from "./plugin.ts";

/** An address of hc: `t7`, or `laptop/t7` on another machine. It never starts with `-`, so it is no option. */
const ADDRESS = "^[A-Za-z0-9][A-Za-z0-9._-]*(?:/[A-Za-z0-9][A-Za-z0-9._-]*)?$";

/** The address of a terminal of hc. */
export const Address = str({ min: 1, max: 128, pattern: ADDRESS });

const addressPattern = new RegExp(ADDRESS);

/** Whether `text` is an address (a trust boundary: the page's URL, the bridge's list). */
export function isAddress(text: string): boolean {
	return text.length <= 128 && addressPattern.test(text);
}

/** The codes of the bridge's own errors that the page has words for. */
export const BRIDGE_CODES = [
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
] as const;

/**
 * Why something cannot be read: an error of the bridge, or what this plugin saw of it. `text` is a detail or `""`.
 * Nothing gives `old_node`, `missing`, `version` and `config` any more; the copy of the inbox in `todos` still names them.
 */
export const Problem = obj({
	code: oneOf(...BRIDGE_CODES, "missing", "version", "config", "silent", "ended", "protocol", "other"),
	text: str(),
});

export type Problem = Static<typeof Problem>;

/** What the agent itself reports. */
export const State = oneOf("blocked", "working", "idle", "done", "error", "unknown");

export type State = Static<typeof State>;

/** What a blocked agent waits for, or `""`. */
export const WaitsFor = oneOf("question", "permission", "auth", "");

export type WaitsFor = Static<typeof WaitsFor>;

/** One agent of the inbox. A text that the bridge does not give is `""`; `machine` is `""` for the Pi's machine. */
export const Agent = obj({
	address: str(),
	name: str(),
	title: str(),
	role: str(),
	space: str(),
	machine: str(),
	program: str(),
	state: State,
	waitsFor: WaitsFor,
});

export type Agent = Static<typeof Agent>;

/** The inbox. A list with a `problem` is the last one that could be read, of the time `at`. */
export const Inbox = union([
	obj({ kind: lit("reading") }),
	obj({ kind: lit("failed"), problem: Problem }),
	obj({ kind: lit("list"), at: EpochMs, agents: arr(Agent), problem: nullable(Problem) }),
]);

export type Inbox = Static<typeof Inbox>;

/** The time of the last change of one agent's chat. */
export const ChangeTime = obj({ address: str(), at: EpochMs });

export type ChangeTime = Static<typeof ChangeTime>;

/** One question of an agent, with the answer once there is one. */
export const Question = obj({
	header: str(),
	text: str(),
	/** Whether more than one option can be picked. */
	multi: bool(),
	options: arr(obj({ label: str(), description: str() })),
	/** The answer in words, or `""`. */
	answer: str(),
});

export type Question = Static<typeof Question>;

/** What one row of a thread is. A long text (`size` characters) stays on the server until a page asks for it. */
export const Item = union([
	obj({ kind: lit("prompt"), text: str(), from: str() }),
	obj({ kind: lit("notice"), text: str() }),
	obj({ kind: lit("message"), text: str() }),
	obj({ kind: lit("thinking"), size: int() }),
	obj({
		kind: lit("tool"),
		tool: str(),
		header: str(),
		arg: str(),
		/** `unknown`: its turn ended, and the bridge gave no result. */
		status: oneOf("running", "ok", "error", "unknown"),
		size: int(),
	}),
	obj({ kind: lit("question"), state: oneOf("open", "answered", "cancelled"), questions: arr(Question) }),
]);

export type Item = Static<typeof Item>;

/** One row of a thread. `n` counts the rows in the order in which the bridge gave them. */
export const Row = obj({
	key: str(),
	n: int(),
	at: nullable(EpochMs),
	/** The bridge gave only the start of a text. */
	cut: bool(),
	item: Item,
});

export type Row = Static<typeof Row>;

/** The turn of the row `key`: the thread makes a key from the turn and the item. */
export function turnOf(key: string): number {
	return Number(key.slice(0, key.indexOf("|")));
}

/** A question or a permission that waits for its answer. */
export const Request = obj({
	id: str(),
	/** Another number each time that the bridge gives this request anew: an answer names the one that the owner saw. */
	rev: int(),
	kind: oneOf("question", "permission", "auth"),
	summary: str(),
	tool: str(),
	arg: str(),
	/** `arg` is only the start of what the program asks for. */
	argCut: bool(),
	questions: arr(Question),
	/** The answers that the program takes here, such as `accept` and `decline`. Empty: only the terminal answers it. */
	decisions: arr(str()),
	/** Whether a question takes typed text too. */
	freeText: bool(),
});

export type Request = Static<typeof Request>;

/** The text of the terminal's screen at one time, or why there is none. */
export const Screen = union([
	obj({ kind: lit("text"), at: EpochMs, text: str(), cut: bool() }),
	obj({ kind: lit("failed"), problem: Problem }),
]);

/** Whether the owner can write to an agent: `yes`, or the bridge's reason why not. */
export const Write = oneOf(
	"yes",
	"guessed",
	"no_record",
	"no_session_file",
	"unsupported_agent",
	"other_machine",
	"unknown",
);

export type Write = Static<typeof Write>;

/**
 * What came of a command. `accepted`: the bridge has the proof. `refused`: nothing reached the agent. `unconfirmed`: it
 * can have reached the agent. `why` is `bridge` with the bridge's own words in `reason`, or what this plugin saw.
 */
export const Outcome = union([
	obj({ result: lit("accepted"), why: lit("bridge"), reason: str() }),
	obj({
		result: lit("refused"),
		why: oneOf(
			"bridge",
			"waits",
			"not_live",
			"guessed",
			"read_only",
			"other_session",
			"other_turn",
			"gone",
			"too_long",
		),
		reason: str(),
	}),
	obj({ result: lit("unconfirmed"), why: oneOf("bridge", "lost", "silent"), reason: str() }),
]);

export type Outcome = Static<typeof Outcome>;

/** The longest message in characters, and in bytes of UTF-8: the bridge's limit. */
export const TEXT_MAX = 60_000;

/** A message to the agent of `session`. */
export const Sent = obj({ session: str(), text: str({ min: 1, max: TEXT_MAX }) });

/** A stop of the turn `turn` of `session`, while hc counted `coreTurn` (as in `Head`). */
export const Stopped = obj({ session: str(), turn: int(), coreTurn: nullable(int()) });

export type Stopped = Static<typeof Stopped>;

/** The owner's answer to one request as it was shown (`rev`): a decision, and for a question one answer for each. */
export const RequestAnswer = obj({
	session: str(),
	request: str(),
	rev: int(),
	decision: str(),
	answers: arr(obj({ question: int(), selected: arr(str()), text: nullable(str()) })),
});

export type RequestAnswer = Static<typeof RequestAnswer>;

/** What is known of a thread beside its rows. */
export const Head = obj({
	/**
	 * `live`: the rows are current. `lost`: they are old, and the plugin reads again by itself. `ended`: the terminal
	 * ended. `refused`: this terminal's chat cannot be read; only `again` tries once more.
	 */
	link: oneOf("connecting", "live", "lost", "ended", "refused"),
	problem: nullable(Problem),
	program: str(),
	model: str(),
	/** The session's name, or `""`. A command names it. */
	session: str(),
	/** The newest turn, or -1. */
	turn: int(),
	/**
	 * The turn counter of hc, or `null` until the bridge gives it. It rises when the agent stops working, before the rows
	 * of the next turn are there. A stop names it.
	 */
	coreTurn: nullable(int()),
	/** Whether a command of an owner, from any page, waits for its answer. */
	commandWaits: bool(),
	/** Whether the owner can write here; the last word of the bridge while the link is lost. */
	write: Write,
	state: State,
	waitsFor: WaitsFor,
	/** The agent's own words for its state, or `""`. */
	note: str(),
	/** Whether nothing proves that the chat is the one of this terminal. */
	guessed: bool(),
	/** Whether the agent that runs names this session now. Else the rows can be of the agent before it. */
	confirmed: bool(),
	/** The turns of the session before the ones that the rows show. */
	earlierTurns: int(),
	requests: arr(Request),
	screen: nullable(Screen),
});

export type Head = Static<typeof Head>;

/** The inbox, for owners only. Never lingers: its list is read only while a page shows it. */
export const HcInbox = hcChatPlugin.remote(
	"inbox",
	{
		version: 1,
		params: {},
		hostAddress: () => Server(),
		admission: obj({}),
		state: { inbox: Inbox },
		methods: {
			/** Reads the list now, before its time. */
			again: method(),
		},
	},
	{ linger: false },
);

/**
 * When the chat of each agent changed last, as the last read of the list says; an agent without a known time is left
 * out. Beside `HcInbox`, not in it: another plugin reads that one by its own copy of the contract.
 */
export const HcTimes = hcChatPlugin.remote(
	"times",
	{
		version: 1,
		params: {},
		hostAddress: () => Server(),
		admission: obj({}),
		state: { times: arr(ChangeTime) },
		methods: {},
	},
	{ linger: false },
);

/** The chat of one agent, for owners only. Never lingers: its child program ends with the last page that shows it. */
export const HcThread = hcChatPlugin.remote(
	"thread",
	{
		version: 1,
		params: { address: Address },
		hostAddress: () => Server(),
		admission: obj({}),
		state: {
			head: Head,
			/** The rows, the newest first. */
			list: listOf(Row),
		},
		methods: {
			/** Loads one more page of older rows. */
			more: method(),
			/** The long text of row `key` (the output of a tool, a thought); `null` when it is gone. */
			body: method(obj({ key: str() }), nullable(str())),
			/** Reads again now: the chat of a terminal that was refused, lost or ended, or the screen. */
			again: method(),
			/** Sends a message to the agent. */
			send: method(Sent, Outcome),
			/** Stops the running turn. */
			stop: method(Stopped, Outcome),
			/** Answers a question or a permission request. */
			answer: method(RequestAnswer, Outcome),
		},
	},
	{ linger: false },
);

/** One prompt of a session and what came of it. */
export const Prompt = obj({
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
export const Timeline = obj({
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

/**
 * The prompts of the session of one terminal, for owners only. The plugin `hc-files` shows them, by its own copy of this
 * contract. Never lingers: its child program ends with the last page.
 */
export const HcTimeline = hcChatPlugin.remote(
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

/** The largest picture in bytes: the limit of Herdr's chat pane. */
export const IMAGE_MAX = 5 * 1024 * 1024;

/** The kinds of pictures that show. None of them can hold a script. */
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;

export const ImageType = oneOf(...IMAGE_TYPES);

export type ImageType = Static<typeof ImageType>;

/** The pictures of the messages, for owners only. */
export const HcImages = hcChatPlugin.remote(
	"images",
	{
		version: 1,
		params: {},
		hostAddress: () => Server(),
		admission: obj({}),
		state: {},
		methods: {
			/** The picture at `path`, as a message names it. Another file is refused. */
			read: method(
				obj({ path: str({ max: 4096, pattern: IMAGE_PATH }) }),
				obj({ type: ImageType, bytes: bytes({ max: IMAGE_MAX }) }),
			),
			/** A place for a new picture: the page puts its bytes to `url`, one time, and names `path` in the message. */
			add: method(obj({ type: ImageType }), obj({ url: str(), path: str() })),
		},
	},
	{ linger: false },
);
