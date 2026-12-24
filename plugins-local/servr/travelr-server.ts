// The server side of Travelr: one read of servr's data for all owners' pages, of which each page gets its part.

import {
	type Ctx,
	type FacetHost,
	invalid,
	method,
	nullable,
	oneOf,
	type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import { admitOwner, configFile } from "@earendil-works/pi-roam/v1/server";
import { messages } from "./messages.ts";
import { folderOf, ServrFile } from "./own.server.ts";
import { servrPlugin } from "./plugin.ts";
import { readAgain, whenNew } from "./read-again.ts";
import { ask } from "./store-host.ts";
import {
	type Overview,
	type Part,
	type PartKind,
	ReadState,
	Travelr,
	TravelrOverview,
	TravelrPart,
	TravelrRead,
} from "./travelr-own.ts";
import { found } from "./travelr-search.ts";

/** The pause between two reads. Travelr writes its data a few times in an hour at most. */
const PAUSE_MS = 60_000;

/** How many older sessions come at a time. */
const OLDER = 50;

/**
 * The one value of the reader's parameter. It names nothing: Chord keeps a `local` without parameters as long as the
 * server runs, and one with parameters ends with its last holder. So nothing is read while no page shows it.
 */
const WHILE_HELD = { reads: "while-held" } as const;

/** All of Travelr's data, read while an owner's page shows a part of it. */
const Data = servrPlugin.local("read-travelr", {
	version: 1,
	params: { reads: oneOf(WHILE_HELD.reads) },
	members: { read: ReadState, data: nullable(Travelr), refresh: method() },
});

/** Serves Travelr on `host`. */
export function serveTravelr(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Data, (_params, own) => {
		const settings = own.follow(configFile(own, ServrFile).attach);
		const { state, value, refresh } = readAgain(
			own,
			PAUSE_MS,
			whenNew((revision) => ask({ op: "travelr", servr: folderOf(settings.value), revision }, TravelrRead)),
		);
		return { read: state, data: value, refresh };
	});
	host.serve(
		TravelrOverview,
		(_params, _principal, _admitted, own) => {
			const travelr = own.get(Data, WHILE_HELD);
			return {
				read: travelr.read,
				overview: own.derive([travelr.data], ([data]) => (data === null ? null : overviewOf(data))),
				refresh: (ctx) => travelr.refresh(ctx),
				older: async (key) => {
					const sessions = travelr.data.value?.sessions ?? [];
					const at = sessions.findIndex((session) => session.key === key);
					// The data changed, and the page's list ends at a session that is no longer there.
					if (at === -1)
						throw invalid("args", "servr: no such session", { message: messages.message("listMoved") });
					return sessions.slice(at + 1, at + 1 + OLDER);
				},
				search: async (text) => found(travelr.data.value, text),
			};
		},
		{ admit: admitOwner },
	);
	host.serve(
		TravelrPart,
		({ kind, id }, _principal, _admitted, own) => {
			const travelr = own.get(Data, WHILE_HELD);
			return {
				read: travelr.read,
				age: own.derive([travelr.data], ([data]) =>
					data === null ? null : { generated: data.generated, staleHours: data.staleHours },
				),
				part: own.derive([travelr.data], ([data]) => (data === null ? null : partOf(data, kind, id))),
				refresh: (ctx: Ctx<PiRoamPrincipal>) => travelr.refresh(ctx),
			};
		},
		{ admit: admitOwner },
	);
}

function overviewOf({ generated, staleHours, counts, recent, sessions, initiatives, repos }: Travelr): Overview {
	return {
		generated,
		staleHours,
		counts,
		sessions: sessions.slice(0, recent),
		initiatives: initiatives.map(({ head }) => head),
		repos: repos.map(({ head }) => head),
	};
}

function partOf(data: Travelr, kind: PartKind, id: string): Part {
	switch (kind) {
		case "repo": {
			const repo = data.repos.find(({ head }) => head.name === id);
			return repo === undefined ? { kind: "none" } : { kind, repo };
		}
		case "initiative": {
			const initiative = data.initiatives.find(({ head }) => head.id === id);
			return initiative === undefined ? { kind: "none" } : { kind, initiative };
		}
		case "stale":
			return { kind, staleDays: data.staleDays, issues: data.stale };
		case "updates":
			return { kind, proposals: data.proposals };
	}
}
