// What other plugins of this Pi take from Travelr: the initiatives, their workstreams, and the issues of each, in the
// order of Travelr. A plugin of another folder writes this contract down again, in the same form.
//
// It asks nobody who they are: whoever shows it to a person admits that person first.

import {
	arr,
	bool,
	EpochMs,
	type FacetHost,
	int,
	nullable,
	obj,
	oneOf,
	type PiRoamPrincipal,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { servrPlugin } from "./plugin.ts";
import { type ReadState, type Travelr, TravelrStage } from "./travelr-own.ts";
import { TravelrData, WHILE_HELD } from "./travelr-server.ts";

const WorkIssue = obj({
	/** The name of its repository in Travelr. */
	repository: str(),
	number: int(),
	/** Its address at the tracker, `""`: Travelr has none. */
	href: str(),
	title: str(),
	state: oneOf("open", "closed"),
});

const Workstream = obj({
	id: str(),
	title: str(),
	purpose: str(),
	stage: TravelrStage,
	milestone: nullable(str()),
	/** The day of the milestone, as Travelr writes it. */
	milestoneDate: nullable(str()),
	issues: arr(WorkIssue),
});

const Initiative = obj({
	id: str(),
	name: str(),
	/** It is no initiative: it has the workstreams without one. */
	isUnsorted: bool(),
	workstreams: arr(Workstream),
});

/** The work of Travelr for other plugins. It is read as long as somebody holds this, as for the page of Travelr. */
export const TravelrWork = servrPlugin.local("work", {
	version: 1,
	params: { reads: oneOf(WHILE_HELD.reads) },
	members: {
		/** `null`: nothing was read yet. After a failed read the work of the last good one stays. */
		initiatives: nullable(arr(Initiative)),
		/** The time of which the work is, when the last read failed or Travelr itself calls its data old; else `null`. */
		oldSince: nullable(EpochMs),
	},
});

/** Serves `TravelrWork` on `host`. */
export function serveWork(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(TravelrWork, (_params, self) => {
		const { data, read } = self.get(TravelrData, WHILE_HELD);
		return {
			initiatives: self.derive([data], ([now]) => (now === null ? null : workOf(now))),
			oldSince: self.derive([data, read], ([now, state]) => (now === null ? null : oldSince(now, state))),
		};
	});
}

function oldSince({ summary: { pageStale, generatedAt } }: Travelr, state: ReadState): EpochMs | null {
	if (state.kind !== "read") return null;
	const made = Date.parse(generatedAt);
	if (pageStale && !Number.isNaN(made)) return made as EpochMs;
	return pageStale || state.failure !== null ? state.at : null;
}

function workOf({ initiatives }: Travelr): Static<typeof Initiative>[] {
	return initiatives.map(({ initiative: { id, name, isUnsorted }, workstreams }) => ({
		...{ id, name, isUnsorted },
		workstreams: workstreams.map(({ id, title, purpose, stage, milestone, milestoneDate, issues }) => ({
			...{ id, title, purpose, stage, milestone, milestoneDate },
			issues: issues.map(({ repo, number, href, title, state }) => ({
				repository: repo,
				number,
				href,
				title,
				state,
			})),
		})),
	}));
}
