// Serves `WorkDesk`: the work of Travelr as the plugin `tenant.servr` has it, and which workstream has its story.

import type {
	EpochMs,
	FacetHost,
	Host,
	JsonValue,
	PiRoamPrincipal,
	Reference,
	Watchable,
} from "@earendil-works/pi-roam/v1";
import { admitOwner, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { followOther } from "./follow.ts";
import { WorkDesk } from "./own.ts";
import { Store } from "./store.ts";
import { type Initiative, TravelrWork, WHILE_HELD } from "./travelr.ts";

/** Serves `WorkDesk` on `host`. */
export function serveWorkDesk(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(
		WorkDesk,
		(_params, _principal, _admitted, own) => {
			const runtime = own.registry(ServerRuntime);
			const initiatives = own.follow((observer, ctx) =>
				followWork<Initiative[]>(runtime.value.host, (work) => work.initiatives)(observer, ctx),
			);
			const oldSince = own.follow((observer, ctx) =>
				followWork<EpochMs>(runtime.value.host, (work) => work.oldSince)(observer, ctx),
			);
			const store = own.get(Store, {});
			return {
				initiatives: own.derive([initiatives], ([now]) => now),
				oldSince: own.derive([oldSince], ([now]) => now),
				stories: own.list("stories", [[store.stories.all, {}]]).value,
				unlink: (story, ctx) => store.unstory(story, ctx),
			};
		},
		{ admit: admitOwner },
	);
}

/** Follows what `of` takes of the work of Travelr. Without the plugin there is none. */
const followWork = <T extends JsonValue>(
	host: Pick<Host<PiRoamPrincipal>, "hold">,
	of: (work: Reference<typeof TravelrWork>) => Pick<Watchable<T | null>, "watch">,
) =>
	followOther<T | null, null>(
		(ctx) => {
			const work = host.hold(TravelrWork, WHILE_HELD, ctx);
			return { state: work.state, said: of(work), release: () => work.release() };
		},
		() => null,
	);
