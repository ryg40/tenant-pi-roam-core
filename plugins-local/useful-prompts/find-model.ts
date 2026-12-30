// The model that finds prompts for a person, on the server: it follows the signed-in providers and their choice.

import {
	type Context,
	type FacetHost,
	method,
	PersonId,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	until,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { type ProviderId, SessionModels } from "@earendil-works/pi-roam/v1/providers";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { nearestDefaults } from "@earendil-works/pi-roam/v1/server/sessions";
import { findModelOf } from "./light-models.ts";
import { FindModel } from "./own-finding.ts";
import { usefulPromptsPlugin } from "./plugin.ts";
import { Store } from "./store.ts";

/** The model for `person`. It is an object of the server, since a person does not list the models of Pi itself. */
export const ModelOf = usefulPromptsPlugin.local("find-model", {
	version: 1,
	params: { person: PersonId },
	members: {
		now: FindModel,
		/** Looks anew: a provider that has other models now gives no sign of it. */
		read: method(undefined, FindModel),
	},
});

/** What decides which model answers. */
type Cause = { providers: ProviderId[]; choice: ModelChoice | null };

/** Serves `ModelOf` on `host`. */
export function serveFindModel(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(ModelOf, ({ person }, self) => {
		const runtime = self.registry(ServerRuntime);
		const store = self.get(Store, {});
		const models = self.get(SessionModels, { workspace: PI_WORKSPACE, agents: "new" });
		const chosen = self.liveQuery(store.choices.of, { person }, { first: 1 });
		const now = self.writable<FindModel>({ kind: "reading" });
		const read = async (ctx: Context) => {
			await until(models.complete, (isComplete) => isComplete, ctx);
			// The server has every tick.
			const all = withTicks(models, "worker");
			const [choice, rows, sessions] = await Promise.all([
				store.choiceOf({ person }, ctx),
				all === undefined ? [] : all.list({}, ctx),
				runtime.value.host.root((root) => nearestDefaults(PI_WORKSPACE, root), ctx),
			]);
			const next = findModelOf(rows, choice, sessions.model);
			now.set(next);
			return next;
		};
		// Another provider or another choice can bring another model.
		const cause = self.derive(
			[models.listed, chosen],
			([
				{ rows },
				{
					rows: [row],
				},
			]): Cause => ({ providers: rows.map(({ provider }) => provider), choice: row?.choice ?? null }),
		);
		self.onLive(async (ctx) => {
			// It has a value only while something follows it.
			await cause.watch(ctx);
			for (;;) {
				const before = cause.value;
				await read(ctx);
				await until(cause, (next) => !isSame(next, before), ctx);
			}
		});
		return { now: self.derive([now], ([one]) => one), read };
	});
}

function isSame(a: Cause, b: Cause): boolean {
	return (
		a.choice?.provider === b.choice?.provider &&
		a.choice?.model === b.choice?.model &&
		a.choice?.thinking === b.choice?.thinking &&
		a.providers.length === b.providers.length &&
		a.providers.every((provider, at) => provider === b.providers[at])
	);
}
