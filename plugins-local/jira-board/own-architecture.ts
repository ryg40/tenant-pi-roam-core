// What the page and the server say to each other about an architecture from the requirements of several tickets. Only
// `comment` writes to Jira.

import {
	arr,
	bool,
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
import { Location, ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { Block, Key, NumberId, Outcome, Site } from "./own.ts";
import { QuestionId } from "./own-chat.ts";
import { Kind } from "./own-first-prompt.ts";
import { CommentState, PromptWhy } from "./own-prompts.ts";
import { jiraBoardPlugin } from "./plugin.ts";

/** The most tickets that one architecture is made from. */
export const PICKED_MAX = 20;

/** The longest comment that the server takes. */
export const COMMENT_MAX = 30_000;

/** The most quotes of passages that a person takes out. */
const WITHOUT_MAX = 100;

/** Whether all `keys` are of the project with the key `project`: a repository is that of one project. */
export const isOfOne = (keys: readonly string[], project: string) =>
	keys.every((key) => key.slice(0, key.lastIndexOf("-")) === project);

/** The ids of the requirements that something is for. */
const forIds = arr(str());

/** An architecture whose quotes the server compared with the tickets and the passages. */
export const Architecture = obj({
	title: str(),
	/** `quote`: words that stand in the ticket `key`, letter by letter. */
	requirements: arr(obj({ id: str(), key: Key, says: str(), quote: str() })),
	conflicts: arr(obj({ keys: arr(Key), what: str() })),
	/** What the passages say. `id`: the one that the design names it by, `quote`: words of it, letter by letter. */
	known: arr(obj({ id: str(), say: str(), quote: str(), kind: Kind, path: str(), heading: str(), date: str() })),
	/** Without links. */
	design: arr(Block),
	decisions: arr(obj({ chosen: str(), insteadOf: str(), because: str(), for: forIds })),
	assumptions: arr(obj({ key: str(), what: str() })),
	steps: arr(obj({ what: str(), check: str(), for: forIds })),
	open: arr(obj({ key: str(), question: str() })),
	/** What the server took out: these words do not stand in `from`. `id`: of the requirement or the passage. */
	dropped: arr(obj({ id: str(), from: str(), quote: str() })),
});

/** An architecture whose quotes the server compared. */
export type Architecture = Static<typeof Architecture>;

/** Why there is no architecture, beside what every prompt can fail for (`PromptWhy`). */
export const ArchitectureWhy = oneOf("unread", "late", "ended", "session", "no-repository", "other-repository");

/** Why there is no architecture. */
export type ArchitectureWhy = Static<typeof ArchitectureWhy>;

/** What the server does now. */
export const ArchitectureStep = oneOf("reads", "searches", "writes");

/** What the server does now. */
export type ArchitectureStep = Static<typeof ArchitectureStep>;

const asked = {
	id: QuestionId,
	keys: arr(Key, { min: 1, max: PICKED_MAX }),
	/** Quotes that the person took out: no passage with one of them goes to the model. */
	without: arr(str({ min: 1, max: 1_000 }), { max: WITHOUT_MAX }),
	/** The repository that the page named; `null`: none is searched. For another one now it refuses. */
	repository: nullable(Location),
};

/** The last architecture that a person asked for on a board. */
export const Asked = obj({
	...asked,
	model: ModelChoice,
	state: union([
		obj({ kind: lit("working"), step: ArchitectureStep }),
		obj({ kind: lit("stopped") }),
		obj({ kind: lit("failed"), why: union([PromptWhy, ArchitectureWhy]) }),
		/** `comments`: how far it is as a comment on a ticket. One that is not named got none. */
		obj({
			kind: lit("done"),
			architecture: Architecture,
			comments: arr(obj({ key: Key, state: CommentState })),
		}),
	]),
});

/** The last architecture that a person asked for on a board. */
export type Asked = Static<typeof Asked>;

/** The architectures of the person who holds it, on one board, for owners only. */
export const Architectures = jiraBoardPlugin.remote("architectures", {
	version: 1,
	params: { board: NumberId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: {
		last: nullable(Asked),
		/** The one that a person chose for the Jira project of the board, in "First prompt". */
		repository: nullable(Location),
	},
	methods: {
		/** Begins one, which takes the place of the last one. Refused while one is at work. */
		write: method(obj({ ...asked, site: Site, model: ModelChoice })),
		stop: method(obj({ id: QuestionId })),
		/**
		 * Adds `text`, the words of `id` in the language of the page, to the ticket `key`: one comment for each ticket.
		 * `isAgain`: the person saw that it is not known whether the last try did it.
		 */
		comment: method(
			obj({ site: Site, id: QuestionId, key: Key, text: str({ min: 1, max: COMMENT_MAX }), isAgain: bool() }),
			Outcome,
		),
	},
});
