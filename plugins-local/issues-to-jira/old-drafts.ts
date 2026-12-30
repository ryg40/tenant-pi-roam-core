// The drafts as version 1 stored them, and their way to the form of now. This file never changes: the store of a Pi can
// still have them, and Chord compares each word of it with what the store recorded.

import {
	arr,
	EpochMs,
	int,
	json,
	lit,
	nullable,
	obj,
	oneOf,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import type { DraftId, DraftState } from "./own.ts";
import { jiraPlugin } from "./plugin.ts";

const Note = obj({
	why: oneOf(
		"no-jira",
		"no-key",
		"no-tracker",
		"not-sent",
		"lost",
		"redirect",
		"sign-in",
		"rights",
		"gone",
		"busy",
		"refused",
		"server",
		"unreadable",
		"no-mcp",
		"mcp-off",
		"mcp-tools",
		"person",
		"fields",
		"changed",
		"not-now",
		"no-id",
		"absent",
		"early",
		"unsure",
		"other-site",
		"other-account",
		"many",
		"no-write",
		"no-model",
		"answer",
		"stopped",
		"full",
		"linked",
	),
	detail: str(),
});

const Attempt = obj({ id: str(), since: EpochMs, site: str(), account: str() });

const State = union([
	obj({ kind: lit("open"), note: nullable(Note) }),
	obj({ kind: lit("writing"), attempt: str() }),
	obj({ kind: lit("sending"), attempt: Attempt }),
	obj({ kind: lit("unknown"), attempt: Attempt, lost: EpochMs, note: Note }),
	obj({ kind: lit("done"), key: str(), url: str() }),
]);

/** The table in version 1. A draft named its project by the key, and its type and values by the names in Jira. */
export const DraftsV1 = jiraPlugin.table("drafts", {
	version: 1,
	columns: {
		id: str<DraftId>(),
		repository: str(),
		issue: json(obj({ number: int(), title: str(), url: str() }), { version: 1 }),
		template: str(),
		project: str(),
		type: str(),
		version: int(),
		fields: json(arr(obj({ field: str(), label: str(), write: str(), values: arr(str()) })), { version: 1 }),
		state: json(State, { version: 1 }),
		tried: json(nullable(Attempt), { version: 1 }),
		by: str(),
		at: EpochMs,
	},
	key: ["id"],
	indexes: {},
});

/** A state of version 1 as it is now: the reasons that only an MCP server had all mean that nothing was sent. */
export function stateOfV1(old: unknown): DraftState {
	// What the store gives here has passed the schema of version 1.
	const state = old as Static<typeof State>;
	switch (state.kind) {
		case "open":
			return { kind: "open", note: state.note === null ? null : noteOfV1(state.note) };
		case "unknown":
			return { ...state, note: noteOfV1(state.note) };
		case "writing":
		case "sending":
		case "done":
			return state;
	}
}

function noteOfV1({ why, detail }: Static<typeof Note>) {
	switch (why) {
		case "no-mcp":
		case "mcp-off":
		case "mcp-tools":
		case "no-id":
			return { why: "not-sent", detail } as const;
		default:
			return { why, detail };
	}
}
