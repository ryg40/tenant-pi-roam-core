// The rows of a store of version 0.1.1: a pair, an open draft that names its fields as a template did, and a lost send.

import type { ColumnsOf, EpochMs, RowOf } from "@earendil-works/pi-roam/v1";
import type { DraftsV1 } from "../old-drafts.ts";
import type { DraftId } from "../own.ts";
import { SITE } from "./stand-in-board.ts";

type OldDraft = RowOf<ColumnsOf<typeof DraftsV1>>;

const REPOSITORY = "git.example.com/acme/shop";
const SENT = Date.parse("2026-12-01T10:00:00Z") as EpochMs;

const issue = (number: number, title: string) => ({
	...{ number, title },
	url: `https://${REPOSITORY}/issues/${number}`,
});

/** The pair of issue 15. */
export const PAIR = {
	...{ issue: issue(15, "").url, repository: REPOSITORY, number: 15, title: "Rename the button for a new order" },
	...{ ticket: "DEMO-80", url: `${SITE}/browse/DEMO-80`, summary: "Rename the button", by: "Ada", at: SENT },
	made: true,
};

/** An open draft: the MCP server was off when it was sent. */
export const WITH_TEMPLATE: OldDraft = {
	...{ id: "0a" as DraftId, repository: REPOSITORY, issue: issue(9, "Checkout fails with an empty basket") },
	...{ template: "bug", project: "DEMO", type: "Story", version: 3 },
	fields: [
		{ field: "Summary", label: "Summary", write: "", values: ["Checkout fails"] },
		{ field: "description", label: "Description", write: "The steps.", values: ["Press **Pay**"] },
		{ field: "priority", label: "Priority", write: "", values: ["high"] },
	],
	state: { kind: "open", note: { why: "mcp-off", detail: "Tickets" } },
	...{ tried: null, by: "Ada", at: SENT },
};

const attempt = { id: "a1", since: SENT, site: SITE, account: "Mo" };

/** A draft whose answer was lost. */
export const UNKNOWN: OldDraft = {
	...{ id: "0b" as DraftId, repository: REPOSITORY, issue: issue(7, "Export the order list as CSV") },
	...{ template: "story", project: "DEMO", type: "Story", version: 2 },
	fields: [{ field: "summary", label: "Summary", write: "", values: ["Export the order list"] }],
	state: { kind: "unknown", attempt, lost: SENT, note: { why: "lost", detail: "" } },
	...{ tried: attempt, by: "Ada", at: SENT },
};
