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
	opt,
	ordered,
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
	/** The original answer words from the agent's structured result, without splitting or notes. */
	original: opt(str()),
});

export type Question = Static<typeof Question>;

/** An open question of a waiting terminal in the inbox, shown and answered with the thread's own checks. */
export const InboxQuestion = obj({
	id: str(),
	session: str(),
	digest: str(),
	summary: str(),
	questions: arr(Question),
	freeText: bool(),
});

export type InboxQuestion = Static<typeof InboxQuestion>;

/** One listed agent for `hc-chat`'s own page: carries its bridge order, change and wait times, coordinator link and open question. */
export const ListedAgent = obj({
	address: str(),
	name: str(),
	title: str(),
	role: str(),
	space: str(),
	machine: str(),
	program: str(),
	/** Whether its chat can take a text at all: the engine decides it (`takesText` of `engine/terminals.mjs`). */
	takesText: bool(),
	state: State,
	waitsFor: WaitsFor,
	/** Monotonic order matching the present bridge list so ties keep bridge order without shifting unchanged rows. */
	order: int(),
	updatedAt: nullable(EpochMs),
	/** Since when a blocked agent has waited, or `null` when not waiting or unknown. */
	waitingSince: nullable(EpochMs),
	/** Address of the live coordinator on the same machine that started this task terminal, or `""`. */
	coordinator: str(),
	question: nullable(InboxQuestion),
});

export type ListedAgent = Static<typeof ListedAgent>;

/** Order of `ListedAgent` in `HcList`: by address so a change to one terminal sends only that entry. */
export const ListedAgentOrder = ordered(ListedAgent, { key: ["address"], order: ["address"], direction: "asc" });

/**
 * The status of the inbox list apart from its rows, so a refresh that changes no terminal sends no rows. The rows come a
 * moment after it: `count` says how many there are.
 */
export const ListMeta = union([
	obj({ kind: lit("reading") }),
	obj({ kind: lit("failed"), problem: Problem }),
	obj({ kind: lit("list"), at: EpochMs, count: int(), problem: nullable(Problem) }),
]);

export type ListMeta = Static<typeof ListMeta>;

/** An owner's answer sent from an inbox question card: names the terminal and exact question shown. */
export const InboxAnswer = obj({
	address: Address,
	session: str(),
	request: str(),
	digest: str(),
	decision: str(),
	answers: arr(obj({ question: int(), selected: arr(str()), text: nullable(str()) })),
});

export type InboxAnswer = Static<typeof InboxAnswer>;

/** What the person calls the space of `agent` as its coordinator: without a name of the space, the agent. */
export function spaceLedBy({ space, name, title, address }: ListedAgent): string {
	return space || name || title || address;
}

/**
 * The agent in `agents` at `address`, when `meta` is a current list at or after the start of `terminal`.
 */
export function listedAgentIn(
	meta: ListMeta | undefined,
	agents: readonly ListedAgent[],
	address: string,
	terminal: string,
): ListedAgent | undefined {
	if (meta?.kind !== "list" || meta.problem !== null || meta.at < Number(terminal)) return undefined;
	return agents.find((agent) => agent.address === address);
}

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

/** One row of a thread. Live rows count up from 0. Read-only rows before a handoff count down from -1. */
const rowFields = {
	key: str(),
	n: int(),
	at: nullable(EpochMs),
	/** The bridge gave only the start of a text. */
	cut: bool(),
};

export const Row = obj({ ...rowFields, item: Item });

export type Row = Static<typeof Row>;

/** The reader's place above the live chat. Only hc can name another terminal or file to read. */
const Before = obj({ terminal: str(), offset: int({ min: 0 }) });

// Handoffs are for this page only, not part of the live rows that other plugins read.
const Handoff = obj({ kind: lit("handoff"), from: str(), to: str(), file: oneOf("read", "missing", "remote") });
const ChatRow = obj({ ...rowFields, item: union([Item, Handoff]) });
export type ChatRow = Static<typeof ChatRow>;

const Earlier = obj({ rows: arr(ChatRow), more: bool() });

export type Earlier = Static<typeof Earlier>;

/** The turn of the row `key`: the thread makes a key from the turn and the item. */
export function turnOf(key: string): number {
	return Number(key.slice(0, key.indexOf("|")));
}

