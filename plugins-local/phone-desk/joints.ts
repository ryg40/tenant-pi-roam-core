// Copies of the local contracts of `tenant.hc-agents` (`followed`), `tenant.hc-window` (`followed`), and
// `tenant.hc-chat` (`followed-list`, `followed-thread`, `desk`).
// `scripts/plugin-contracts.test.mjs` verifies that every shape here matches its original plugin.

import {
	arr,
	bool,
	EpochMs,
	event,
	int,
	lit,
	method,
	nullable,
	num,
	obj,
	oneOf,
	opt,
	ordered,
	plugin,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";

const hcAgents = plugin("tenant.hc-agents");
const hcWindow = plugin("tenant.hc-window");
const hcChat = plugin("tenant.hc-chat");

/** The agent groups of `tenant.hc-agents`, in display order. */
export const HC_AGENT_GROUPS = ["needs-you", "done", "working", "idle"] as const;

const HcAgent = obj({
	address: str(),
	group: oneOf(...HC_AGENT_GROUPS),
	pinned: bool(),
	title: str(),
	program: str(),
	space: str(),
	machine: str(),
	folder: str(),
	since: nullable(EpochMs),
	turn: int(),
	quiet: bool(),
	commandr: bool(),
});
export type HcAgent = Static<typeof HcAgent>;

const HcMachine = obj({
	name: str(),
	state: oneOf("connected", "connecting", "needs-login", "unreachable"),
	why: str(),
});
const HcLostWhy = oneOf("no-core", "ended", "silent", "protocol");
const HcOverview = union([
	obj({ kind: lit("connecting") }),
	obj({ kind: lit("lost"), why: HcLostWhy, since: EpochMs }),
	obj({ kind: lit("live"), machines: arr(HcMachine), agents: arr(HcAgent) }),
]);
export type HcOverview = Static<typeof HcOverview>;

const HcUnseen = obj({ address: str(), turn: int() });
const HcCall = obj({ address: str(), turn: int(), why: oneOf("needs-you", "done"), title: str(), space: str() });

/** Local follower contract of `tenant.hc-agents`. */
export const HcAgentsFollowed = hcAgents.local("followed", {
	version: 2,
	params: {},
	members: { overview: HcOverview, needsYou: nullable(int()), unseen: arr(HcUnseen), called: event(HcCall) },
});

const HcWindowTerminal = obj({
	address: str(),
	name: str(),
	group: nullable(oneOf(...HC_AGENT_GROUPS)),
	failed: bool(),
	pinned: bool(),
	title: str(),
	program: str(),
	role: str(),
	folder: str(),
	parent: str(),
	created: num(),
	since: nullable(EpochMs),
	turn: int(),
	resume: opt(obj({ program: str(), session: str() })),
	before: opt(obj({ address: str(), terminal: str(), name: str() })),
});
export type HcWindowTerminal = Static<typeof HcWindowTerminal>;

const HcWindowNode = obj({
	within: nullable(int({ min: 0 })),
	kind: oneOf("row", "column", "stack", "pane"),
	share: num(),
	address: str(),
	closed: bool(),
	front: bool(),
});
const HcWindowTab = obj({ id: str(), name: str(), nodes: arr(HcWindowNode) });
const HcWindowSpace = obj({
	id: str(),
	kind: oneOf("space", "loose"),
	name: str(),
	machine: str(),
	tabs: arr(HcWindowTab),
});
const HcWindowMachine = obj({
	name: str(),
	state: oneOf("connected", "connecting", "needs-login", "unreachable"),
});
const HcWindowEnded = obj({
	address: str(),
	name: str(),
	space: str(),
	program: str(),
	role: str(),
	parent: str(),
	created: num(),
	folder: str(),
	project: str(),
	resume: opt(obj({ program: str(), session: str() })),
});
const HcWindowLive = obj({
	kind: lit("live"),
	machines: arr(HcWindowMachine),
	spaces: arr(HcWindowSpace),
	terminals: arr(HcWindowTerminal),
	ended: arr(HcWindowEnded),
});
export type HcWindowLive = Static<typeof HcWindowLive>;

const HcWindowOverview = union([
	obj({ kind: lit("connecting") }),
	obj({ kind: lit("lost"), why: HcLostWhy, since: EpochMs }),
	HcWindowLive,
]);
export type HcWindowOverview = Static<typeof HcWindowOverview>;

const HcWindowChange = union([
	obj({ kind: lit("split"), view: str(), beside: str(), side: oneOf("left", "right", "top", "bottom") }),
	obj({ kind: lit("swap"), view: str(), other: str() }),
	obj({ kind: lit("stack"), view: str(), onto: str(), before: nullable(str()) }),
	obj({
		kind: lit("resize"),
		direction: oneOf("row", "column"),
		first: str(),
		second: str(),
		share: num({ min: 0, max: 1 }),
	}),
	obj({ kind: lit("close"), views: arr(str()) }),
	obj({ kind: lit("open"), views: arr(str()) }),
]);
const HcWindowOrder = union([
	obj({ kind: lit("tab"), tab: str(), change: HcWindowChange }),
	obj({ kind: lit("space"), machine: nullable(str()), space: str(), before: nullable(str()) }),
]);
const HcWindowWhy = oneOf("lost", "unknown", "gone", "conflict", "refused");
const HcWindowArranged = union([
	obj({ kind: lit("arranged") }),
	obj({ kind: lit("refused"), why: HcWindowWhy, detail: str() }),
]);

/** Local follower contract of `tenant.hc-window` (optional enrichment for `role` and space names). */
export const HcWindowFollowed = hcWindow.local("followed", {
	version: 2,
	params: {},
	members: {
		overview: HcWindowOverview,
		arrange: method(HcWindowOrder, HcWindowArranged),
		core: union([
			obj({ kind: lit("unknown") }),
			obj({ kind: lit("stopped"), opens: bool() }),
			obj({ kind: lit("starting") }),
			obj({ kind: lit("failed"), detail: str() }),
			obj({ kind: lit("missing"), command: nullable(str()) }),
		]),
		startCore: method(obj({ by: oneOf("window", "person") })),
	},
});

const ADDRESS = "^[A-Za-z0-9][A-Za-z0-9._-]*(?:/[A-Za-z0-9][A-Za-z0-9._-]*)?$";
/** Terminal address schema of `tenant.hc-chat`. */
export const HcChatAddress = str({ min: 1, max: 128, pattern: ADDRESS });

const BRIDGE_CODES = [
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
const HcChatProblem = obj({
	code: oneOf(...BRIDGE_CODES, "missing", "version", "config", "silent", "ended", "protocol", "other"),
	text: str(),
});
const HcChatState = oneOf("blocked", "working", "idle", "done", "error", "unknown");
const HcChatWaitsFor = oneOf("question", "permission", "auth", "");
const HcChatQuestion = obj({
	header: str(),
	text: str(),
	multi: bool(),
	options: arr(obj({ label: str(), description: str() })),
	answer: str(),
	original: opt(str()),
});
export type HcChatQuestion = Static<typeof HcChatQuestion>;

const HcChatItem = union([
	obj({ kind: lit("prompt"), text: str(), from: str() }),
	obj({ kind: lit("notice"), text: str() }),
	obj({ kind: lit("message"), text: str() }),
	obj({ kind: lit("thinking"), size: int() }),
	obj({
		kind: lit("tool"),
		tool: str(),
		header: str(),
		arg: str(),
		status: oneOf("running", "ok", "error", "unknown"),
		size: int(),
	}),
	obj({ kind: lit("question"), state: oneOf("open", "answered", "cancelled"), questions: arr(HcChatQuestion) }),
]);

/** One thread row of `tenant.hc-chat`. */
export const HcChatRow = obj({ key: str(), n: int(), at: nullable(EpochMs), cut: bool(), item: HcChatItem });
export type HcChatRow = Static<typeof HcChatRow>;

const HcChatRequest = obj({
	id: str(),
	rev: int(),
	item: str(),
	digest: str(),
	kind: oneOf("question", "permission", "auth"),
	summary: str(),
	tool: str(),
	arg: str(),
	argCut: bool(),
	questions: arr(HcChatQuestion),
	decisions: arr(str()),
	freeText: bool(),
});
export type HcChatRequest = Static<typeof HcChatRequest>;

const HcChatScreen = union([
	obj({ kind: lit("text"), at: EpochMs, text: str(), cut: bool() }),
	obj({ kind: lit("failed"), problem: HcChatProblem }),
]);
const HcChatWrite = oneOf(
	"yes",
	"guessed",
	"no_record",
	"no_session_file",
	"unsupported_agent",
	"other_machine",
	"unknown",
);

/** Thread head of `tenant.hc-chat`. */
export const HcChatHead = obj({
	link: oneOf("connecting", "live", "lost", "ended", "refused"),
	problem: nullable(HcChatProblem),
	program: str(),
	terminal: str(),
	model: str(),
	level: str(),
	session: str(),
	turn: int(),
	coreTurn: nullable(int()),
	commandWaits: bool(),
	write: HcChatWrite,
	state: HcChatState,
	waitsFor: HcChatWaitsFor,
	note: str(),
	guessed: bool(),
	confirmed: bool(),
	earlierTurns: int(),
	requests: arr(HcChatRequest),
	screen: nullable(HcChatScreen),
});
export type HcChatHead = Static<typeof HcChatHead>;

const HcChatOutcome = union([
	obj({ result: lit("accepted"), why: lit("bridge"), reason: str(), way: opt(oneOf("record", "hook", "keys")) }),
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
export type HcChatOutcome = Static<typeof HcChatOutcome>;

const HcChatSent = obj({
	session: str(),
	text: str({ min: 1, max: 60_000 }),
	when: opt(oneOf("idle", "model")),
	to: opt(lit("coordinator")),
});
const HcChatStopped = obj({ session: str(), turn: int(), coreTurn: nullable(int()) });
const HcChatRequestAnswer = obj({
	session: str(),
	request: str(),
	rev: int(),
	decision: str(),
	answers: arr(obj({ question: int(), selected: arr(str()), text: nullable(str()) })),
});
export type HcChatRequestAnswer = Static<typeof HcChatRequestAnswer>;

const HcChatAgent = obj({
	address: str(),
	name: str(),
	title: str(),
	role: str(),
	space: str(),
	machine: str(),
	program: str(),
	state: HcChatState,
	waitsFor: HcChatWaitsFor,
});
const HcChatInboxQuestion = obj({
	id: str(),
	session: str(),
	digest: str(),
	summary: str(),
	questions: arr(HcChatQuestion),
	freeText: bool(),
});
/** One agent of the list of `tenant.hc-chat`. */
export const HcChatListed = obj({
	address: str(),
	name: str(),
	title: str(),
	role: str(),
	space: str(),
	machine: str(),
	program: str(),
	takesText: bool(),
	state: HcChatState,
	waitsFor: HcChatWaitsFor,
	order: int(),
	updatedAt: nullable(EpochMs),
	waitingSince: nullable(EpochMs),
	coordinator: str(),
	question: nullable(HcChatInboxQuestion),
});
export type HcChatListed = Static<typeof HcChatListed>;

/** The state of the list of `tenant.hc-chat`, apart from its rows. */
export const HcChatListMeta = union([
	obj({ kind: lit("reading") }),
	obj({ kind: lit("failed"), problem: HcChatProblem }),
	/** `count`: how many rows there are. They come a moment later. */
	obj({ kind: lit("list"), at: EpochMs, count: int(), problem: nullable(HcChatProblem) }),
]);
export type HcChatListMeta = Static<typeof HcChatListMeta>;

/** The older form of the same list: it has only the agents whose program has a chat in this edition. */
export const HcChatInbox = union([
	obj({ kind: lit("reading") }),
	obj({ kind: lit("failed"), problem: HcChatProblem }),
	obj({ kind: lit("list"), at: EpochMs, agents: arr(HcChatAgent), problem: nullable(HcChatProblem) }),
]);
export type HcChatInbox = Static<typeof HcChatInbox>;

/** Local list contract of `tenant.hc-chat`: it reads `hc` only while somebody holds it. */
export const HcChatFollowedList = hcChat.local("followed-list", {
	version: 3,
	params: { scope: str() },
	members: {
		meta: HcChatListMeta,
		agents: ordered(HcChatListed, { key: ["address"], order: ["address"], direction: "asc" }),
		inbox: HcChatInbox,
		again: method(),
	},
});

/** Local thread contract of `tenant.hc-chat`. */
export const HcChatFollowedThread = hcChat.local("followed-thread", {
	version: 3,
	params: { address: HcChatAddress },
	members: {
		head: HcChatHead,
		rows: ordered(HcChatRow, { key: ["key"], order: ["n"], direction: "desc" }),
		body: method(obj({ key: str() }), nullable(str())),
		again: method(),
	},
});

/** Local desk command contract of `tenant.hc-chat`. */
export const HcChatDesk = hcChat.local("desk", {
	version: 3,
	params: {},
	members: {
		send: method(obj({ address: HcChatAddress, sent: HcChatSent }), HcChatOutcome),
		stop: method(obj({ address: HcChatAddress, stopped: HcChatStopped }), HcChatOutcome),
		answer: method(obj({ address: HcChatAddress, answer: HcChatRequestAnswer }), HcChatOutcome),
	},
});
