// What an owner's page reads of Walkr, and the answers that it sends: the list of the sessions, one Compare or Feedback
// session, and one write at a time. Walkr's own live server keeps every session and checks every write. Its address and
// its page token are in none of these.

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
import { servrPlugin } from "./plugin.ts";
import { ReadState } from "./travelr-own.ts";

/** The id of a session: Walkr's own rule. */
export const SessionId = str({ pattern: "^[0-9]{8}T[0-9]{6}Z-[a-f0-9]{12}$" });

/** The two kinds of a session: one choice between options, or a list or tree of items. */
export const Mode = oneOf("compare", "feedback");

/** The two kinds of a session. */
export type Mode = Static<typeof Mode>;

/** Whose turn it is in a session. */
export const Phase = oneOf("waiting", "agent", "closed", "unreadable");

/** Whose turn it is in a session. */
export type Phase = Static<typeof Phase>;

/** One row of the list. */
export const WalkrRow = obj({
	/** As Walkr gives it: only what `SessionId` takes can be opened. */
	id: str(),
	mode: Mode,
	title: str(),
	at: nullable(EpochMs),
	phase: Phase,
	/** No one opened it yet. */
	fresh: bool(),
	round: int(),
	/** The session of the round before. */
	previous: nullable(str()),
	repo: nullable(str()),
	workflow: nullable(str()),
	/** Of a Feedback session: how many of its items have an answer. */
	answered: nullable(int()),
	asked: nullable(int()),
	/** Of a Compare session: the option that was picked. */
	pick: nullable(str()),
});

/** One row of the list. */
export type WalkrRow = Static<typeof WalkrRow>;

/** The sessions of one phase: how many there are, and the first of them. */
export const Group = obj({ phase: Phase, total: int(), rows: arr(WalkrRow) });

/** The sessions of one phase. */
export type Group = Static<typeof Group>;

/** How many rows of a group come with the list. */
export const FIRST_ROWS = 25;

/** How many rows more come at a time. */
export const MORE_ROWS = 50;

/** What an agent wrote: a text, or a page of HTML that only a frame shows. `cut`: there is more than the text. */
export const Content = union([
	obj({ kind: lit("text"), text: str(), cut: bool() }),
	obj({ kind: lit("html"), page: str(), height: nullable(int()) }),
]);

/** What an agent wrote. */
export type Content = Static<typeof Content>;

const head = {
	id: SessionId,
	title: str(),
	brief: str(),
	repo: nullable(str()),
	round: int(),
	previous: nullable(str()),
	at: nullable(EpochMs),
	fresh: bool(),
	clarifications: arr(obj({ question: str(), answer: str() })),
	/** What the agent did with the answer, in its words. */
	outcome: nullable(str()),
	/** When the agent read the last answer; `null`: not yet. */
	received: nullable(EpochMs),
} as const;

/** One option of a Compare session. */
export const CompareOption = obj({ id: str(), label: str(), summary: nullable(str()), content: Content });

/** One option of a Compare session. */
export type CompareOption = Static<typeof CompareOption>;

/** One round more that the agent suggests. */
export const NextRound = obj({ id: str(), label: str(), summary: nullable(str()), preview: nullable(Content) });

/** The answer to a Compare session, which is final. `marks`: how many marks of Pickr it has, which only Walkr shows. */
export const CompareResult = obj({
	/** `null`: no option fits. */
	pick: nullable(str()),
	comments: arr(obj({ id: str(), text: str() })),
	note: nullable(str()),
	/** `FROM_FEEDBACK`, the id of a suggestion, or `null`: no round more. */
	next: nullable(str()),
	marks: int(),
	at: nullable(EpochMs),
});

/** The answer to a Compare session. */
export type CompareResult = Static<typeof CompareResult>;

/** Walkr's name for a round more that comes from the pick, the comments and the note. */
export const FROM_FEEDBACK = "@feedback";

/** Walkr's last round of a chain: an answer there asks for no round more. */
export const ROUNDS_MAX = 20;

/** The most characters of one comment or note: Walkr's limit. */
export const WORDS_MAX = 8000;

/** What an owner can do with an item: `another-round` asks the agent for more, the other two end the item. */
export const Decision = oneOf("accept", "submit", "another-round");

/** What an owner can do with an item. */
export type Decision = Static<typeof Decision>;

/** The answer to an item, which is final for its round. */
export const Response = obj({
	decision: Decision,
	pick: nullable(str()),
	comment: nullable(str()),
	marks: int(),
	at: nullable(EpochMs),
});

/** What an item shows in one round. */
const asks = {
	prompt: nullable(str()),
	explanation: nullable(str()),
	preview: nullable(Content),
	recommended: nullable(str()),
	options: arr(
		obj({
			id: str(),
			label: str(),
			summary: nullable(str()),
			explanation: nullable(str()),
			overview: nullable(Content),
			/** Whether the agent can tell more of it: `pending` when it was asked to. */
			expand: oneOf("none", "offered", "pending"),
		}),
	),
	response: nullable(Response),
} as const;

/** What an item shows in one round. */
export const Asks = obj(asks);

/** What an item shows in one round. */
export type Asks = Static<typeof Asks>;

