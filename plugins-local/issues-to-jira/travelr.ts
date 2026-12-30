// What this plugin takes from the plugin `tenant.servr`: the work of Travelr. Pi Roam knows the contract by name and
// shape, so it is the same here as in `work.ts` of that plugin, where each member is explained. A change there needs the
// same change here; `scripts/plugin-contracts.test.mjs` compares the two.
//
// This plugin works without that one. While it is off, what is held of `TravelrWork` waits (`follow.ts`).

import { arr, bool, EpochMs, int, nullable, obj, oneOf, plugin, type Static, str } from "@earendil-works/pi-roam/v1";

const WorkIssue = obj({
	repository: str(),
	number: int(),
	href: str(),
	title: str(),
	state: oneOf("open", "closed"),
});

/** An issue of a workstream, as Travelr knows it. */
export type WorkIssue = Static<typeof WorkIssue>;

const Workstream = obj({
	id: str(),
	title: str(),
	purpose: str(),
	stage: oneOf("idea", "planned", "in progress", "merged", "released", "parked", "dropped"),
	milestone: nullable(str()),
	milestoneDate: nullable(str()),
	issues: arr(WorkIssue),
});

/** A workstream of Travelr. */
export type Workstream = Static<typeof Workstream>;

/** An initiative of Travelr with its workstreams. */
export const Initiative = obj({ id: str(), name: str(), isUnsorted: bool(), workstreams: arr(Workstream) });

/** An initiative of Travelr with its workstreams. */
export type Initiative = Static<typeof Initiative>;

/** The one value of its parameter: Travelr is read as long as somebody holds it. */
export const WHILE_HELD = { reads: "while-held" } as const;

/** The work of Travelr, as `tenant.servr` serves it. */
export const TravelrWork = plugin("tenant.servr").local("work", {
	version: 1,
	params: { reads: oneOf(WHILE_HELD.reads) },
	members: { initiatives: nullable(arr(Initiative)), oldSince: nullable(EpochMs) },
});

/** Whether a workstream is finished, by the stages that Travelr counts as landed. */
export const isFinished = ({ stage }: Pick<Workstream, "stage">) => stage === "merged" || stage === "released";

/** The repository of an issue as this plugin names it, by the address of the issue; `undefined`: it is none of a tracker. */
export function repositoryAt(href: string): string | undefined {
	return /^https?:\/\/([^/]+\/[^/]+\/[^/]+)\/issues\/[1-9][0-9]*$/.exec(href)?.[1];
}
