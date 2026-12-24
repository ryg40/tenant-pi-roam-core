// What the plugin's own facets share: the object that a session's worker asks (`KitSession`), and the state of the
// sources for an owner (`KitSources`).

import {
	arr,
	bool,
	lit,
	method,
	nullable,
	num,
	obj,
	oneOf,
	Server,
	SessionId,
	type Static,
	str,
	union,
	whileFollowed,
} from "@earendil-works/pi-roam/v1";
import { kitPlugin } from "./plugin.ts";

/** The longest command text that is judged; a longer one is refused. */
export const COMMAND_MAX = 100_000;

/** The most lines of one call that are judged; a call with more is refused. */
export const LINES_MAX = 1000;

/** The parts of the kit that are text in the prompt. */
export const TextPart = oneOf("language", "report", "skills");

/** A part of the kit that is text in the prompt. */
export type TextPart = Static<typeof TextPart>;

/** The address of one note of the memory: no other scheme, and no character that could change the request. */
export const NoteUri = str({ pattern: "^viking://[^\\s%?#\\\\]+$", max: 1000 });

/** A search of the memory. */
export const MemorySearch = obj({ query: str({ min: 1, max: 1000 }) });

/** A note that a search found: its address, a short text and how near it is (higher is nearer). */
export const FoundNote = obj({ uri: str(), text: str(), score: nullable(num()) });

/** What a search found. */
export const FoundNotes = obj({ notes: arr(FoundNote) });

/** The text of one note; `cut`: it is longer than what is here. */
export const Note = obj({ text: str(), cut: bool() });

/**
 * The kit for one session, held only by the session's own worker. `judge` answers in every session. The rest is the
 * owner's: `text` answers `""` and the memory refuses while a person who is no owner, or an agent of another session,
 * can reach the session (`owners`).
 */
export const KitSession = kitPlugin.remote("session", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: { owners: whileFollowed(bool()) },
	methods: {
		/** Why the command rules refuse one of `lines`; `null`: all may run. An error when the rules can't be read. */
		judge: method(obj({ lines: arr(str({ max: COMMAND_MAX }), { max: LINES_MAX }) }), nullable(str())),
		/** The text of a part for the prompt; `""`: nothing to say. */
		text: method(obj({ part: TextPart }), str()),
		searchMemory: method(MemorySearch, FoundNotes),
		readMemory: method(obj({ uri: NoteUri }), Note),
	},
});

/** A source that the kit reads. */
export const Source = oneOf("rules", "language", "report", "skills", "memory");

/** A source that the kit reads. */
export type Source = Static<typeof Source>;

/** The state of a source: what it holds now, or why it can't be read. */
export const SourceState = union([
	obj({ kind: lit("ready"), source: Source, count: nullable(num()) }),
	obj({ kind: lit("failed"), source: Source, why: str() }),
]);

/** The state of a source. */
export type SourceState = Static<typeof SourceState>;

/** The state of every source, for owners only; `null` until the first check. It checks when a page opens it. */
export const KitSources = kitPlugin.remote("sources", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { sources: nullable(arr(SourceState)) },
	methods: { check: method() },
});