/** One item of a Feedback session. */
export const Item = obj({
	id: str(),
	kind: oneOf("component", "decision", "grill"),
	title: str(),
	summary: nullable(str()),
	/** `settled` and `skipped` take no answer: the agent shows them for the tree. */
	status: oneOf("open", "settled", "skipped"),
	decisions: arr(Decision),
	/** The item above it in the tree, and the answer there that leads here. */
	parent: nullable(str()),
	branch: nullable(str()),
	settled: nullable(str()),
	round: int(),
	now: Asks,
	before: arr(obj({ round: int(), ...asks })),
});

/** One item of a Feedback session. */
export type Item = Static<typeof Item>;

/** A Compare session. */
export const Compare = obj({
	mode: lit("compare"),
	...head,
	/** What the options change. */
	source: nullable(obj({ label: str(), content: Content })),
	options: arr(CompareOption),
	recommended: nullable(str()),
	nextRounds: arr(NextRound),
	result: nullable(CompareResult),
});

/** A Compare session. */
export type Compare = Static<typeof Compare>;

/** A Feedback session. */
export const Feedback = obj({
	mode: lit("feedback"),
	...head,
	note: nullable(str()),
	/** At least one item has or had an answer. */
	answered: bool(),
	items: arr(Item),
});

/** A Feedback session. */
export type Feedback = Static<typeof Feedback>;

/** One session. */
export const Session = union([Compare, Feedback]);

/** One session. */
export type Session = Static<typeof Session>;

/** The session of the next round, once the agent made it. */
export const Later = obj({ id: SessionId, round: int() });

/** The session of the next round. */
export type Later = Static<typeof Later>;

const words = str({ max: WORDS_MAX });

/** One write of an owner. Walkr takes no answer from an agent, and neither does this plugin. */
export const Act = union([
	/** The owner opened it. */
	obj({ kind: lit("seen") }),
	obj({
		kind: lit("submit"),
		pick: nullable(str()),
		comments: arr(obj({ id: str(), text: words })),
		note: words,
		next: nullable(str()),
	}),
	obj({
		kind: lit("respond"),
		answers: arr(
			obj({
				item: str(),
				/** The round that the owner saw: Walkr refuses an answer to an earlier one. */
				round: int(),
				decision: Decision,
				pick: nullable(str()),
				comment: words,
			}),
		),
		note: words,
	}),
	obj({ kind: lit("expand"), item: str(), options: arr(str()) }),
	obj({ kind: lit("archive") }),
	obj({ kind: lit("restore") }),
]);

/** One write of an owner. */
export type Act = Static<typeof Act>;

/** Which session a write is for. */
export const ActOn = obj({ id: SessionId, mode: Mode, act: Act });

/** Which session a write is for. */
export type ActOn = Static<typeof ActOn>;

/**
 * What came of a write that Walkr did not refuse. `other`: another answer was there first and stays. `not-held`: the
 * answer got lost and Walkr does not have the write now. `unknown`: it got lost and Walkr could not be asked.
 */
export const Outcome = oneOf("saved", "other", "not-held", "unknown");

/** What came of a write. */
export type Outcome = Static<typeof Outcome>;

const place = oneOf("listed", "archive");

/**
 * The sessions in their groups, those that wait for the owner first, for owners only. They are read while a page holds
 * this. A group comes with its first rows; `WalkrMore` has the others.
 */
export const WalkrSessions = servrPlugin.remote("walkr", {
	version: 1,
	params: { place },
	hostAddress: () => Server(),
	admission: obj({}),
	state: { read: ReadState, groups: nullable(arr(Group)) },
	methods: {
		refresh: method(),
		/** Archives or restores a session of the list. */
		act: method(ActOn, Outcome),
	},
});

/** The next `MORE_ROWS` rows of a group after its first `from`, for owners only, as they are at the last read. */
export const WalkrMore = servrPlugin.remote("walkr-more", {
	version: 1,
	params: { place, phase: Phase, from: int() },
	hostAddress: () => Server(),
	admission: obj({}),
	state: { rows: arr(WalkrRow) },
	methods: {},
});

/** One session, for owners only. It is read while a page holds this. */
export const WalkrSession = servrPlugin.remote("walkr-session", {
	version: 1,
	params: { id: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	/** `later`: only for an answer that asked for a next round. */
	state: { read: ReadState, session: nullable(Session), later: nullable(Later) },
	methods: {
		refresh: method(),
		/** The address of a page of HTML of this session, good for one load of a sandboxed frame. */
		frame: method(str(), str()),
		/** Sends one write to Walkr, one time. */
		act: method(Act, Outcome),
	},
});

/** How many sessions wait for the owner, for owners only: the number at the link to the page. */
export const WalkrWaiting = servrPlugin.remote("waiting", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	/** `count` is `null` before the first read and without a Walkr. `failed`: the last read failed, so no one knows it. */
	state: { count: nullable(int()), failed: bool() },
	methods: {},
});

/** What servr's program says of a session: nothing new, or all of it with its pages of HTML by their names. */
export const SessionRead = union([
	obj({ kind: lit("same"), later: nullable(Later) }),
	obj({
		kind: lit("read"),
		revision: int(),
		session: Session,
		later: nullable(Later),
		pages: arr(obj({ name: str(), html: str() })),
	}),
]);