/** A question or a permission that waits for its answer. */
export const Request = obj({
	id: str(),
	/** Another number each time that the bridge gives this request anew: an answer names the one that the owner saw. */
	rev: int(),
	/** The item of a question's row (after `|` in `Row.key`), kept across `id` changes and restarts, or `""`. */
	item: str(),
	/** Hash of what this request asks; stays equal across `id` changes and restarts, and changes with its words. */
	digest: str(),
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
 * What came of a command. `accepted`: the bridge has the proof. `refused`: no message, answer or stop reached the agent;
 * for an answer by keys, a key that scrolls the terminal down can have. `unconfirmed`: it can have reached the agent.
 * `why` is `bridge` with the bridge's own words in `reason`, or what this plugin saw.
 */
export const Outcome = union([
	obj({
		result: lit("accepted"),
		why: lit("bridge"),
		reason: str(),
		/** How a request answer reached the agent, when known. */
		way: opt(oneOf("record", "hook", "keys")),
	}),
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

/** An ordinary message, one held until the agent rests, or a model command into an empty input. */
export const Sent = obj({
	session: str(),
	text: str({ min: 1, max: TEXT_MAX }),
	when: opt(oneOf("idle", "model")),
	/** Refused unless the terminal is that of a coordinator as the text goes in: one that handed over runs on for a while. */
	to: opt(lit("coordinator")),
});

export type Sent = Static<typeof Sent>;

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
const headFields = {
	/**
	 * `live`: the rows are current. `lost`: they are old, and the plugin reads again by itself. `ended`: the terminal
	 * ended. `refused`: this terminal's chat cannot be read; only `again` tries once more.
	 */
	link: oneOf("connecting", "live", "lost", "ended", "refused"),
	problem: nullable(Problem),
	program: str(),
	/**
	 * Which terminal has the address, by its start as hc gives it, or `""` while that is not known: a new core of hc
	 * counts the addresses from `t1` again.
	 */
	terminal: str(),
	model: str(),
	/** The thinking level that the session file names, or `""`. */
	level: str(),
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
};

// The local contract of the live thread is shared with phone-desk.
export const LiveHead = obj(headFields);
export type LiveHead = Static<typeof LiveHead>;

export const Head = obj({ ...headFields, hasParent: bool() });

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

/**
 * The inbox for `hc-chat`'s own page: sends only changed entries via an ordered list, carries coordinator links and
 * open questions, and answers an open question through the thread's own checks. Beside `HcInbox` so plugins sharing
 * `HcInbox` (such as `todos`) keep working unchanged. For owners only. Never lingers.
 */
export const HcList = hcChatPlugin.remote(
	"list",
	{
		version: 3,
		params: {},
		hostAddress: () => Server(),
		admission: obj({}),
		state: {
			meta: ListMeta,
			agents: listOf(ListedAgent),
		},
		methods: {
			/** Reads the list now, before its time. */
			again: method(),
			/** Answers an open question shown in the inbox, verified through the terminal's live stream. */
			answer: method(InboxAnswer, Outcome),
		},
	},
	{ linger: false },
);

/** One terminal that hc knows. */
export const Terminal = obj({
	address: str(),
	/** As `terminal` of `Head`. */
	terminal: str(),
	/** Whether it ended for good. */
	ended: bool(),
});

export type Terminal = Static<typeof Terminal>;

/** The terminals of hc, also those without an agent, for owners only: what a page needs to say that one ended. */
export const HcTerminals = hcChatPlugin.remote(
	"terminals",
	{
		version: 1,
		params: {},
		hostAddress: () => Server(),
		admission: obj({}),
		state: {},
		methods: {
			/**
			 * Reads them now; `null` when they cannot be read. Of a machine out of reach there is none. The read starts after
			 * the call, so it knows each terminal that the caller knew.
			 */
			read: method(obj({}), nullable(arr(Terminal))),
		},
	},
	{ linger: false },
);

/** The chat of one agent, for owners only. Never lingers: its child program ends with the last page that shows it. */
export const HcThread = hcChatPlugin.remote(
	"thread",
	{
		version: 7,
		params: { address: Address },
		hostAddress: () => Server(),
		admission: obj({}),
		state: {
			head: Head,
			/** The rows, the newest first. */
			list: listOf(Row),
		},
		methods: {
			/** With null, extends the live list. At its start, reads one page of the chats before it. */
			more: method(nullable(Before), nullable(Earlier)),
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

/** The public address of servr's own server, for owners only; `null`: servr has none. */
export const ServrAddress = hcChatPlugin.remote("servr-address", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { origin: nullable(str()) },
});
