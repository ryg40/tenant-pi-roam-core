// Serves `IssueDesk`: the words of a ticket, the repositories that may get an issue of it, and the press that makes one.

import { BACKGROUND_CONTEXT, type Ctx, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { admitOwner, configFile, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { good, jiraIn } from "./board.ts";
import { JiraFile, settingsOf, trackerFor } from "./config.ts";
import { answered } from "./failure.ts";
import { type DraftId, IssueDesk } from "./own.ts";
import { Store } from "./store.ts";
import { lookForIssue, makeIssue, offerOf, type Ways } from "./to-issue.ts";
import { Tracker } from "./tracker.ts";

/** Serves `IssueDesk` on `host`. `running`: what this server sends now. `forget`: drops the kept lists of a repository. */
export function serveIssueDesk(host: FacetHost<PiRoamPrincipal>, running: Set<DraftId>, forget: Ways["forget"]): void {
	host.serve(
		IssueDesk,
		(_params, principal, _admitted, own) => {
			const file = own.follow(configFile(own, JiraFile).attach);
			const runtime = own.registry(ServerRuntime);
			const store = own.get(Store, {});
			const by = principal.kind === "person" ? principal.name : "";
			/** Runs `work` as the server, to its end: a page that goes away does not stop it. */
			const root = <T>(work: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
				answered(runtime.value.host.root(work, BACKGROUND_CONTEXT));
			const trackerOf = (repository: string) =>
				new Tracker(trackerFor(settingsOf(file.value), repository), repository);
			const ways = { running, trackerOf, forget };
			return {
				tries: own.list("tries", [[store.tries.all, {}]]).value,
				words: ({ site, ticket }) =>
					root(async (ctx) => {
						const said = good(await (await jiraIn(ctx)).text({ site, key: ticket }, ctx));
						const { title, description: text, labels, pictures, comments } = said;
						return { title, text, labels, pictures, comments };
					}),
				offers: ({ repositories }) => Promise.all(repositories.map((one) => offerOf(one, trackerOf))),
				make: (order) => root((ctx) => makeIssue(ways, order, by, ctx)),
				look: ({ id }) => root((ctx) => lookForIssue(ways, id, ctx)),
			};
		},
		{ admit: admitOwner },
	);
}
