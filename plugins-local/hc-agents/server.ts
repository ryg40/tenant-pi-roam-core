// The server side: one follower of the local core for the plugin's life, and the list for owners.

import {
	arr,
	defineFacet,
	event,
	type FacetHost,
	int,
	nullable,
	type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import { admitOwner } from "@earendil-works/pi-roam/v1/server";
import { Caller } from "./calls.ts";
import { corePath } from "./core-link.ts";
import { followCore } from "./follow.ts";
import { markSeen } from "./looked.ts";
import { Call, HcAgents, Overview, Unseen } from "./own.ts";
import { hcAgentsPlugin } from "./plugin.ts";

/**
 * The list, kept while the plugin runs and not only while a page shows it: the end of a work counts as news only to
 * who saw it going on (`seenAfter`).
 */
const Followed = hcAgentsPlugin.local("followed", {
	version: 1,
	params: {},
	members: { overview: Overview, needsYou: nullable(int()), unseen: arr(Unseen), called: event(Call) },
});

export default defineFacet((host: FacetHost<PiRoamPrincipal>) => {
	host.serve(Followed, (_params, self) => {
		const overview = self.writable<Overview>({ kind: "connecting" });
		const called = self.events<Call>();
		self.onLive(async (ctx) => {
			const caller = new Caller((call) => called.emit(call));
			const publish = (now: Overview) => {
				overview.set(now);
				caller.next(now);
			};
			try {
				await followCore(corePath(), publish, ctx);
			} finally {
				caller.end();
			}
		});
		return {
			overview: self.derive([overview], ([now]) => now),
			needsYou: self.derive([overview], ([now]) =>
				now.kind === "live" ? now.agents.filter(({ group }) => group === "needs-you").length : null,
			),
			unseen: self.derive([overview], ([now]) =>
				now.kind === "live"
					? now.agents.filter(({ group }) => group === "done").map(({ address, turn }) => ({ address, turn }))
					: [],
			),
			called,
		};
	});
	host.serve(
		HcAgents,
		(_params, _principal, _admitted, self) => {
			const { overview, needsYou, unseen, called } = self.get(Followed, {});
			return {
				overview,
				needsYou,
				unseen,
				called,
				looked: async ({ address, turn }) => {
					if (unseen.value.some((one) => one.address === address && one.turn === turn))
						await markSeen(corePath(), address, turn);
					return {};
				},
			};
		},
		{ admit: admitOwner },
	);
});
