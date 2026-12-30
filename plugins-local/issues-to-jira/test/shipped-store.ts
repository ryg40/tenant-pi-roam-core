// The store as commit fe55389f71 made it, which is the one of a Pi with drafts in version 3: every word of the stored
// forms stands here as it was then, and none comes from `own.ts`. This file never changes: Chord compares each word.

import {
	arr,
	bool,
	defineFacet,
	EpochMs,
	evolveTable,
	int,
	json,
	lit,
	method,
	nullable,
	obj,
	oneOf,
	opt,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { DraftsV1, stateOfV1 } from "../old-drafts.ts";
import type { Draft, DraftId } from "../own.ts";
import { jiraPlugin } from "../plugin.ts";
import { PAIR } from "./old-rows.ts";

const Note = obj({
	why: oneOf(
		"board-off",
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
		"no-way",
		"no-project",
		"not-ticked",
		"no-type",
		"other-project",
		"person",
		"fields",
		"changed",
		"not-now",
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
		"no-work",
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

const Field = obj({ field: str(), label: str(), write: str(), values: arr(str()), ids: opt(arr(str())) });

const Work = obj({
	id: str(),
	issues: arr(obj({ repository: str(), number: int(), title: str(), url: str() })),
});

const DraftsV2 = evolveTable(DraftsV1, (table) =>
	table
		.add("sprint", str({ default: "" }))
		.json("fields", json(arr(Field), { version: 2, migrate: (old) => old as Static<typeof Field>[] }))
		.json("state", json(State, { version: 2, migrate: stateOfV1 })),
);

const Drafts = evolveTable(DraftsV2, (table) => table.add("work", opt(json(Work, { version: 1 }))));

const Links = jiraPlugin.table("links", {
	version: 1,
	columns: {
		issue: str(),
		repository: str(),
		number: int(),
		title: str(),
		ticket: str(),
		url: str(),
		summary: str(),
		by: str(),
		at: EpochMs,
		made: bool(),
	},
	key: ["issue"],
	indexes: {},
});

/** An open draft with the reason why it was not sent. */
export const WITH_REASON: Draft = {
	...{ id: "0c" as DraftId, repository: PAIR.repository, template: "", project: "DEMO", type: "Story" },
	issue: { number: 12, title: "Search answers slowly", url: `https://${PAIR.repository}/issues/12` },
	...{ sprint: "7", version: 4, tried: null, by: "Ada", at: PAIR.at },
	fields: [{ field: "priority", label: "Priority", write: "", values: ["High"], ids: ["2"] }],
	state: { kind: "open", note: { why: "no-work", detail: "Travelr" } },
};

/** The object that has the tables, under its name of then. */
export const ShippedStore = jiraPlugin.local("store", { version: 1, params: {}, members: { fill: method() } });

export default defineFacet((host) =>
	host.serve(ShippedStore, (_params, self) => {
		const links = self.table(Links);
		const drafts = self.table(Drafts);
		return {
			fill: (ctx) =>
				self.tx(async (tx) => {
					tx.put(links, PAIR);
					tx.put(drafts, WITH_REASON);
					return null;
				}, ctx),
		};
	}),
);
