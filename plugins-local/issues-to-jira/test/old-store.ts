// The store of version 0.1.1 with a pair and drafts in it: the server part of the plugin before an update.

import { bool, defineFacet, EpochMs, int, method, str } from "@earendil-works/pi-roam/v1";
import { DraftsV1 } from "../old-drafts.ts";
import { jiraPlugin } from "../plugin.ts";
import { PAIR, UNKNOWN, WITH_TEMPLATE } from "./old-rows.ts";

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

/** The object that has the tables, under its name of then. */
export const OldStore = jiraPlugin.local("store", { version: 1, params: {}, members: { fill: method() } });

export default defineFacet((host) =>
	host.serve(OldStore, (_params, self) => {
		const links = self.table(Links);
		const drafts = self.table(DraftsV1);
		return {
			fill: (ctx) =>
				self.tx(async (tx) => {
					tx.put(links, PAIR);
					for (const draft of [WITH_TEMPLATE, UNKNOWN]) tx.put(drafts, draft);
					return null;
				}, ctx),
		};
	}),
);
